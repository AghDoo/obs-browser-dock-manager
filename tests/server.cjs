const http = require('node:http');
const fs = require('node:fs');
const pages = ['Twitch','YouTube','KICK','Control'];
const seen = new Set();
const server = http.createServer((req, res) => {
  const url = new URL(req.url,'http://127.0.0.1:49377');
  const name = url.pathname.slice(1);
  if (!pages.includes(name)) return res.writeHead(404).end();
  const report = url.searchParams.get('report');
  if (report) {
    const line = name + ' ' + report;
    seen.add(line);
    console.log(line);
    return res.writeHead(204).end();
  }
  res.writeHead(200, {'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
  let html = fs.readFileSync(__dirname + '/fixture.html', 'utf8');
  if (process.env.DOCK_TEST_STREAM) html = html.replace('<meta', '<html data-stream="1"><meta');
  res.end(html);
}).listen(49377,'127.0.0.1');
setTimeout(() => {
  let ok = true;
  if (process.env.DOCK_TEST_SETTINGS && !seen.has('Control 2-true-720')) {
    console.error('套用後對照組沒有單獨靜音');
    ok = false;
  }
  for (const [name, expected] of Object.entries({Twitch:'360',YouTube:'144',KICK:'160',Control:'720'})) {
    const checks = ['manual-false-720-' + (name === 'Control' ? 0 : 1)];
    if (process.env.DOCK_TEST_STREAM && name !== 'Control')
      checks.push('before-false-720-1', 'after-true-' + expected + '-2');
    for (const check of checks) {
      if (!seen.has(name + ' ' + check)) { ok = false; console.error('缺少',name,check); }
    }
    for (const phase of [0,1,2]) {
      const key = name + ' ' + phase + '-' + (name !== 'Control') + '-' + expected;
      if (!seen.has(key)) { ok = false; console.error('缺少',key); }
    }
  }
  console.log(ok ? 'PASS' : 'FAIL');
  process.exitCode = ok ? 0 : 1;
  server.close();
}, 30000);
