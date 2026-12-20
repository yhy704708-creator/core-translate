/* قياس التغطية والجودة عبر الحزم كما يستخدمها المستخدم فعليًا */
const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const corpus = require('./corpus.json');

const dom = new JSDOM('<!doctype html>', { url: 'https://x/', runScripts: 'outside-only' });
const w = dom.window;
w.fetch = (u) => {
  const rel = String(u).replace('https://x/', '');
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) return Promise.resolve({ ok: false, text: () => Promise.resolve(''), json: () => Promise.resolve({}) });
  const b = fs.readFileSync(p, 'utf8');
  return Promise.resolve({ ok: true, text: () => Promise.resolve(b), json: () => Promise.resolve(JSON.parse(b)) });
};
w.eval(fs.readFileSync(path.join(root, 'core-translate.js'), 'utf8'));
w.eval(fs.readFileSync(path.join(root, 'pack-loader.js'), 'utf8'));

function chrf(hyp, ref) {
  const grams = (s, n) => { const out = new Map(); const t = ' ' + s.toLowerCase().replace(/\s+/g, ' ') + ' '; for (let i = 0; i + n <= t.length; i++) { const g = t.slice(i, i + n); out.set(g, (out.get(g) || 0) + 1); } return out; };
  let tot = 0;
  for (const n of [1, 2, 3]) {
    const h = grams(hyp, n), r = grams(ref, n);
    let hit = 0, hn = 0, rn = 0;
    h.forEach((c, g) => { hn += c; hit += Math.min(c, r.get(g) || 0); });
    r.forEach(c => { rn += c; });
    const p = hn ? hit / hn : 0, rc = rn ? hit / rn : 0;
    tot += (p + rc) ? 2 * p * rc / (p + rc) : 0;
  }
  return tot / 3 * 100;
}

(async () => {
  const out = {};
  for (const [from, to, key] of [['en', 'ar', 'en'], ['ar', 'en', 'ar']]) {
    const rec = w.CorePacks.open(from, to, {});
    await rec.done;
    let cov = 0, ch = 0, words = 0;
    for (const item of corpus[key]) {
      const res = w.CoreTranslate.translate(item.text, { to: to });
      cov += (res.stats && res.stats.coverage) || 0;
      ch += chrf(res.text, item.ref || '');
      words += item.text.split(/\s+/).length;
    }
    const n = corpus[key].length;
    out[from + '>' + to] = { coverage: Math.round(cov / n), chrf: (ch / n).toFixed(1), paragraphs: n, words };
  }
  console.log(JSON.stringify(out, null, 1));
})();
