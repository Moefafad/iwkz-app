import { createRunOncePlugin, withDangerousMod, type ConfigPlugin } from 'expo/config-plugins';
import * as fs from 'node:fs';
import * as path from 'node:path';

const androidToolsNamespace = 'http://schemas.android.com/tools';
const audioResource = '@raw/adhan_short';

export function applyAdhanSoundToAndroidRes(projectRoot: string) {
  const source = path.join(projectRoot, 'assets', 'audio', 'adhan_short.mp3');
  const filename = path.basename(source);
  if (!/^[a-z0-9_]+\.mp3$/.test(filename)) {
    throw new Error(`Invalid Android audio resource filename: ${filename}`);
  }
  if (!fs.existsSync(source)) {
    throw new Error(`Adhan audio file is missing: ${source}`);
  }
  const stat = fs.statSync(source);
  if (!stat.isFile() || stat.size === 0 || stat.size > 1_048_576) {
    throw new Error(`Adhan audio must be a file between 1 and 1048576 bytes: ${source}`);
  }

  const rawDir = path.join(projectRoot, 'android', 'app', 'src', 'main', 'res', 'raw');
  fs.mkdirSync(rawDir, { recursive: true });
  const audioTargetPath = path.join(rawDir, filename);
  const keepXmlPath = path.join(rawDir, 'keep.xml');
  fs.copyFileSync(source, audioTargetPath);

  if (!fs.existsSync(keepXmlPath)) {
    fs.writeFileSync(keepXmlPath, `<?xml version="1.0" encoding="utf-8"?>\n<resources xmlns:tools="${androidToolsNamespace}"\n    tools:keep="${audioResource}" />\n`);
  } else {
    const original = fs.readFileSync(keepXmlPath, 'utf8');
    const updated = original.replace(/<resources\b([^>]*?)(\/?>)/, (tag, attributes: string, close: string) => {
      const keep = /\btools:keep\s*=\s*(["'])(.*?)\1/s;
      const resources = (keep.exec(attributes)?.[2] ?? '').split(',').map((item) => item.trim()).filter(Boolean);
      const hasNamespace = /\bxmlns:tools\s*=/.test(attributes);
      if (resources.includes(audioResource) && hasNamespace) return tag;

      const keepAttribute = `tools:keep="${[...new Set([...resources, audioResource])].join(',')}"`;
      const namespace = hasNamespace ? '' : ` xmlns:tools="${androidToolsNamespace}"`;
      const updatedAttributes = keep.test(attributes)
        ? attributes.replace(keep, keepAttribute).trimEnd()
        : `${attributes.trimEnd()} ${keepAttribute}`;
      return `<resources${updatedAttributes}${namespace}${close === '/>' ? ' />' : close}`;
    });
    if (updated !== original) fs.writeFileSync(keepXmlPath, updated);
  }

  return { audioTargetPath, keepXmlPath };
}

const withAdhanSound: ConfigPlugin = (config) => withDangerousMod(config, ['android', (modConfig) => {
  applyAdhanSoundToAndroidRes(modConfig.modRequest.projectRoot);
  return modConfig;
}]);

export default createRunOncePlugin(withAdhanSound, 'with-adhan-sound', '1.0.0');
