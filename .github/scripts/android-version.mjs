import fs from 'node:fs';

const config = JSON.parse(fs.readFileSync('src-tauri/tauri.conf.json', 'utf8'));
const overrides = JSON.parse(fs.readFileSync('src-tauri/tauri.ci.conf.json', 'utf8'));
const version = overrides.version ?? config.version;
const versionCode = overrides.bundle?.android?.versionCode;

if (!/^\d+\.\d+\.\d+$/.test(version)) {
  throw new Error('Android releases require a stable version, e.g. 0.1.5');
}
if (!Number.isInteger(versionCode) || versionCode < 1 || versionCode > 2100000000) {
  throw new Error('Android releases require a positive versionCode <= 2100000000');
}

const path = 'src-tauri/gen/android/app/src/main/AndroidManifest.xml';
const manifest = fs.readFileSync(path, 'utf8');
if (!/<manifest\b[^>]*>/.test(manifest)) {
  throw new Error(`Missing <manifest> in ${path}`);
}

// Keep the generated project disposable. Gradle receives the same values from
// Tauri; write them explicitly to the app manifest as well for store metadata.
fs.writeFileSync(path, manifest.replace(/<manifest\b[^>]*>/, (root) => {
  const clean = root.replace(/\s+android:version(?:Name|Code)\s*=\s*(?:"[^"]*"|'[^']*')/g, '');
  return clean.replace(/>$/, ` android:versionName="${version}" android:versionCode="${versionCode}">`);
}));
console.log(`Android manifest: versionName=${version}, versionCode=${versionCode}`);
