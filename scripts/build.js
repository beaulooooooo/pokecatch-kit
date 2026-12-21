const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const CHROME_DIR = path.join(ROOT, 'chrome');
const IPHONE_DIR = path.join(ROOT, 'iphone');
const SCRIPTING_DIR = path.join(IPHONE_DIR, 'scripting');
const SURGE_DIR = path.join(IPHONE_DIR, 'surge');

const GH_RAW_BASE = 'https://raw.githubusercontent.com/beaulooooooo/pokecatch-kit/main';

const manifest = JSON.parse(fs.readFileSync(path.join(CHROME_DIR, 'manifest.json'), 'utf8'));
const ver = manifest.version || '1.0.0';
const editorSrc = fs.readFileSync(path.join(CHROME_DIR, 'editor.js'), 'utf8');
const stamp = Math.floor(Date.now() / 1000);

fs.mkdirSync(SCRIPTING_DIR, { recursive: true });
fs.mkdirSync(SURGE_DIR, { recursive: true });

// 1. Safari / Stay / Userscripts 用户脚本
const userJsHeader = [
  '// ==UserScript==',
  '// @name         PokéCatch Kit · 原档编辑器 (×5/×8/×10 稳定版 / 手机全屏优化)',
  '// @namespace    https://pokecatch-online.app/',
  `// @version      ${ver}`,
  '// @description  全功能免刷新实时修改：×5/×8/×10 稳定倍速、异色团体战 100% 必捕、徘徊必闪必捕、收集解锁整合包、添加精灵、手机横屏适配与输入防放大。',
  '// @match        https://pokecatch-online.app/',
  '// @match        https://pokecatch-online.app/index.html',
  '// @run-at       document-start',
  '// @inject-into  page',
  '// @grant        none',
  '// @noframes',
  '// ==/UserScript==',
  ''
].join('\n');
fs.writeFileSync(path.join(IPHONE_DIR, 'PokeCatch-iPhone-Fullscreen.user.js'), userJsHeader + editorSrc, 'utf8');

// 2. iOS Scripting App 真全屏 WebView (index.tsx + script.json)
const fsStyleScript = [
  '(() => {',
  "  'use strict';",
  "  if (document.getElementById('pc-iphone-fs-style')) return;",
  "  const style = document.createElement('style');",
  "  style.id = 'pc-iphone-fs-style';",
  '  style.textContent = [',
  "    'html, body { background: #0c0e16 !important; overscroll-behavior: none !important; -webkit-touch-callout: none !important; }',",
  "    '.arena .adv-controls { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; background: rgba(12, 14, 22, 0.88) !important; }'",
  "  ].join('\\n');",
  '  (document.head || document.documentElement).appendChild(style);',
  '})();'
].join('\n');

const tsx = [
  `// PokéCatch Kit · iPhone Scripting 全屏模式脚本 v${ver}`,
  'import { Script, WebViewController } from "scripting"',
  '',
  'const GAME_URL = "https://pokecatch-online.app/"',
  `const FULLSCREEN_STYLE_SCRIPT: string = ${JSON.stringify(fsStyleScript)}`,
  `const EDITOR_SOURCE: string = ${JSON.stringify(editorSrc)}`,
  '',
  'async function run() {',
  '  const webView = new WebViewController({ allowsInlineMediaPlayback: true })',
  '  try {',
  '    await webView.setSettings({',
  '      allowsBackForwardNavigationGestures: false,',
  '      allowsLinkPreview: false,',
  '      bounces: false,',
  '      showsHorizontalScrollIndicator: false,',
  '      showsVerticalScrollIndicator: false,',
  '      backgroundColor: "#0c0e16",',
  '      underPageBackgroundColor: "#0c0e16",',
  '    })',
  '  } catch {}',
  '  try {',
  '    await webView.addUserScript({ source: EDITOR_SOURCE, injectionTime: "documentStart", forMainFrameOnly: true })',
  '    await webView.addUserScript({ source: FULLSCREEN_STYLE_SCRIPT, injectionTime: "documentEnd", forMainFrameOnly: true })',
  '    await webView.loadURL(GAME_URL)',
  '    await webView.present({ fullscreen: true })',
  '  } finally {',
  '    webView.dispose()',
  '    Script.exit()',
  '  }',
  '}',
  '',
  'run()',
  ''
].join('\n');
fs.writeFileSync(path.join(SCRIPTING_DIR, 'index.tsx'), tsx, 'utf8');

const scriptJson = {
  name: 'PokéCatch 全屏版',
  localizedNames: { zh: 'PokéCatch 全屏版 (×8)', en: 'PokéCatch Fullscreen (x8)' },
  description: `PokéCatch Kit v${ver} — 在 iPhone Scripting 中以全屏模式运行 PokéCatch。`,
  version: ver,
  color: 'rgba(184, 245, 139, 1)',
  icon: 'gamecontroller.fill',
  runInApp: true
};
fs.writeFileSync(path.join(SCRIPTING_DIR, 'script.json'), JSON.stringify(scriptJson, null, 2) + '\n', 'utf8');

