/* يبني حزم اللغات من بيانات OPUS المعالَجة: قاموس مُحاذى + ذاكرة جمل، ملفات ~500KB */
const fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const ROOT = __dirname, OUT = path.join(ROOT, 'packs'), SRC = path.join(ROOT, 'langs2');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const META = {
  fr: { name: 'الفرنسية', fwd: 'عربي ← فرنسي', rev: 'فرنسي ← عربي' },
  es: { name: 'الإسبانية', fwd: 'عربي ← إسباني', rev: 'إسباني ← عربي' },
  de: { name: 'الألمانية', fwd: 'عربي ← ألماني', rev: 'ألماني ← عربي' },
  tr: { name: 'التركية', fwd: 'عربي ← تركي', rev: 'تركي ← عربي' },
  zh: { name: 'الصينية', fwd: 'عربي ← صيني', rev: 'صيني ← عربي' }
};
const SHARD = 500 * 1024;
function lines(f) { if (!fs.existsSync(f)) return []; return fs.readFileSync(f, 'utf8').split('\n').map(l => l.trim()).filter(l => l && l.indexOf('|') > 0); }
function shardize(ls) {
  const out = []; let cur = [], size = 0;
  for (const l of ls) {
    const b = Buffer.byteLength(l, 'utf8') + 1;
    if (size + b > SHARD && cur.length) { out.push(cur); cur = []; size = 0; }
    cur.push(l); size += b;
  }
  if (cur.length) out.push(cur);
  return out;
}
const idxPath = path.join(OUT, 'index.json');
const idx = JSON.parse(fs.readFileSync(idxPath, 'utf8'));
idx.packs = idx.packs.filter(p => !META[p.id.split('-')[0]] && !META[p.id.split('-')[1]]);
let built = 0;
for (const code of Object.keys(META)) {
  const dictFwd = lines(path.join(SRC, 'ar-' + code + '.txt'));
  const dictRev = lines(path.join(SRC, code + '-ar.txt'));
  const sentFwd = lines(path.join(SRC, 'sent-ar-' + code + '.txt'));
  const sentRev = lines(path.join(SRC, 'sent-' + code + '-ar.txt'));
  const seed = lines(path.join(ROOT, 'langs', code + '.txt'));
  for (const dir of ['fwd', 'rev']) {
    const id = dir === 'fwd' ? 'ar-' + code : code + '-ar';
    const from = dir === 'fwd' ? 'ar' : code, to = dir === 'fwd' ? code : 'ar';
    const dict = dir === 'fwd' ? dictFwd.concat(seed.filter(s => !dictFwd.some(d => d.split('|')[0] === s.split('|')[0]))) : dictRev;
    const sents = dir === 'fwd' ? sentFwd : sentRev;
    const dirPath = path.join(OUT, id);
    fs.rmSync(dirPath, { recursive: true, force: true });
    fs.mkdirSync(dirPath, { recursive: true });
    const files = [];
    const add = (ls, kind, priority, label, srcName) => {
      const parts = shardize(ls);
      parts.forEach((part, i) => {
        const name = priority + '-' + kind + '-' + srcName + '-' + String(i).padStart(2, '0') + '.txt';
        const body = Buffer.from(part.join('\n') + '\n', 'utf8');
        fs.writeFileSync(path.join(dirPath, name), body);
        files.push({ name, kind, priority, label, source: srcName, bytes: body.length, brotli: zlib.brotliCompressSync(body).length, entries: part.length, sha256: sha(body) });
      });
    };
    if (dict.length) add(dict, 'dict', 0, 'قاموس مُحاذى من كوربوس موازٍ', 'opus-dict');
    if (sents.length) add(sents, 'sentence', 1, 'ذاكرة جمل موازية', 'opus-sent');
    const totals = files.reduce((a, f) => ({ bytes: a.bytes + f.bytes, brotli: a.brotli + f.brotli, entries: a.entries + f.entries, files: a.files + 1 }), { bytes: 0, brotli: 0, entries: 0, files: 0 });
    const manifest = {
      id, from, to, title: dir === 'fwd' ? META[code].fwd : META[code].rev, language: META[code].name,
      version: '2.0.0', runner: 'core-translate', runner_min: '4.4.0',
      stage: 'قاموس مُحاذى + ذاكرة جمل',
      source: 'OPUS: Tatoeba, QED, TED2020, Ubuntu, KDE4, WikiMatrix',
      license: 'CC-BY / مفتوح المصدر حسب كل كوربوس',
      shard_target_bytes: SHARD, files, totals
    };
    fs.writeFileSync(path.join(dirPath, 'manifest.json'), JSON.stringify(manifest, null, 2));
    idx.packs.push({ id, from, to, title: manifest.title, version: manifest.version, language: manifest.language, stage: manifest.stage });
    built++;
  }
}
fs.writeFileSync(idxPath, JSON.stringify(idx, null, 2));
console.log('built', built, 'packs:', idx.packs.map(p => p.id).join(', '));
