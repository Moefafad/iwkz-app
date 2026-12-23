import * as fs from 'node:fs';
import * as path from 'node:path';
import ts from 'typescript';

import {
  ARABIC_PRESETS,
  ARABIC_TEXT_BASE_STYLE,
  DARK_TOKENS,
  FONT_OFL_NOTICE,
  HERO_TOKENS,
  LIGHT_TOKENS,
  MAX_FONT_SIZE_MULTIPLIER,
  MIN_FONT_SIZE,
} from '@/shared/theme';

jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));

const ROOT = path.resolve(__dirname, '../..');

const LOCKED_ANDROID_PERMISSIONS = [
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.RECEIVE_BOOT_COMPLETED',
  'android.permission.SCHEDULE_EXACT_ALARM',
  'android.permission.VIBRATE',
  'android.permission.WAKE_LOCK',
] as const;

const LOCKED_BLOCKED_PERMISSIONS = [
  'android.permission.ACCESS_BACKGROUND_LOCATION',
  'android.permission.ACCESS_NOTIFICATION_POLICY',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.READ_PHONE_STATE',
  'android.permission.RECORD_AUDIO',
  'android.permission.SYSTEM_ALERT_WINDOW',
  'android.permission.USE_EXACT_ALARM',
  'android.permission.WRITE_EXTERNAL_STORAGE',
] as const;

const BANNED_MODULES = new Set(['@react-native-community/netinfo', 'axios', 'expo/fetch']);
const BANNED_GLOBAL_IDENTIFIERS = new Set([
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'reverseGeocodeAsync',
]);
const GLOBAL_HOSTS = new Set(['globalThis', 'global', 'window']);
const BANNED_PERMISSION_STRINGS = ['USE_EXACT_ALARM', 'ACCESS_BACKGROUND_LOCATION'] as const;
const EMOJI_REGEX = /(?:\p{Regional_Indicator}{2}|(?![©®™])\p{Extended_Pictographic})/u;
const NATIVE_NETWORK_REGEX =
  /\b(?:URLSession|URLConnection|HttpURLConnection|OkHttp|Retrofit|NWConnection|CFNetwork)\b|java\.net\.(?:URL|Socket)\b/;

function readJson<T>(relativePath: string): T {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relativePath), 'utf8')) as T;
}

function sortedUnique(items: readonly string[] | undefined): string[] {
  return [...new Set(items ?? [])].sort();
}

function collectFiles(
  relativeDir: string,
  pattern: RegExp,
  out: string[] = [],
): string[] {
  const fullDir = path.join(ROOT, relativeDir);
  if (!fs.existsSync(fullDir)) return out;
  for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
    if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
    const relPath = path.join(relativeDir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(relPath, pattern, out);
    } else if (pattern.test(entry.name)) {
      out.push(relPath);
    }
  }
  return out;
}

function unwrapParens(node: ts.Expression): ts.Expression {
  let current = node;
  while (ts.isParenthesizedExpression(current)) {
    current = current.expression;
  }
  return current;
}

function unwrapGlobalHost(node: ts.Expression): ts.Expression {
  const expression = unwrapParens(node);
  return ts.isAsExpression(expression) || ts.isTypeAssertionExpression(expression) || ts.isNonNullExpression(expression)
    ? unwrapGlobalHost(expression.expression)
    : expression;
}

function resolveStaticNumber(node: ts.Expression): number | null {
  const expr = unwrapParens(node);
  if (ts.isNumericLiteral(expr)) {
    return Number(expr.text);
  }
  if (
    ts.isPrefixUnaryExpression(expr) &&
    (expr.operator === ts.SyntaxKind.MinusToken || expr.operator === ts.SyntaxKind.PlusToken)
  ) {
    const inner = resolveStaticNumber(expr.operand);
    if (inner === null) return null;
    return expr.operator === ts.SyntaxKind.MinusToken ? -inner : inner;
  }
  return null;
}

