/* تغطية كل لغة على جمل محجوزة (خارج ذاكرة الجمل) */
const { JSDOM } = require('jsdom');
const fs = require('fs'), path = require('path');
const root = __dirname + '/..';
const corpus = require('./lang-corpus.json');
const dom = new JSDOM('<!doctype html>', { url: 'https://x/', runScripts: 'outside-only' });
const w = dom.window;
w.fetch = (u) => {
  const p = path.join(root, String(u).replace('https://x/', ''));
  if (!fs.existsSync(p)) return Promise.resolve({ ok: false, text: () => Promise.resolve(''), json: () => Promise.resolve({}) });
  const b = fs.readFileSync(p, 'utf8');
  return Promise.resolve({ ok: true, text: () => Promise.resolve(b), json: () => Promise.resolve(JSON.parse(b)) });
};
w.eval(fs.readFileSync(root + '/core-translate.js', 'utf8'));
w.eval(fs.readFileSync(root + '/pack-loader.js', 'utf8'));
(async () => {
  const rows = [];
  for (const code of Object.keys(corpus)) {
    const a = await w.CorePacks.translateIn(corpus[code].ar.join('\n'), 'ar', code);
    const b = await w.CorePacks.translateIn(corpus[code].xx.join('\n'), code, 'ar');
    rows.push({ code, ar2x: a.coverage, x2ar: b.coverage, files: (await w.CorePacks.open('ar', code, {})).manifest.totals.files });
    console.log(code, 'ar→' + code, a.coverage + '%', '| ' + code + '→ar', b.coverage + '%');
  }
  const min = Math.min(...rows.map(r => Math.min(r.ar2x, r.x2ar)));
  console.log('MIN', min + '%');
  if (process.argv[2] === '--json') console.log(JSON.stringify(rows));
})();
