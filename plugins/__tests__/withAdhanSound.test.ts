import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { applyAdhanSoundToAndroidRes } from '../with-adhan-sound';

function withProject(test: (root: string, rawDir: string, source: string) => void) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'iwkz-adhan-'));
  const rawDir = path.join(root, 'android', 'app', 'src', 'main', 'res', 'raw');
  const source = path.join(root, 'assets', 'audio', 'adhan_short.mp3');
  try {
    fs.mkdirSync(path.dirname(source), { recursive: true });
    test(root, rawDir, source);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

it('copies audio and creates an idempotent shrinker keep file', () => {
  withProject((root, rawDir, source) => {
    fs.writeFileSync(source, 'audio fixture');
    const { audioTargetPath, keepXmlPath } = applyAdhanSoundToAndroidRes(root);
    expect(audioTargetPath).toBe(path.join(rawDir, 'adhan_short.mp3'));
    expect(keepXmlPath).toBe(path.join(rawDir, 'keep.xml'));
    expect(fs.readFileSync(audioTargetPath, 'utf8')).toBe('audio fixture');
    const xml = fs.readFileSync(keepXmlPath, 'utf8');
    expect(xml).toContain('xmlns:tools="http://schemas.android.com/tools"');
    expect(xml).toContain('tools:keep="@raw/adhan_short"');
    applyAdhanSoundToAndroidRes(root);
    expect(fs.readFileSync(keepXmlPath, 'utf8')).toBe(xml);
  });
});

it.each([
  ['<resources tools:keep="@raw/other, @raw/other" />', 'tools:keep="@raw/other,@raw/adhan_short"'],
  ['<resources tools:discard="@raw/unused"></resources>', 'tools:keep="@raw/adhan_short"'],
])('merges into %s', (xml, expectedKeep) => {
  withProject((root, rawDir, source) => {
    fs.writeFileSync(source, 'audio fixture');
    fs.mkdirSync(rawDir, { recursive: true });
    fs.writeFileSync(path.join(rawDir, 'keep.xml'), xml);
    const { keepXmlPath } = applyAdhanSoundToAndroidRes(root);
    const updated = fs.readFileSync(keepXmlPath, 'utf8');
    expect(updated).toContain(expectedKeep);
    expect(updated).toContain('xmlns:tools="http://schemas.android.com/tools"');
    if (xml.includes('tools:discard')) expect(updated).toContain('tools:discard="@raw/unused"');
  });
});

it('rejects a missing audio file', () => {
  withProject((root) => {
    expect(() => applyAdhanSoundToAndroidRes(root)).toThrow(/Adhan audio file is missing/);
  });
});

it.each([0, 1_048_577])('rejects an audio file of %d bytes', (size) => {
  withProject((root, _rawDir, source) => {
    fs.writeFileSync(source, Buffer.alloc(size));
    expect(() => applyAdhanSoundToAndroidRes(root)).toThrow(/between 1 and 1048576 bytes/);
  });
});
