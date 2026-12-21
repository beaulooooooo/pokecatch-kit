const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');

const jsFiles = [
  'chrome/editor.js',
  'chrome/bridge.js',
  'chrome/popup.js',
  'pokecatch_surge_inject.js',
  'iphone/PokeCatch-iPhone-Fullscreen.user.js',
  'iphone/surge/pokecatch_surge_inject.js',
  'iphone/surge/serve_surge_lan.js',
  'scripts/build.js',
];

for (const rel of jsFiles) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) throw new Error('Missing file: ' + rel);
  execFileSync(process.execPath, ['--check', full], { stdio: 'inherit' });
}

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'chrome/manifest.json'), 'utf8'));
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const scriptJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'iphone/scripting/script.json'), 'utf8'));
const rootMod = fs.readFileSync(path.join(ROOT, 'PokeCatch-x8.sgmodule'), 'utf8');

if (manifest.version !== pkg.version || manifest.version !== scriptJson.version) {
  throw new Error(`Version mismatch: manifest=${manifest.version}, package=${pkg.version}, scripting=${scriptJson.version}`);
}
if (!rootMod.includes('https://raw.githubusercontent.com/beaulooooooo/pokecatch-surge/main/pokecatch_surge_inject.js?v=')) {
  throw new Error('Root PokeCatch-x8.sgmodule missing versioned GitHub raw script-path');
}
if (rootMod.includes('#!system=')) {
  throw new Error('Root PokeCatch-x8.sgmodule must not contain incompatible #!system= header');
}

console.log(`ALL CHECKS PASSED (v${manifest.version})!`);