function isNonReferenceIdentifierPosition(node: ts.Identifier): boolean {
  const parent = node.parent;
  if (!parent) return false;
  if (ts.isPropertyAccessExpression(parent) && parent.name === node) return true;
  if (ts.isPropertyAssignment(parent) && parent.name === node) return true;
  if (ts.isMethodDeclaration(parent) && parent.name === node) return true;
  if (ts.isPropertyDeclaration(parent) && parent.name === node) return true;
  if (ts.isPropertySignature(parent) && parent.name === node) return true;
  if (ts.isMethodSignature(parent) && parent.name === node) return true;
  if (ts.isFunctionDeclaration(parent) && parent.name === node) return true;
  if (ts.isVariableDeclaration(parent) && parent.name === node) return true;
  if (ts.isParameter(parent) && parent.name === node) return true;
  if (ts.isBindingElement(parent) && (parent.propertyName === node || parent.name === node)) {
    return true;
  }
  if (
    ts.isImportSpecifier(parent) ||
    ts.isImportClause(parent) ||
    ts.isNamespaceImport(parent) ||
    ts.isExportSpecifier(parent) ||
    ts.isTypeReferenceNode(parent) ||
    ts.isInterfaceDeclaration(parent) ||
    ts.isTypeAliasDeclaration(parent)
  ) {
    return true;
  }
  if (ts.isJsxAttribute(parent) && parent.name === node) return true;
  return false;
}

function getPropertyKeyName(name: ts.PropertyName): string | null {
  if (ts.isIdentifier(name) || ts.isStringLiteralLike(name)) {
    return name.text;
  }
  return null;
}

