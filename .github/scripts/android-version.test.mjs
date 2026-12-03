import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('./android-version.mjs', import.meta.url));

function fixture(t, overrides, manifest = '<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application /></manifest>') {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'recuscan-version-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const manifestPath = path.join(cwd, 'src-tauri/gen/android/app/src/main/AndroidManifest.xml');
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(path.join(cwd, 'src-tauri/tauri.conf.json'), JSON.stringify({ version: '0.1.5' }));
  fs.writeFileSync(path.join(cwd, 'src-tauri/tauri.ci.conf.json'), JSON.stringify(overrides));
  fs.writeFileSync(manifestPath, manifest);
  return {
    run: () => spawnSync(process.execPath, [script], { cwd, encoding: 'utf8' }),
    read: () => fs.readFileSync(manifestPath, 'utf8'),
  };
}

test('writes the current version and CI versionCode; repeated runs are safe', (t) => {
  const f = fixture(t, { bundle: { android: { versionCode: 1000042 } } });
  assert.equal(f.run().status, 0);
  const manifest = f.read();
  assert.match(manifest, /android:versionName="0\.1\.5"/);
  assert.match(manifest, /android:versionCode="1000042"/);
  assert.match(manifest, /<application \/>/);
  assert.equal(f.run().status, 0);
  assert.equal(f.read(), manifest);
});

test('tag version overrides the base version and replaces existing attributes', (t) => {
  const f = fixture(t, { version: '0.3.0', bundle: { android: { versionCode: 1000043 } } },
    '<manifest xmlns:android="http://schemas.android.com/apk/res/android" android:versionName="0.1.4" android:versionCode="1"><application /></manifest>');
  assert.equal(f.run().status, 0);
  assert.match(f.read(), /android:versionName="0\.3\.0"/);
  assert.match(f.read(), /android:versionCode="1000043"/);
  assert.equal((f.read().match(/android:versionName=/g) ?? []).length, 1);
});

test('rejects invalid metadata without modifying the manifest', (t) => {
  for (const overrides of [
    { version: 'invalid', bundle: { android: { versionCode: 1 } } },
    {},
    { bundle: { android: { versionCode: 0 } } },
    { bundle: { android: { versionCode: 1.5 } } },
    { bundle: { android: { versionCode: 2100000001 } } },
  ]) {
    const f = fixture(t, overrides);
    const original = f.read();
    assert.notEqual(f.run().status, 0);
    assert.equal(f.read(), original);
  }
});

test('rejects a missing manifest root', (t) => {
  const f = fixture(t, { bundle: { android: { versionCode: 1 } } }, '<application />');
  assert.notEqual(f.run().status, 0);
  assert.equal(f.read(), '<application />');
});
