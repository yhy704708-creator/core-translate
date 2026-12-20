/* يقيس تغطية كل حزمة عربي→لغة على مجموعة اختبار عربية محجوزة (ليست في الذاكرة) */
const { JSDOM } = require('jsdom');
const fs = require('fs'), path = require('path');
const root = __dirname;
const dom = new JSDOM('<!doctype html>', { url: 'https://x/', runScripts: 'outside-only' });
const w = dom.window;
w.fetch = (u) => {
  const p = path.join(root, String(u).replace('https://x/', ''));
  if (!fs.existsSync(p)) return Promise.resolve({ ok: false, text: () => Promise.resolve(''), json: () => Promise.resolve({}) });
  const b = fs.readFileSync(p, 'utf8');
  return Promise.resolve({ ok: true, text: () => Promise.resolve(b), json: () => Promise.resolve(JSON.parse(b)) });
};
w.eval(fs.readFileSync(path.join(root, 'core-translate.js'), 'utf8'));
w.eval(fs.readFileSync(path.join(root, 'pack-loader.js'), 'utf8'));

const testAr = (() => {
  const f = path.join(__dirname, 'tests', 'lang-corpus', 'ar-test.json');
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  return [];
})();

const OUTJ = path.join(__dirname, 'tests', 'coverage-report.json');
const loadJ = () => fs.existsSync(OUTJ) ? JSON.parse(fs.readFileSync(OUTJ, 'utf8')) : {};
const saveJ = (o) => { fs.mkdirSync(path.dirname(OUTJ), { recursive: true }); fs.writeFileSync(OUTJ, JSON.stringify(o, null, 2)); };
(async () => {
  const idx = JSON.parse(fs.readFileSync(path.join(root, 'packs', 'index.json'), 'utf8'));
  const fwd = idx.packs.filter(p => p.from === 'ar' && p.to !== 'en');
  const rows = [];
  for (const p of fwd) {
    await w.CorePacks.open('ar', p.to, {});
    const rec = w.CorePacks.status(p.id);
    let cov = 0, n = 0;
    for (const s of testAr.slice(0, 60)) {
      const r = await w.CorePacks.translateIn(s, 'ar', p.to);
      cov += r.covered; n += r.words;
    }
    rows.push({ id: p.id, cov: n ? Math.round(cov / n * 100) : 0, entries: rec.entries, mb: p.model_mb });
  }
  rows.sort((a, b) => b.cov - a.cov);
  console.log(rows.map(r => r.id + ' ' + r.cov + '% ' + r.mb + 'MB').join('\n'));
  const below = rows.filter(r => r.cov < 90);
  saveJ(Object.assign(loadJ(), Object.fromEntries(rows.map(r => [r.id, r.cov]))));
  console.log('--- under 90%:', below.length, '/', rows.length);
  console.log('min', Math.min(...rows.map(r => r.cov)), 'max', Math.max(...rows.map(r => r.cov)));
})();