export function scanTypeScriptHygiene(sourceText: string, fileName: string): string[] {
  const scriptKind = fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const normalizedFileName = fileName.replace(/\\/g, '/');
  const isIwkzPrayerApi = normalizedFileName === 'src/features/prayer/iwkzPrayerApi.ts';
  const sourceFile = ts.createSourceFile(
    normalizedFileName,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    scriptKind,
  );
  const violations: string[] = [];
  const rnIdentifiers = new Set<string>();
  let aliasChecker: ts.TypeChecker | undefined;

  const usesGlobalHost = (expression: ts.Expression) => {
    const host = unwrapGlobalHost(expression);
    if (!ts.isIdentifier(host)) return false;
    if (GLOBAL_HOSTS.has(host.text)) return true;

    // Resolve the binding in this file so a shadowed alias does not flag an unrelated object.
    if (!aliasChecker) {
      const options: ts.CompilerOptions = { noResolve: true, noLib: true, types: [] };
      const compilerHost = ts.createCompilerHost(options);
      compilerHost.getSourceFile = (name) => name === normalizedFileName ? sourceFile : undefined;
      aliasChecker = ts.createProgram([normalizedFileName], options, compilerHost).getTypeChecker();
    }
    const declaration = aliasChecker.getSymbolAtLocation(host)?.valueDeclaration;
    if (!declaration || !ts.isVariableDeclaration(declaration) || !declaration.initializer ||
        !(declaration.parent.flags & ts.NodeFlags.Const)) return false;
    const initializer = unwrapGlobalHost(declaration.initializer);
    return ts.isIdentifier(initializer) && GLOBAL_HOSTS.has(initializer.text);
  };

  const checkTextForEmojiAndPermissions = (text: string, checkPermissions: boolean) => {
    if (checkPermissions) {
      for (const perm of BANNED_PERMISSION_STRINGS) {
        if (text.includes(perm)) {
          violations.push(`${fileName}: banned permission string "${perm}"`);
        }
      }
    }
    if (EMOJI_REGEX.test(text)) {
      violations.push(`${fileName}: emoji codepoint in "${text.trim().slice(0, 32)}"`);
    }
  };

  // First pass: collect imports and require('react-native') bindings.
  const collectImports = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const moduleName = node.moduleSpecifier.text;
      if (BANNED_MODULES.has(moduleName)) {
        violations.push(`${fileName}: banned module import "${moduleName}"`);
      }
      const clause = node.importClause;
      if (clause && moduleName === 'react-native') {
        if (clause.name) rnIdentifiers.add(clause.name.text);
        if (clause.namedBindings) {
          if (ts.isNamespaceImport(clause.namedBindings)) {
            rnIdentifiers.add(clause.namedBindings.name.text);
          } else if (ts.isNamedImports(clause.namedBindings)) {
            for (const element of clause.namedBindings.elements) {
              const imported = (element.propertyName ?? element.name).text;
              if (imported === 'SafeAreaView') {
                violations.push(`${fileName}: SafeAreaView imported from "react-native"`);
              }
            }
          }
        }
      }
      if (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) {
        for (const element of clause.namedBindings.elements) {
          const imported = (element.propertyName ?? element.name).text;
          if (imported === 'reverseGeocodeAsync') {
            violations.push(`${fileName}: banned named import "reverseGeocodeAsync"`);
          }
        }
      }
    }

    if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) &&
        BANNED_MODULES.has(node.moduleSpecifier.text)) {
      violations.push(`${fileName}: banned module export "${node.moduleSpecifier.text}"`);
    }

    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] && ts.isStringLiteralLike(node.arguments[0]) &&
      BANNED_MODULES.has(node.arguments[0].text)
    ) {
      violations.push(`${fileName}: banned module import "${node.arguments[0].text}"`);
    }

    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'require' &&
      node.arguments.length === 1 &&
      ts.isStringLiteralLike(node.arguments[0]!)
    ) {
      const moduleName = node.arguments[0]!.text;
      if (BANNED_MODULES.has(moduleName)) {
        violations.push(`${fileName}: banned require("${moduleName}")`);
      }
      if (moduleName === 'react-native' && ts.isVariableDeclaration(node.parent)) {
        if (ts.isIdentifier(node.parent.name)) {
          rnIdentifiers.add(node.parent.name.text);
        } else if (ts.isObjectBindingPattern(node.parent.name)) {
          for (const el of node.parent.name.elements) {
            const propName = el.propertyName
              ? el.propertyName.getText(sourceFile)
              : el.name.getText(sourceFile);
            if (propName === 'SafeAreaView') {
              violations.push(`${fileName}: SafeAreaView required from "react-native"`);
            }
          }
        }
      }
    }
    ts.forEachChild(node, collectImports);
  };
  collectImports(sourceFile);

  // Second pass: inspect expressions, properties, JSX attributes, and UI text literals.
  const visit = (node: ts.Node) => {
    if (ts.isPropertyAccessExpression(node)) {
      const propName = node.name.text;
      if (propName === 'reverseGeocodeAsync') {
        violations.push(`${fileName}: banned property access ".reverseGeocodeAsync"`);
      }
      if (ts.isIdentifier(node.expression) && rnIdentifiers.has(node.expression.text) && propName === 'SafeAreaView') {
        violations.push(`${fileName}: SafeAreaView accessed via "${node.expression.text}.SafeAreaView"`);
      }
      if (propName !== 'reverseGeocodeAsync' && BANNED_GLOBAL_IDENTIFIERS.has(propName) && usesGlobalHost(node.expression)) {
        violations.push(`${fileName}: banned global network API "${node.getText(sourceFile)}"`);
      }
    } else if (
      ts.isElementAccessExpression(node) &&
      ts.isStringLiteralLike(node.argumentExpression)
    ) {
      const key = node.argumentExpression.text;
      if (key === 'reverseGeocodeAsync') {
        violations.push(`${fileName}: banned element access ["reverseGeocodeAsync"]`);
      }
      if (ts.isIdentifier(node.expression) && rnIdentifiers.has(node.expression.text) && key === 'SafeAreaView') {
        violations.push(`${fileName}: SafeAreaView accessed via ${node.expression.text}["SafeAreaView"]`);
      }
      if (key !== 'reverseGeocodeAsync' && BANNED_GLOBAL_IDENTIFIERS.has(key) && usesGlobalHost(node.expression)) {
        violations.push(`${fileName}: banned global network API ${node.getText(sourceFile)}`);
      }
    } else if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && node.initializer) {
      for (const binding of node.name.elements) {
        const name = binding.propertyName ?? binding.name;
        if ((ts.isIdentifier(name) || ts.isStringLiteralLike(name)) &&
            BANNED_GLOBAL_IDENTIFIERS.has(name.text) && usesGlobalHost(node.initializer)) {
          violations.push(`${fileName}: banned global network binding "${name.text}"`);
        }
      }
    } else if (ts.isIdentifier(node) && BANNED_GLOBAL_IDENTIFIERS.has(node.text)) {
      const parent = node.parent;
      const isFetchExport = isIwkzPrayerApi && node.text === 'fetch' &&
        ts.isExportSpecifier(parent) && (parent.propertyName ?? parent.name) === node;
      const isIwkzFetchCall = isIwkzPrayerApi && node.text === 'fetch' &&
        ts.isCallExpression(parent) && parent.expression === node &&
        parent.arguments.length >= 1 && ts.isIdentifier(parent.arguments[0]!) &&
        parent.arguments[0]!.text === 'IWKZ_PRAYER_TIME_URL';
      if (isFetchExport || (!isIwkzFetchCall && !isNonReferenceIdentifierPosition(node))) {
        violations.push(`${fileName}: banned global identifier "${node.text}"`);
      }
    } else if (ts.isPropertyAssignment(node)) {
      const key = getPropertyKeyName(node.name);
      const init = unwrapParens(node.initializer);
      if ((key === 'bypassDnd' || key === 'allowBackup') && init.kind === ts.SyntaxKind.TrueKeyword) {
        violations.push(`${fileName}: banned property "${key}: true"`);
      }
      if (key === 'fontSize') {
        const value = resolveStaticNumber(node.initializer);
        if (value !== null && value < MIN_FONT_SIZE) {
          violations.push(`${fileName}: fontSize ${value} < ${MIN_FONT_SIZE}`);
        }
      }
    } else if (
      ts.isJsxAttribute(node) &&
      node.name.getText(sourceFile) === 'style' &&
      node.initializer &&
      ts.isJsxExpression(node.initializer) &&
      node.initializer.expression
    ) {
      const expr = unwrapParens(node.initializer.expression);
      if (ts.isArrowFunction(expr) || ts.isFunctionExpression(expr)) {
        violations.push(
          `${fileName}: function-valued JSX style prop (dropped under NativeWind/RN 0.88 Fabric)`,
        );
      }
    } else if (ts.isJsxAttribute(node) && node.name.getText(sourceFile) === 'size') {
      const opening = node.parent?.parent;
      if (
        opening &&
        (ts.isJsxOpeningElement(opening) || ts.isJsxSelfClosingElement(opening)) &&
        opening.tagName.getText(sourceFile) === 'AppText' &&
        node.initializer &&
        ts.isJsxExpression(node.initializer) &&
        node.initializer.expression
      ) {
        const value = resolveStaticNumber(node.initializer.expression);
        if (value !== null && value < MIN_FONT_SIZE) {
          violations.push(`${fileName}: <AppText size={${value}}> < ${MIN_FONT_SIZE}`);
        }
      }
    } else if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      checkTextForEmojiAndPermissions(node.text, true);
    } else if (ts.isJsxText(node)) {
      checkTextForEmojiAndPermissions(node.text, false);
    }

    ts.forEachChild(node, visit);
  };
  visit(sourceFile);

  return violations;
}

