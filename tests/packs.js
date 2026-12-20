/* اختبار حزم النماذج: التحميل التدريجي، البدء قبل اكتمال الحزمة، الكاش، الإصدار، الاتجاه */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const root = path.join(__dirname, '..');

let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x !== undefined ? ' | ' + x : '')); } };

const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://translate-euv.pages.dev/models.html', runScripts: 'outside-only' });
const w = dom.window;
const fetched = [];
const cacheStore = new Map();
w.caches = {
  open: async () => ({
    match: async (u) => cacheStore.has(u) ? { text: async () => cacheStore.get(u) } : undefined,
    put: async (u, res) => { cacheStore.set(u, await res.text()); },
    keys: async () => Array.from(cacheStore.keys()).map(u => ({ url: u })),
    delete: async (k) => { cacheStore.delete(k.url || k); return true; }
  })
};
w.fetch = async (u) => {
  fetched.push(u);
  const rel = u.replace('https://translate-euv.pages.dev/', '');
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) return { ok: false, status: 404, text: async () => '', json: async () => ({}) };
  const body = fs.readFileSync(p, 'utf8');
  return { ok: true, status: 200, text: async () => body, json: async () => JSON.parse(body) };
};
w.eval(fs.readFileSync(path.join(root, 'core-translate.js'), 'utf8'));
w.eval(fs.readFileSync(path.join(root, 'pack-loader.js'), 'utf8'));
const P = w.CorePacks, T = w.CoreTranslate;

(async () => {
  const idx = await P.index();
  const diskIndex = JSON.parse(fs.readFileSync(path.join(root, 'packs/index.json'), 'utf8'));
  ok('index lists every pack on disk', idx.packs.length === diskIndex.packs.length && idx.packs.some(p => p.id === 'ar-en') && idx.packs.some(p => p.id === 'en-ar'),
    JSON.stringify(idx.packs.map(p => p.id)));

  /* --- 1) البدء بالنواة فقط --- */
  const firstFetches = [];
  const rec = P.open('ar', 'en', { onFirst: (p) => firstFetches.push(p) });
  await rec.ready;
  const st = P.status('ar-en');
  ok('core shard loaded first', st.files >= 1 && st.files < st.totalFiles && st.bytes >= 400 * 1024, JSON.stringify({ files: st.files, total: st.totalFiles, kb: Math.round(st.bytes / 1024) }));
  ok('first callback fired before the pack completed', firstFetches.length === 1 && firstFetches[0].status === 'ready');
  ok('translation already works from the core shard', (() => {
    const out = T.translate('هذا كتاب', { to: 'en' });
    return out && out.text && /book|this/i.test(out.text);
  })(), JSON.stringify(T.translate('هذا كتاب', { to: 'en' })));

  /* --- 2) الإكمال في الخلفية --- */
  const done = await rec.done;
  ok('pack completes', done.status === 'complete' && done.files === done.totalFiles, JSON.stringify(done));
  ok('progress reaches 100% after completion', done.percent === 100 && done.bytes === done.totalBytes, JSON.stringify({ percent: done.percent, bytes: done.bytes, total: done.totalBytes }));
  ok('all entries ingested', done.entries > 70000, done.entries);
  ok('manifest totals match the files on disk', (() => {
    const m = rec.manifest;
    let sum = 0, count = 0;
    m.files.forEach(f => { const p = path.join(root, 'packs/ar-en', f.name); sum += fs.statSync(p).size; count++; });
    return sum === m.totals.bytes && count === m.totals.files;
  })(), JSON.stringify(rec.manifest.totals));

  /* --- 3) الكاش يمنع إعادة التنزيل --- */
  const before = fetched.filter(u => u.indexOf('/packs/') >= 0 && u.indexOf('manifest') < 0 && u.indexOf('index.json') < 0).length;
  w.eval(fs.readFileSync(path.join(root, 'pack-loader.js'), 'utf8')); // إعادة تحميل المكتبة من جديد
  const P2 = w.CorePacks;
  const rec2 = P2.open('ar', 'en', {});
  await rec2.ready; await rec2.done;
  const after = fetched.filter(u => u.indexOf('/packs/') >= 0 && u.indexOf('manifest') < 0 && u.indexOf('index.json') < 0).length;
  ok('second visit downloads no pack file again', after === before, JSON.stringify({ before, after }));
  ok('cached files counted', P2.stats().fromCache > 0, JSON.stringify(P2.stats()));

  /* --- 4) الاتجاه الثاني مستقل تمامًا --- */
  const enRec = P2.open('en', 'ar', {});
  await enRec.ready;
  const enSt = P2.status('en-ar');
  ok('en→ar is a separate pack', enSt.files > 0 && enSt.totalBytes !== P2.status('ar-en').totalBytes && enSt.totalEntries !== P2.status('ar-en').totalEntries,
    JSON.stringify({ arBytes: P2.status('ar-en').totalBytes, enBytes: enSt.totalBytes, arEntries: P2.status('ar-en').totalEntries, enEntries: enSt.totalEntries }));
  await enRec.done;
  const out2 = T.translate('This book is new', { to: 'ar' });
  ok('en→ar translates with its own pack', out2 && out2.text && /[\u0621-\u064A]/.test(out2.text) && !/[a-z]{3,}/i.test(out2.text), JSON.stringify(out2 && out2.text));
  ok('en→ar completes', P2.status('en-ar').status === 'complete');

  /* --- 5) الإصدار: تغيير الإصدار يبطل الكاش --- */
  const m = rec2.manifest;
  const url = 'https://translate-euv.pages.dev/packs/ar-en/' + m.files[0].name;
  ok('cache key carries the version', Array.from(cacheStore.keys()).some(k => k.indexOf('packs/ar-en/') >= 0 && k.indexOf('v=' + m.version) > 0),
    Array.from(cacheStore.keys()).filter(k => k.indexOf('packs/ar-en/') >= 0).slice(0, 2).join(' | '));

  /* --- 6) حزمة غير موجودة --- */
  let threw = false;
  try { await P2.open('ar', 'it', {}).ready; } catch (e) { threw = true; }
  let missing = false;
  try { const r0 = P2.open('ar', 'xx'); if (r0 && r0.done) await r0.done; } catch (e) { missing = true; }
  if (!missing) missing = P2.status('ar-xx').status === 'error';
  ok('missing pack fails cleanly', missing, 'ar-xx غير موجود');

  /* --- 7) الترجمة عبر الحزمة بنداء واحد --- */
  const r = await P2.translate('الطلاب يدرسون في الجامعات', { to: 'en' });
  ok('CorePacks.translate runs the pipeline', !!r && !!r.text, JSON.stringify(r && r.text));

  console.log(`PACKS ${pass}/${pass + fail} (${Math.round(pass / (pass + fail) * 100)}%)`);
  process.exit(fail ? 1 : 0);
})();
