/* اختبار توصيل النموذج العصبي بمسار المواقع والمستندات (بمحرك وهمي، بدون شبكة) */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const dir = path.join(__dirname, '..');

const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://example.com', runScripts: 'outside-only' });
const w = dom.window;
['Blob', 'Response', 'DecompressionStream', 'CompressionStream', 'TextDecoder', 'TextEncoder'].forEach((k) => { if (global[k]) w[k] = global[k]; });
w.fetch = (u) => Promise.resolve({
  headers: { get: () => null },
  text: () => Promise.resolve(fs.readFileSync(path.join(dir, u), 'utf8')),
  json: () => Promise.resolve(JSON.parse(fs.readFileSync(path.join(dir, u), 'utf8')))
});
for (const f of ['neuron.js', 'core-translate.js', 'web-translate.js', 'docs.js']) w.eval(fs.readFileSync(path.join(dir, f), 'utf8'));

const CT = w.CoreTranslate, CW = w.CoreWeb, CD = w.CoreDocs;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' | ' + x : '')); } };
const realAsync = CT.translateAsync;
let calls = 0;
CT.translateAsync = async (text, opts) => { calls++; return { text: 'NM[' + text + ']', source: 'nmt' }; };

(async () => {
  await CT.loadDict('ar>en', 'ar-en-dict.txt');
  await CT.loadDict('en>ar', 'en-ar-dict.txt');
  await CT.loadExtra('en>ar', 'en-core.txt');

  /* 1. المواقع: المسار المتزامن لا يستخدم النموذج */
  const html = '<h1>Hello</h1><p>The students studied in the <a href="/u">universities</a>.</p><pre>npm install x</pre>';
  CW.resetStats();
  const syncOut = CW.translateHtml(html, { to: 'ar' });
  ok('1a المسار المتزامن لا ينادي النموذج', !/NM\[/.test(syncOut.html) && calls === 0, syncOut.html.slice(0, 80));

  /* 2. المواقع: المسار العصبي ينادي النموذج ويحافظ على الوسوم */
  CW.resetStats();
  CW.clearCache();
  calls = 0;
  const asyncOut = await CW.translateHtmlAsync(html, { to: 'ar' });
  ok('2a المسار العصبي نادى النموذج', calls > 0, 'calls=' + calls);
  ok('2b الناتج من النموذج', /NM\[/.test(asyncOut.html), asyncOut.html.slice(0, 120));
  ok('2c الرابط محفوظ', /href="\/u"/.test(asyncOut.html), asyncOut.html);
  ok('2d الكود لم يُلمس', /<pre>npm install x<\/pre>/.test(asyncOut.html), asyncOut.html);
  ok('2e إحصاء عصبي', (CW.getStats().neural || 0) > 0, JSON.stringify(CW.getStats()));
  ok('2f مصدر الترجمة مسجّل', CW.getStats().lastSource === 'nmt', JSON.stringify(CW.getStats().lastSource));

  /* 3. الاسترجاع يعمل بعد المسار العصبي */
  const doc = new JSDOM('<p>The students studied.</p>', { url: 'https://ex.com' });
  w.document.body.innerHTML = doc.window.document.body.innerHTML;
  await CW.translateDomAsync(w.document.body, { to: 'ar' });
  const after = w.document.body.textContent;
  CW.restoreDom(w.document.body);
  ok('3a الاسترجاع بعد العصبي', /The students studied\./.test(w.document.body.textContent) && /NM\[/.test(after), w.document.body.textContent);

  /* 4. ذاكرة الترجمة تمنع إعادة النداء */
  CW.clearCache(); CW.resetStats();
  const before = calls;
  await CW.translateHtmlAsync('<p>Unique sentence one.</p>', { to: 'ar' });
  const mid = calls;
  await CW.translateHtmlAsync('<p>Unique sentence one.</p>', { to: 'ar' });
  ok('4a الذاكرة تمنع النداء المتكرر', calls === mid && mid > before, 'before=' + before + ' mid=' + mid + ' after=' + calls);

  /* 5. رجوع آمن لو النموذج مش متاح */
  CT.translateAsync = undefined;
  CW.clearCache(); CW.resetStats();
  let threw = false, fb = null;
  try { fb = await CW.translateHtmlAsync('<p>The students studied in the universities.</p>', { to: 'ar' }); } catch (e) { threw = true; }
  ok('5a لا كسر بدون نموذج', !threw && /[\u0600-\u06FF]/.test(fb.html), threw ? 'threw' : fb.html);
  CT.translateAsync = realAsync;
  CT.translateAsync = async (text, opts) => { calls++; return { text: 'NM[' + text + ']', source: 'nmt' }; };

  /* 6. المستندات: TXT بالمسار العصبي وترتيب الفقرات */
  const txt = 'First paragraph about the students.\n\nSecond paragraph about the universities.';
  const file = { name: 'doc.txt', text: async () => txt, arrayBuffer: async () => Buffer.from(txt).buffer, size: txt.length };
  const r6 = await CD.translateFileAsync(file, { to: 'ar' });
  const body6 = await r6.blob.text();
  ok('6a الاسم صحيح', r6.name === 'doc-ar.txt', r6.name);
  ok('6b الفقرتان موجودتان بالترتيب', body6.indexOf('First') < body6.indexOf('Second') && /NM\[/.test(body6), body6);
  ok('6c المصدر nmt', r6.source === 'nmt', r6.source);

  /* 7. المستندات: HTML */
  const htmlFile = { name: 'p.html', text: async () => '<h1>Title</h1><p>Body <b>text</b>.</p>', arrayBuffer: async () => Buffer.from('<h1>Title</h1>').buffer, size: 20 };
  const r7 = await CD.translateFileAsync(htmlFile, { to: 'ar' });
  const body7 = await r7.blob.text();
  ok('7a HTML عصبي مع وسوم', /<b>/.test(body7) && /NM\[/.test(body7), body7.slice(0, 160));

  /* 8. المستندات: DOCX حقيقي عبر المسار العصبي */
  const realDocx = fs.readFileSync(path.join(__dirname, '..', '..', '..', '..', 'test-doc.docx'));
  const docxFile = { name: 'd.docx', arrayBuffer: async () => realDocx.buffer.slice(realDocx.byteOffset, realDocx.byteOffset + realDocx.length), text: async () => '', size: realDocx.length };
  const r8 = await CD.translateFileAsync(docxFile, { to: 'ar' });
  const zipBytes = Buffer.from(await r8.blob.arrayBuffer());
  ok('8a DOCX ناتج صالح', zipBytes.slice(0, 2).toString() === 'PK', zipBytes.slice(0, 4).toString('hex'));
  ok('8b الاسم docx', r8.name === 'd-ar.docx', r8.name);
  const xmlOut = await (async () => {
    const z = await CD.unzip(zipBytes.buffer.slice(zipBytes.byteOffset, zipBytes.byteOffset + zipBytes.length));
    const b = await z.read('word/document.xml');
    return b ? new TextDecoder().decode(b) : '';
  })();
  ok('8c المحتوى من النموذج', /NM\[/.test(xmlOut), xmlOut.slice(0, 200));

  console.log('\nNEURAL-PATH ' + pass + '/' + (pass + fail) + ' (' + Math.round(pass * 100 / (pass + fail)) + '%)');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL crash | ' + (e && e.stack || e)); process.exit(1); });