export function scanNativeSourceHygiene(sourceText: string, fileName: string): string[] {
  // Replace comments with spaces while keeping string literals intact (preserves https:// URLs).
  const withoutComments = sourceText.replace(
    /"(?:\\.|[^"\\])*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g,
    (match) => (match.startsWith('"') ? match : ' '),
  );
  const match = NATIVE_NETWORK_REGEX.exec(withoutComments);
  return match ? [`${fileName}: native network API "${match[0]}"`] : [];
}

function linearizeChannel(channel: number): number {
  const srgb = channel / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) {
    throw new Error(`Expected 6-digit hex color, received "${hex}"`);
  }
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  return 0.2126 * linearizeChannel(r) + 0.7152 * linearizeChannel(g) + 0.0722 * linearizeChannel(b);
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('static hygiene scanner self-test', () => {
  it('detects banned APIs, aliased fetch, combined imports, flags, fonts, and native networking', () => {
    expect(scanTypeScriptHygiene(`const f = fetch; f('/x');`, 'a.ts')).not.toHaveLength(0);
    expect(scanTypeScriptHygiene(`globalThis.fetch('/x');`, 'a.ts')).not.toHaveLength(0);
    expect(scanTypeScriptHygiene(`const x = { bypassDnd:true };`, 'a.ts')).not.toHaveLength(0);
    expect(
      scanTypeScriptHygiene(`import RN, { SafeAreaView } from 'react-native';`, 'a.tsx'),
    ).not.toHaveLength(0);
    expect(
      scanTypeScriptHygiene(`import * as RN from 'react-native'; const C = RN.SafeAreaView;`, 'a.tsx'),
    ).not.toHaveLength(0);
    expect(scanTypeScriptHygiene(`const flag = '🇩🇪';`, 'a.ts')).not.toHaveLength(0);
    expect(scanTypeScriptHygiene(`<AppText\n  size={ (10) } />`, 'a.tsx')).not.toHaveLength(0);
    expect(scanTypeScriptHygiene(`const s = { fontSize: (11) };`, 'a.ts')).not.toHaveLength(0);
    expect(
      scanTypeScriptHygiene(
        `<Pressable style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })} />`,
        'a.tsx',
      ),
    ).not.toHaveLength(0);
    expect(
      scanTypeScriptHygiene(
        `<Pressable style={function ({ pressed }) { return { opacity: pressed ? 0.5 : 1 }; }} />`,
        'a.tsx',
      ),
    ).not.toHaveLength(0);
    expect(
      scanNativeSourceHygiene(`val c = url.openConnection() as HttpURLConnection`, 'A.kt'),
    ).not.toHaveLength(0);
    expect(
      scanNativeSourceHygiene(`let task = URLSession.shared.dataTask(with: u)`, 'A.swift'),
    ).not.toHaveLength(0);

    expect(
      collectExpoGoogleFontSpecifiers(
        `
        import { Inter_400Regular } from '@expo-google-fonts/inter';
        export { Lexend_500Medium } from '@expo-google-fonts/lexend';
        const s = require('@expo-google-fonts/source-sans-3');
        const d = import('@expo-google-fonts/roboto');
        import { Lexend_700Bold } from '@expo-google-fonts/lexend/700Bold';
        `,
        'fonts.ts',
      ),
    ).toEqual([
      '@expo-google-fonts/inter',
      '@expo-google-fonts/lexend',
      '@expo-google-fonts/source-sans-3',
      '@expo-google-fonts/roboto',
      '@expo-google-fonts/lexend/700Bold',
    ]);
  });

  it('allows only a direct IWKZ endpoint call in the API client', () => {
    const source = `fetch(IWKZ_PRAYER_TIME_URL);`;
    expect(scanTypeScriptHygiene(source, 'src/features/prayer/iwkzPrayerApi.ts')).toEqual([]);
    expect(scanTypeScriptHygiene(source, 'src\\features\\prayer\\iwkzPrayerApi.ts')).toEqual([]);
    expect(scanTypeScriptHygiene(source, 'src/features/prayer/resolveIwkzBerlinDay.ts')).toHaveLength(1);
    expect(scanTypeScriptHygiene(source, 'src/other/iwkzPrayerApi.ts')).toHaveLength(1);
  });

  it.each([
    'new XMLHttpRequest()', "new WebSocket('wss://example.test')", "globalThis.fetch('/x')",
    "global.fetch('/x')", "window['fetch']('/x')", 'reverseGeocodeAsync()',
    "import axios from 'axios'", "require('@react-native-community/netinfo')",
    "import { fetch } from 'expo/fetch'", "import('expo/fetch')", 'export { fetch }',
    'const http = fetch', "fetch('https://other.example')",
    'const { fetch: f } = globalThis', '(globalThis as any).fetch',
    'const g = globalThis; g.fetch',
  ])('still rejects %s in the IWKZ API client', (source) => {
    expect(scanTypeScriptHygiene(source, 'src/features/prayer/iwkzPrayerApi.ts')).toHaveLength(1);
  });

  it('ignores harmless comments, object.fetch(), copyright symbols, safe imports, and >= 12sp fonts', () => {
    expect(
      scanTypeScriptHygiene(
        `
        // reverseGeocodeAsync, fetch('/x'), bypassDnd: true are forbidden
        /* USE_EXACT_ALARM */
        import { SafeAreaView } from 'react-native-safe-area-context';
        const val = cache.fetch('k');
        const { fetch: lookup } = cache;
        const g = globalThis;
        function read(g: typeof cache) { return g.fetch('k'); }
        const note = '© 2026 IWKZ Berlin';
        const el = <AppText size={12}>{'®'}</AppText>;
        const style = { fontSize: 12 };
        `,
        'ok.tsx',
      ),
    ).toEqual([]);
    expect(scanNativeSourceHygiene(`// Do not use URLSession or OkHttp`, 'Ok.swift')).toEqual([]);
  });
});

