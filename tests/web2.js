/* اختبار حقيقي لترجمة المواقع على DOM (jsdom): الجمل الممتدة بين الوسوم، الروابط، الحماية، الاسترجاع، SPA */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const dir = path.join(__dirname, '..');

const PAGE = `<!doctype html><html lang="en"><body>
  <h1 id="h">Learn translation</h1>
  <p id="p1">The students study in the universities.</p>
  <p id="p2">Read the <a id="link" href="/guide" class="c">full guide</a> before you start.</p>
  <p id="p3">Contact us at <a href="mailto:x@y.com">x@y.com</a> or visit https://core.kz.ci today.</p>
  <p id="p4" data-no-translate>Keep this English text.</p>
  <pre id="pre">npm install core-translate</pre>
  <code id="code">const x = 1;</code>
  <p id="p5">Version 3.2.0 was released by OpenAI in 2026.</p>
  <div id="dyn"></div>
</body></html>`;

function boot() {
  const dom = new JSDOM(PAGE, { url: 'https://example.com/page', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.fetch = (u) => Promise.resolve({
    headers: { get: () => null },
    text: () => Promise.resolve(fs.readFileSync(path.join(dir, u), 'utf8')),
    json: () => Promise.resolve(JSON.parse(fs.readFileSync(path.join(dir, u), 'utf8')))
  });
  for (const f of ['neuron.js', 'core-translate.js', 'web-translate.js']) {
    w.eval(fs.readFileSync(path.join(dir, f), 'utf8'));
  }
  return w;
}

const AR = /[\u0600-\u06FF]/;
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' | ' + extra : '')); }
}

(async () => {
  const w = boot();
  const CT = w.CoreTranslate, CW = w.CoreWeb;
  await CT.loadDict('en>ar', 'en-ar-dict.txt');
  await CT.loadExtra('en>ar', 'en-ar-tech.txt');
  await CT.loadPhrases('en>ar', 'en-ar-phrases.txt');
  await CT.loadExtra('en>ar', 'en-core.txt');

  const d = w.document;
  const before = d.body.innerHTML;

  CW.translateDom(d.body, { to: 'ar' });

  ok('heading translated', AR.test(d.getElementById('h').textContent), d.getElementById('h').textContent);
  ok('paragraph translated', AR.test(d.getElementById('p1').textContent), d.getElementById('p1').textContent);

  const link = d.getElementById('link');
  ok('link href preserved', link.getAttribute('href') === '/guide' && link.getAttribute('class') === 'c');
  ok('link text translated and non-empty', AR.test(link.textContent.trim()) && link.textContent.trim().length > 0, link.textContent);
  ok('sentence across elements translated', AR.test(d.getElementById('p2').textContent) && !/Read the/.test(d.getElementById('p2').textContent), d.getElementById('p2').textContent);

  ok('email/url untouched', /x@y\.com/.test(d.getElementById('p3').innerHTML) && /https:\/\/core\.kz\.ci/.test(d.getElementById('p3').innerHTML), d.getElementById('p3').innerHTML);
  ok('data-no-translate untouched', d.getElementById('p4').textContent.trim() === 'Keep this English text.');
  ok('pre untouched', d.getElementById('pre').textContent === 'npm install core-translate');
  ok('code untouched', d.getElementById('code').textContent === 'const x = 1;');
  ok('version number kept', /3\.2\.0/.test(d.getElementById('p5').textContent), d.getElementById('p5').textContent);

  const once = d.body.innerHTML;
  CW.translateDom(d.body, { to: 'ar' });
  ok('second run is idempotent', d.body.innerHTML === once);

  CW.restoreDom(d.body);
  ok('restore returns original html', d.body.innerHTML === before, d.body.innerHTML.slice(0, 120));

  /* محتوى ديناميكي (SPA) */
  const dyn = d.getElementById('dyn');
  const handle = CW.observe(d.body, { to: 'ar' });
  dyn.innerHTML = '<p id="late">The government announced a new plan yesterday.</p>';
  await new Promise((r) => setTimeout(r, 400));
  const late = d.getElementById('late');
  ok('dynamic content translated', late && AR.test(late.textContent), late && late.textContent);
  handle.stop();

  /* HTML كامل عبر DOMParser، بدون regex */
  const src = '<div class="wrap"><img src="a.png" alt="logo"><p>Click <b>save</b> to continue.</p><ul><li>First item</li></ul></div>';
  const out = CW.translateHtml(src, { to: 'ar' });
  ok('html: structure kept', /<div class="wrap">/.test(out.html) && /<img src="a.png" alt="logo">/.test(out.html) && /<ul>/.test(out.html));
  ok('html: inline bold kept', /<b>/.test(out.html) && AR.test(out.html.replace(/<[^>]+>/g, ' ')));

  const st = CW.getStats();
  ok('stats counted runs', st.runs > 5, JSON.stringify(st));
  ok('translation memory filled', CW.tmSize() > 3, String(CW.tmSize()));

  const art = CW.translateHtml('<h1>Read the <a href="/guide">full guide</a> before you start.</h1>', { to: 'ar' });
  const artText = art.html.replace(/<[^>]+>/g, '');
  /* الحالة المعروفة: «ال» لا تبقى عقدة منفصلة؛ تنعت الصفة قد يفقد التعريف عند قطع الجملة بين وسمين */
  ok('article attached to the noun across tags', /الدليل/.test(artText) && !/ال دليل/.test(artText) && /href="\/guide"/.test(art.html), artText);
  ok('imperative in first word', /اقرأ/.test(artText), artText);

  console.log(`WEB2 ${pass}/${pass + fail} (${Math.round(pass / (pass + fail) * 100)}%)`);
  process.exit(fail ? 1 : 0);
})();
