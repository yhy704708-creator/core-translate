/* اختبار صفحة النماذج كما يراها المستخدم: الجدول، شجرة الملفات، الترجمة الحقيقية، مسح الكاش */
const { JSDOM, VirtualConsole } = require('jsdom');
const http = require('http');
const fs = require('fs');
const path = require('path');
const root = __dirname + '/..';

let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x !== undefined ? ' | ' + x : '')); } };

const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.txt': 'text/plain' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = path.join(root, u === '/' ? 'index.html' : u);
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.statusCode = 404; res.end('404'); return; }
  res.setHeader('content-type', types[path.extname(p)] || 'text/plain; charset=utf-8');
  res.end(fs.readFileSync(p));
});

(async () => {
  await new Promise(r => server.listen(0, r));
  const port = server.address().port;
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', e => errors.push(String(e.message)));
  const base = `http://localhost:${port}/`;
  const dom = await JSDOM.fromURL(base + 'models.html', {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      /* المتصفح فيه fetch أصلًا؛ jsdom لأ. نوفّره من Node */
      win.fetch = (u, o) => fetch(new URL(u, base).href, o);
      win.caches = undefined;
    }
  });
  const w = dom.window, d = w.document;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  await wait(1200);

  const rows = d.querySelectorAll('#dirs tbody tr');
  const idxDisk = JSON.parse(fs.readFileSync(path.join(root, 'packs/index.json'), 'utf8'));
  ok('direction table has a row per pack', rows.length === idxDisk.packs.length, rows.length + '/' + idxDisk.packs.length);
  ok('table shows both English directions', /عربي ← إنجليزي/.test(rows[0].textContent) && /إنجليزي ← عربي/.test(rows[1].textContent),
    rows[0].textContent + ' || ' + rows[1].textContent);
  ok('table shows size and entry count', /\d+\.\d+ MB/.test(rows[0].textContent) && /,/.test(rows[0].textContent), rows[0].textContent);

  const packs = d.querySelectorAll('.pack');
  ok('a card per pack with its files', packs.length === idxDisk.packs.length, packs.length);
  packs[0].querySelector('.hd').dispatchEvent(new w.Event('click'));
  ok('file tree opens on click', packs[0].classList.contains('open'));
  const fileRows = packs[0].querySelectorAll('.frow');
  const arEnManifest = JSON.parse(fs.readFileSync(path.join(root, 'packs/ar-en/manifest.json'), 'utf8'));
  ok('file tree lists every shard plus a header', fileRows.length === arEnManifest.files.length + 1, fileRows.length);
  const links = Array.from(packs[0].querySelectorAll('.frow a'));
  ok('every shard has a download link', links.length === arEnManifest.files.length && links.every(a => /packs\/ar-en\/.+\.txt$/.test(a.getAttribute('href'))),
    links.slice(0, 2).map(a => a.getAttribute('href')).join(','));
  const core = links[0].getAttribute('href');
  const resp = await new Promise(r => http.get(`http://localhost:${port}/${core}`, res => {
    let b = ''; res.on('data', c => b += c); res.on('end', () => r({ code: res.statusCode, body: b }));
  }));
  ok('the first shard downloads and is a dictionary', resp.code === 200 && resp.body.split('\n').filter(Boolean).every(l => l.indexOf('|') > 0),
    resp.code + ' lines=' + resp.body.split('\n').length);

  /* الترجمة الحقيقية من الصفحة */
  const inp = d.getElementById('inp');
  ok('the demo starts in ar→en', /الطلاب/.test(inp.value), inp.value);
  d.getElementById('go').dispatchEvent(new w.Event('click'));
  await wait(2500);
  const out = d.getElementById('out').textContent;
  ok('the demo translates with the pack', /students|university|book/i.test(out) && !/[\u0621-\u064A]/.test(out), out);
  ok('the demo reports timings and coverage', /تجهيز الحزمة \d+ms/.test(d.getElementById('stat').textContent), d.getElementById('stat').textContent);

  /* الاتجاه الآخر */
  const sel = d.getElementById('dirSel');
  sel.value = 'en|ar';
  sel.dispatchEvent(new w.Event('change'));
  ok('switching direction swaps the sample', /students/i.test(inp.value), inp.value);
  d.getElementById('go').dispatchEvent(new w.Event('click'));
  await wait(2500);
  const out2 = d.getElementById('out').textContent;
  ok('en→ar works from the same page', /[\u0621-\u064A]/.test(out2) && !/[a-z]{3,}/i.test(out2), out2);

  /* مسح الكاش */
  d.getElementById('clr').dispatchEvent(new w.Event('click'));
  await wait(600);
  ok('cache clear reports back', /اتمسح الكاش/.test(d.getElementById('loadState').textContent), d.getElementById('loadState').textContent);

  ok('no page errors', errors.length === 0, errors.join(' | '));
  console.log(`MODELS-PAGE ${pass}/${pass + fail} (${Math.round(pass / (pass + fail) * 100)}%)`);
  server.close();
  process.exit(fail ? 1 : 0);
})();