// 3. Surge 官方 PWA 注入脚本 + 在线更新模块（根目录） + 局域网模块（iphone/surge）
const pwaPolish = [
  '(() => {',
  "  'use strict';",
  '  const apply = () => {',
  "    if (document.getElementById('pc-iphone-pwa-style')) return;",
  "    const st = document.createElement('style');",
  "    st.id = 'pc-iphone-pwa-style';",
  "    st.textContent = 'html,body{background:#0c0e16!important;overscroll-behavior:none!important}.arena .adv-controls{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;background:rgba(12,14,22,.88)!important}';",
  '    (document.head || document.documentElement)?.appendChild(st);',
  '  };',
  '  if (document.head || document.documentElement) apply();',
  "  else document.addEventListener('DOMContentLoaded', apply, { once: true });",
  '})();'
].join('\n');

const surgeJs = [
  `// PokéCatch Kit · Surge iOS/macOS 官方 PWA 实时注入脚本 v${ver}`,
  '// 拦截 https://pokecatch-online.app/boot.js（响应头自带 Cache-Control: no-cache，不被 sw.js 缓存）',
  '(() => {',
  '  if (typeof $response === "undefined" || !$response) { $done({}); return; }',
  '  const status = Number($response.status || 200);',
  '  const body = $response.body;',
  '  if (status !== 200 || typeof body !== "string" || !body.length) { $done({}); return; }',
  '  if (body.indexOf("pc.editor.run.12") !== -1) { $done({}); return; }',
  '',
  `  const INJECT_CODE = ${JSON.stringify(editorSrc + '\n' + pwaPolish)};`,
  '',
  '  const headers = {};',
  '  const raw = $response.headers || {};',
  '  for (const k of Object.keys(raw)) {',
  '    const low = k.toLowerCase();',
  '    if (low === "content-length" || low === "etag" || low === "last-modified" || low === "cache-control") continue;',
  '    headers[k] = raw[k];',
  '  }',
  '  headers["Cache-Control"] = "no-store, no-cache, must-revalidate";',
  '',
  '  $done({ headers, body: INJECT_CODE + "\\n;" + body });',
  '})();',
  ''
].join('\n');

const makeSgmodule = scriptPath => [
  '#!name=PokéCatch Kit',
  `#!desc=PokéCatch Kit v${ver}：官方 PWA 免刷新实时辅助（×5/×8/×10 稳定倍速、异色团体战 100% 必捕、徘徊必闪必捕、收集解锁整合包、横屏全视野布局与输入防放大）。`,
  '',
  '[Header Rewrite]',
  '^https://pokecatch-online\\.app/boot\\.js header-del If-None-Match',
  '^https://pokecatch-online\\.app/boot\\.js header-del If-Modified-Since',
  '',
  '[Script]',
  `PokeCatchInject = type=http-response,pattern=^https://pokecatch-online\\.app/boot\\.js,requires-body=1,max-size=1048576,timeout=10,script-path=${scriptPath}`,
  '',
  '[MITM]',
  'hostname = %APPEND% pokecatch-online.app',
  ''
].join('\n');

// 根目录：GitHub 永久在线更新版
fs.writeFileSync(path.join(ROOT, 'pokecatch_surge_inject.js'), surgeJs, 'utf8');
fs.writeFileSync(path.join(ROOT, 'PokeCatch-x8.sgmodule'), makeSgmodule(`${GH_RAW_BASE}/pokecatch_surge_inject.js?v=${ver}-${stamp}`), 'utf8');

// iphone/surge：本地 / 局域网版
fs.writeFileSync(path.join(SURGE_DIR, 'pokecatch_surge_inject.js'), surgeJs, 'utf8');
fs.writeFileSync(path.join(SURGE_DIR, 'PokeCatch-x8.sgmodule'), makeSgmodule('pokecatch_surge_inject.js'), 'utf8');

// 同步 package.json 版本号
const pkgPath = path.join(ROOT, 'package.json');
if (fs.existsSync(pkgPath)) {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  if (pkg.version !== ver) {
    pkg.version = ver;
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  }
}

// 4. 在模拟 Surge 环境中校验编译产物语法
let doneResult = null;
const mockBoot = 'console.log("mock boot.js");';
vm.runInNewContext(surgeJs, {
  $response: { status: 200, headers: { 'Content-Type': 'application/javascript', ETag: 'W/"1"' }, body: mockBoot },
  $done: obj => { doneResult = obj; }
});
if (!doneResult || typeof doneResult.body !== 'string') throw new Error('Surge script verification failed');
new vm.Script(doneResult.body);

console.log(`Built PokéCatch Kit v${ver} for all targets (stamp=${stamp}).`);