const ALLOWED_FONT_SUBPATH_IMPORTS = [
  '@expo-google-fonts/lexend/500Medium',
  '@expo-google-fonts/lexend/600SemiBold',
  '@expo-google-fonts/lexend/700Bold',
  '@expo-google-fonts/scheherazade-new/400Regular',
  '@expo-google-fonts/source-sans-3/400Regular',
  '@expo-google-fonts/source-sans-3/500Medium',
  '@expo-google-fonts/source-sans-3/600SemiBold',
] as const;

const BARE_FONT_PACKAGE_REGEX = /^@expo-google-fonts\/[^/]+$/;

function collectExpoGoogleFontSpecifiers(sourceText: string, fileName: string): string[] {
  const scriptKind = fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(
    fileName,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    scriptKind,
  );
  const specifiers: string[] = [];

  const recordIfFont = (spec: string) => {
    if (spec.startsWith('@expo-google-fonts/')) {
      specifiers.push(spec);
    }
  };

  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      recordIfFont(node.moduleSpecifier.text);
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      recordIfFont(node.moduleSpecifier.text);
    } else if (
      ts.isCallExpression(node) &&
      node.arguments.length === 1 &&
      ts.isStringLiteralLike(node.arguments[0]!) &&
      ((ts.isIdentifier(node.expression) && node.expression.text === 'require') ||
        node.expression.kind === ts.SyntaxKind.ImportKeyword)
    ) {
      recordIfFont(node.arguments[0]!.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);

  return specifiers;
}

