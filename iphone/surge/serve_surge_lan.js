const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 8765;
const dir = __dirname;
const scriptFile = path.join(dir, 'pokecatch_surge_inject.js');

function getLanIp() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        candidates.push({ name, address: net.address });
      }
    }
  }
  const preferred = candidates.find(c =>
    /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(c.address) &&
    !/vEthernet|WSL|VMware|VirtualBox|Loopback|Mihomo|Clash|Tailscale/i.test(c.name)
  );
  return (preferred || candidates[0] || { address: '127.0.0.1' }).address;
}

function getScriptMeta() {
  const stat = fs.statSync(scriptFile);
  const head = fs.readFileSync(scriptFile, 'utf8').slice(0, 320);
  const m = head.match(/v(\d+\.\d+\.\d+)/i);
  const ver = m ? m[1] : 'latest';
  const stamp = Math.floor(stat.mtimeMs / 1000);
  return { ver, stamp, tag: `${ver}-${stamp}` };
}

const hostName = `${os.hostname().toLowerCase()}.local`;
const lanIp = getLanIp();

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  const host = req.headers.host || `${hostName}:${PORT}`;

  if (urlPath === '/PokeCatch-x8.sgmodule' || urlPath === '/') {
    try {
      const meta = getScriptMeta();
      const sgmodule = [
        '#!name=PokéCatch Kit',
        `#!desc=PokéCatch Kit v${meta.ver}：官方 PWA 免刷新实时辅助（×5/×8/×10 稳定倍速、异色团体战 100% 必捕、徘徊必闪必捕、收集解锁整合包、横屏全视野布局与输入防放大）。`,
        '',
        '[Header Rewrite]',
        '^https://pokecatch-online\\.app/boot\\.js header-del If-None-Match',
        '^https://pokecatch-online\\.app/boot\\.js header-del If-Modified-Since',
        '',
        '[Script]',
        `PokeCatchInject = type=http-response,pattern=^https://pokecatch-online\\.app/boot\\.js,requires-body=1,max-size=1048576,timeout=10,script-path=http://${host}/pokecatch_surge_inject.js?v=${meta.tag}`,
        '',
        '[MITM]',
        'hostname = %APPEND% pokecatch-online.app',
        ''
      ].join('\n');
      console.log(`[${new Date().toLocaleTimeString()}] ${req.method} ${urlPath} -> 下发模块 v${meta.ver} (${Buffer.byteLength(sgmodule)} bytes)`);
      res.writeHead(200, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Length': Buffer.byteLength(sgmodule),
        'Cache-Control': 'no-store, no-cache, must-revalidate'
      });
      res.end(req.method === 'HEAD' ? '' : sgmodule);
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Failed to read pokecatch_surge_inject.js: ' + e.message);
    }
    return;
  }

  if (urlPath === '/pokecatch_surge_inject.js') {
    try {
      const js = fs.readFileSync(scriptFile, 'utf8');
      console.log(`[${new Date().toLocaleTimeString()}] ${req.method} ${req.url} -> 下发脚本 (${Buffer.byteLength(js)} bytes)`);
      res.writeHead(200, {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Content-Length': Buffer.byteLength(js),
        'Cache-Control': 'no-store, no-cache, must-revalidate'
      });
      res.end(req.method === 'HEAD' ? '' : js);
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Failed to read script: ' + e.message);
    }
    return;
  }

  if (urlPath === '/health') {
    const meta = getScriptMeta();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: true, version: meta.ver, tag: meta.tag }));
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
});

function printBanner(alreadyRunning) {
  const meta = getScriptMeta();
  console.log('==============================================================');
  console.log(`  PokéCatch Kit Surge 在线更新服务已就绪 (当前脚本 v${meta.ver})`);
  if (alreadyRunning) console.log('  [提示] 后台服务已在运行中，无需重复启动。');
  console.log('==============================================================');
  console.log('');
  console.log('【首次安装只需输入一次固定地址（换 Wi-Fi / 热点也不用重输）】');
  console.log('');
  console.log(`   推荐固定地址：http://${hostName}:${PORT}/PokeCatch-x8.sgmodule`);
  console.log(`   当前局域网IP：http://${lanIp}:${PORT}/PokeCatch-x8.sgmodule`);
  console.log('');
  console.log('【以后更新只需 1 步，无需再输 URL】');
  console.log('   在 Surge「模块」页 → 长按「PokeCatch x8 实时修改」→ 点「更新」');
  console.log('   （或点 Surge 首页 → 外部资源 → 更新全部）');
  console.log('   模块内置版本号戳，点击更新会强制拉取最新脚本，不会命中旧缓存！');
  console.log('   最后划掉后台官方 PokéCatch 重新打开即可生效。');
  console.log('==============================================================');
}

server.on('error', err => {
  if (err && err.code === 'EADDRINUSE') {
    printBanner(true);
    process.exit(0);
  }
  console.error('启动失败:', err.message);
  process.exit(1);
});

server.listen(PORT, '0.0.0.0', () => {
  printBanner(false);
});
