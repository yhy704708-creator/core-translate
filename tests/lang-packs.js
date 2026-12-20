/* اختبار حزم اللغات العشر + صفحتي الموقع بعد التصميم الجديد */
const { JSDOM, VirtualConsole } = require('jsdom');
const http = require('http');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');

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
  const base = `http://localhost:${port}/`;
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push(String(e.message)));

  const dom = await JSDOM.fromURL(base + 'index.html', {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.fetch = (u, o) => fetch(new URL(u, base).href, o);
      win.caches = undefined;
      win.navigator.clipboard = { writeText: () => Promise.resolve() };
    }
  });
  const w = dom.window, d = w.document;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  await wait(1500);

  const sel = d.getElementById('q-dir');
  ok('quick card lists every direction', sel.options.length === 48, sel.options.length);
  const h1t = d.querySelector('h1').textContent;
  ok('hero states the languages clearly', /عربي/.test(h1t) && /لغة أخرى/.test(h1t) && !/النحو/.test(h1t), h1t);
  ok('hero dropped the grammar noise', !/النحو|الإعراب/.test(d.getElementById('p-start').textContent.split('بداية سريعة')[0]), 'hero clean');
  ok('grammar panel is hidden until asked', (function(){ var b=[...d.querySelectorAll('div')].find(x=>/الإعراب والنحو/.test(x.textContent||'')); return !b || b.offsetParent === null || getComputedStyle(b).display === 'none'; })(), 'grammar hidden');
  ok('entry count comes from the packs', d.getElementById('q-entries').textContent.replace(/,/g,'') === '122' + '995' || /\d{3},\d{3}/.test(d.getElementById('q-entries').textContent), d.getElementById('q-entries').textContent);
  ok('stats show languages and directions', d.getElementById('q-langs').textContent === '25' && d.getElementById('q-dirs').textContent === '48',
    d.getElementById('q-langs').textContent + '/' + d.getElementById('q-dirs').textContent);
  ok('stats show real pack size', /\d+\.\d MB/.test(d.getElementById('q-pack').textContent), d.getElementById('q-pack').textContent);

  /* ar→fr من الصفحة الرئيسية */
  sel.value = 'ar|fr';
  sel.dispatchEvent(new w.Event('change'));
  await wait(200);
  const ex = d.getElementById('q-examples');
  ok('examples appear for the chosen direction', ex.children.length >= 2, ex.children.length);
  d.getElementById('q-in').value = 'أنا أريد كتاب جديد.';
  d.getElementById('q-go').dispatchEvent(new w.Event('click'));
  await wait(1800);
  const out = d.getElementById('q-out').textContent;
  ok('ar→fr translates on the home page', /livre|nouveau|je veux/i.test(out), out);
  ok('home page reports coverage and engine', /تغطية \d+%/.test(d.getElementById('q-meta').textContent), d.getElementById('q-meta').textContent);

  /* النسخ */
  d.getElementById('q-copy').dispatchEvent(new w.Event('click'));
  await wait(400);
  ok('copy button confirms', /اتنسخت/.test(d.getElementById('q-copy').textContent), d.getElementById('q-copy').textContent);

  /* zh→ar */
  sel.value = 'zh|ar';
  sel.dispatchEvent(new w.Event('change'));
  await wait(200);
  d.getElementById('q-in').value = '你好，我要一本书';
  d.getElementById('q-go').dispatchEvent(new w.Event('click'));
  await wait(1800);
  ok('zh→ar works', /[\u0621-\u064A]/.test(d.getElementById('q-out').textContent), d.getElementById('q-out').textContent);

  /* صفحة النماذج: كل الحزم معروضة */
  const mdom = await JSDOM.fromURL(base + 'models.html', {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.fetch = (u, o) => fetch(new URL(u, base).href, o);
      win.caches = undefined;
      win.navigator.clipboard = { writeText: () => Promise.resolve() };
    }
  });
  const mw = mdom.window, md = mw.document;
  await wait(2000);
  ok('models table lists every pack', md.querySelectorAll('#dirs tbody tr').length === 48, md.querySelectorAll('#dirs tbody tr').length);
  ok('models page has a card per pack', md.querySelectorAll('.pack').length === 48, md.querySelectorAll('.pack').length);
  ok('models selector offers every direction', md.getElementById('dirSel').options.length === 48, md.getElementById('dirSel').options.length);
  md.getElementById('dirSel').value = 'ar|de';
  md.getElementById('dirSel').dispatchEvent(new mw.Event('change'));
  await wait(200);
  md.getElementById('inp').value = 'شكرا يا صديقي';
  md.getElementById('go').dispatchEvent(new mw.Event('click'));
  await wait(1800);
  ok('ar→de translates on the models page', /danke|Freund/i.test(md.getElementById('out').textContent), md.getElementById('out').textContent);
  md.getElementById('copy').dispatchEvent(new mw.Event('click'));
  await wait(400);
  ok('models copy button confirms', /اتنسخت/.test(md.getElementById('copy').textContent), md.getElementById('copy').textContent);

  ok('no page errors', errors.length === 0, errors.join(' | '));
  console.log(`LANG-PACKS ${pass}/${pass + fail} (${Math.round(pass / (pass + fail) * 100)}%)`);
  server.close();
  process.exit(fail ? 1 : 0);
})();