describe('release hygiene invariants', () => {
  it('locks app.json privacy, exact permission sets, location flags, SDK 58 schema, and plugins', () => {
    const appJson = readJson<{
      expo: {
        newArchEnabled?: boolean;
        ios?: { infoPlist?: Record<string, unknown> };
        android?: {
          allowBackup?: boolean;
          permissions?: string[];
          blockedPermissions?: string[];
        };
        plugins?: unknown[];
      };
    }>('app.json');

    const { expo } = appJson;
    expect(expo.newArchEnabled).toBeUndefined();
    expect(expo.android?.allowBackup).toBe(false);
    expect(sortedUnique(expo.android?.permissions)).toEqual([...LOCKED_ANDROID_PERMISSIONS].sort());
    expect(sortedUnique(expo.android?.blockedPermissions)).toEqual(
      [...LOCKED_BLOCKED_PERMISSIONS].sort(),
    );
    expect(expo.ios?.infoPlist?.ITSAppUsesNonExemptEncryption).toBe(false);

    const plugins = expo.plugins ?? [];
    expect(plugins).toContainEqual(['expo-sqlite', { enableFTS: true }]);
    expect(plugins).toContain('./plugins/with-adhan-sound.ts');
    expect(plugins).toContain('expo-background-task');
    expect(plugins).toContainEqual([
      'react-native-notify-kit',
      {
        android: {
          icons: [
            {
              name: 'ic_notification',
              path: './assets/android-icon-monochrome.png',
              type: 'small',
            },
          ],
        },
      },
    ]);

    const locationPlugin = plugins.find(
      (entry): entry is [string, Record<string, unknown>] =>
        Array.isArray(entry) && entry[0] === 'expo-location',
    );
    expect(locationPlugin).toBeDefined();
    expect(locationPlugin?.[1]).toMatchObject({
      locationAlwaysAndWhenInUsePermission: false,
      locationAlwaysPermission: false,
      motionUsagePermission: false,
      isIosBackgroundLocationEnabled: false,
      isAndroidBackgroundLocationEnabled: false,
      isAndroidForegroundServiceEnabled: false,
    });
  });

  it('locks EAS build profiles, distribution, version source, and development config', () => {
    const easJson = readJson<{
      cli?: { appVersionSource?: string };
      build?: {
        development?: {
          distribution?: string;
          android?: { buildType?: string; gradleCommand?: string };
          ios?: { simulator?: boolean };
        };
        preview?: { distribution?: string; android?: { buildType?: string } };
        production?: { autoIncrement?: boolean; android?: { buildType?: string } };
      };
    }>('eas.json');

    expect(easJson.cli?.appVersionSource).toBe('remote');
    expect(easJson.build?.development?.distribution).toBe('internal');
    expect(easJson.build?.development?.android?.buildType).toBe('apk');
    expect(easJson.build?.development?.android?.gradleCommand).toBe(':app:assembleDebug');
    expect(easJson.build?.development?.ios?.simulator).toBe(true);
    expect(easJson.build?.preview?.distribution).toBe('internal');
    expect(easJson.build?.preview?.android?.buildType).toBe('apk');
    expect(easJson.build?.production?.android?.buildType).toBe('app-bundle');
    expect(easJson.build?.production?.autoIncrement).toBe(true);
  });

  it('keeps bundled offline assets present and within release bounds', () => {
    const audioStat = fs.statSync(path.join(ROOT, 'assets/audio/adhan_short.mp3'));
    expect(audioStat.isFile()).toBe(true);
    expect(audioStat.size).toBeGreaterThanOrEqual(1);
    expect(audioStat.size).toBeLessThanOrEqual(1_048_576);

    const dbStat = fs.statSync(path.join(ROOT, 'assets/db/quran_v2.db'));
    expect(dbStat.isFile()).toBe(true);
    expect(dbStat.size).toBeLessThanOrEqual(14 * 1024 * 1024);
    expect(fs.existsSync(path.join(ROOT, 'assets/db/quran_v1.db'))).toBe(false);

    const prayerData = readJson<{ schemaVersion: number; tables?: { normal?: object; leap?: object } }>(
      'assets/data/iwkz-prayer-berlin.json',
    );
    expect(prayerData.schemaVersion).toBe(2);
    expect(prayerData.tables?.normal).toBeDefined();
    expect(prayerData.tables?.leap).toBeDefined();
  });

  it('passes TypeScript AST and native Kotlin/Swift runtime hygiene scans', () => {
    const tsFiles = [
      'index.ts',
      ...collectFiles('app', /\.(ts|tsx)$/),
      ...collectFiles('src', /\.(ts|tsx)$/),
      ...collectFiles('plugins', /\.(ts|tsx)$/),
      ...collectFiles('modules', /\.(ts|tsx)$/),
    ];
    const nativeFiles = collectFiles('modules', /\.(kt|swift)$/);
    expect(tsFiles.length).toBeGreaterThan(20);
    expect(nativeFiles.length).toBeGreaterThanOrEqual(2);

    const violations: string[] = [];
    for (const file of tsFiles) {
      violations.push(...scanTypeScriptHygiene(fs.readFileSync(path.join(ROOT, file), 'utf8'), file));
    }
    for (const file of nativeFiles) {
      violations.push(
        ...scanNativeSourceHygiene(fs.readFileSync(path.join(ROOT, file), 'utf8'), file),
      );
    }
    expect(violations).toEqual([]);
  });

  it('preserves DESIGN.md §2/§7 typography, WCAG AA contrast ratios (>= 4.5:1), and full SIL OFL 1.1 notice', () => {
    expect(MIN_FONT_SIZE).toBe(12);
    expect(MAX_FONT_SIZE_MULTIPLIER).toBe(1.35);
    expect(ARABIC_PRESETS).toEqual({
      S: { fontSize: 24, lineHeight: 52, paddingVertical: 8 },
      M: { fontSize: 28, lineHeight: 60, paddingVertical: 8 },
      L: { fontSize: 32, lineHeight: 68, paddingVertical: 8 },
      XL: { fontSize: 38, lineHeight: 80, paddingVertical: 8 },
    });
    expect(ARABIC_TEXT_BASE_STYLE.includeFontPadding).toBe(true);

    const tokenPairs = [
      ['textPrimary/background', 'textPrimary', 'background'],
      ['textPrimary/surface', 'textPrimary', 'surface'],
      ['textSecondary/background', 'textSecondary', 'background'],
      ['textSecondary/surface', 'textSecondary', 'surface'],
      ['textSecondary/surfaceElevated', 'textSecondary', 'surfaceElevated'],
      ['iconMuted/surface', 'iconMuted', 'surface'],
      ['onPrimary/primary', 'onPrimary', 'primary'],
      ['onPrimary/primaryPressed', 'onPrimary', 'primaryPressed'],
      ['primaryTextOnSubtle/primarySubtle', 'primaryTextOnSubtle', 'primarySubtle'],
      ['accentText/surface', 'accentText', 'surface'],
      ['accentText/accentSubtle', 'accentText', 'accentSubtle'],
      ['errorText/surface', 'errorText', 'surface'],
      ['errorText/errorSubtle', 'errorText', 'errorSubtle'],
      ['success/surface', 'success', 'surface'],
      ['disabledText/disabledBg', 'disabledText', 'disabledBg'],
    ] as const;

    for (const [mode, tokens] of [
      ['light', LIGHT_TOKENS],
      ['dark', DARK_TOKENS],
    ] as const) {
      for (const [label, fg, bg] of tokenPairs) {
        const ratio = contrastRatio(tokens[fg], tokens[bg]);
        expect({ mode, label, ratio: Number(ratio.toFixed(2)), ok: ratio >= 4.5 }).toEqual({
          mode,
          label,
          ratio: Number(ratio.toFixed(2)),
          ok: true,
        });
      }
    }

    const heroPairs = [
      ['light', HERO_TOKENS.light, 'title', 'bgStart'],
      ['light', HERO_TOKENS.light, 'title', 'bgEnd'],
      ['light', HERO_TOKENS.light, 'eyebrow', 'bgStart'],
      ['light', HERO_TOKENS.light, 'meta', 'bgStart'],
      ['light', HERO_TOKENS.light, 'time', 'bgStart'],
      ['light', HERO_TOKENS.light, 'countdown', 'bgStart'],
      ['dark', HERO_TOKENS.dark, 'title', 'bgStart'],
      ['dark', HERO_TOKENS.dark, 'eyebrow', 'bgStart'],
      ['dark', HERO_TOKENS.dark, 'meta', 'bgStart'],
      ['dark', HERO_TOKENS.dark, 'time', 'bgStart'],
      ['dark', HERO_TOKENS.dark, 'countdown', 'bgStart'],
    ] as const;

    for (const [mode, hero, fg, bg] of heroPairs) {
      const ratio = contrastRatio(hero[fg], hero[bg]);
      expect({ mode, pair: `${fg}/${bg}`, ratio: Number(ratio.toFixed(2)), ok: ratio >= 4.5 }).toEqual({
        mode,
        pair: `${fg}/${bg}`,
        ratio: Number(ratio.toFixed(2)),
        ok: true,
      });
    }

    expect(FONT_OFL_NOTICE).toContain('The Lexend Project Authors');
    expect(FONT_OFL_NOTICE).toContain('Adobe');
    expect(FONT_OFL_NOTICE).toContain('SIL Global');
    expect(FONT_OFL_NOTICE).toContain('SIL OPEN FONT LICENSE Version 1.1');
  });

  it('imports only per-weight @expo-google-fonts subpaths in typography.ts and bans root barrels across app/ and src/', () => {
    const typographyRelPath = 'src/shared/theme/typography.ts';
    const typographySpecs = collectExpoGoogleFontSpecifiers(
      fs.readFileSync(path.join(ROOT, typographyRelPath), 'utf8'),
      typographyRelPath,
    );
    const bareInTypography = typographySpecs.filter((spec) => BARE_FONT_PACKAGE_REGEX.test(spec));
    expect(bareInTypography).toEqual([]);
    expect([...typographySpecs].sort()).toEqual([...ALLOWED_FONT_SUBPATH_IMPORTS].sort());

    const allSourceFiles = [
      ...collectFiles('app', /\.(ts|tsx)$/),
      ...collectFiles('src', /\.(ts|tsx)$/),
    ];
    const bareViolations: string[] = [];
    for (const file of allSourceFiles) {
      const specs = collectExpoGoogleFontSpecifiers(
        fs.readFileSync(path.join(ROOT, file), 'utf8'),
        file,
      );
      for (const spec of specs) {
        if (BARE_FONT_PACKAGE_REGEX.test(spec)) {
          bareViolations.push(`${file}: bare root font barrel "${spec}"`);
        }
      }
    }
    expect(bareViolations).toEqual([]);
  });
});
