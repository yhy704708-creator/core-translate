/* يبني حزم اللغات الإضافية: عربي↔فرنسي/إسباني/ألماني/تركي/صيني
   كل اتجاه حزمة مستقلة بنفس هيكل ar-en و en-ar */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const ROOT = __dirname, OUT = path.join(ROOT, 'packs'), LANGS = path.join(ROOT, 'langs');
const META = {
  fr: { name: 'الفرنسية', title: 'عربي ← فرنسي', back: 'فرنسي ← عربي' },
  es: { name: 'الإسبانية', title: 'عربي ← إسباني', back: 'إسباني ← عربي' },
  de: { name: 'الألمانية', title: 'عربي ← ألماني', back: 'ألماني ← عربي' },
  tr: { name: 'التركية', title: 'عربي ← تركي', back: 'تركي ← عربي' },
  zh: { name: 'الصينية', title: 'عربي ← صيني', back: 'صيني ← عربي' }
};
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex').slice(0, 16);

function readPairs(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').map(l => l.trim()).filter(l => l && l.indexOf('|') > 0);
}

const idxPath = path.join(OUT, 'index.json');
const idx = fs.existsSync(idxPath) ? JSON.parse(fs.readFileSync(idxPath, 'utf8')) : { packs: [] };
idx.packs = idx.packs.filter(p => ['ar-en', 'en-ar'].indexOf(p.id) >= 0);

let made = 0;
for (const code of Object.keys(META)) {
  const pairs = readPairs(path.join(LANGS, code + '.txt'));
  if (!pairs.length) continue;
  for (const dir of ['fwd', 'rev']) {
    const id = dir === 'fwd' ? 'ar-' + code : code + '-ar';
    const from = dir === 'fwd' ? 'ar' : code;
    const to = dir === 'fwd' ? code : 'ar';
    let lines;
    if (dir === 'fwd') lines = pairs.slice();
    else {
      lines = []; const seen = new Set();
      for (const l of pairs) {
        const cut = l.indexOf('|');
        const ar = l.slice(0, cut).trim(), tgt = l.slice(cut + 1).trim();
        const key = tgt.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        lines.push(tgt + '|' + ar);
      }
    }
    const dirPath = path.join(OUT, id);
    fs.rmSync(dirPath, { recursive: true, force: true });
    fs.mkdirSync(dirPath, { recursive: true });
    const body = Buffer.from(lines.join('\n') + '\n', 'utf8');
    const name = '0-dict-seed-00.txt';
    fs.writeFileSync(path.join(dirPath, name), body);
    const br = zlib.brotliCompressSync(body);
    const manifest = {
      id, from, to,
      title: dir === 'fwd' ? META[code].title : META[code].back,
      language: META[code].name,
      version: '1.0.0', runner: 'core-translate', runner_min: '4.3.0',
      stage: 'نواة أولية',
      shard_target_bytes: 500 * 1024,
      files: [{
        name, kind: 'dict', priority: 0, label: 'نواة المفردات والعبارات',
        source: 'langs/' + code + '.txt', bytes: body.length, brotli: br.length,
        entries: lines.length, sha256: sha(body)
      }],
      totals: { bytes: body.length, brotli: br.length, entries: lines.length, files: 1 }
    };
    fs.writeFileSync(path.join(dirPath, 'manifest.json'), JSON.stringify(manifest, null, 2));
    idx.packs.push({ id, from, to, title: manifest.title, version: manifest.version, language: manifest.language, stage: manifest.stage });
    made++;
    console.log(id, lines.length, 'entries', body.length, 'bytes');
  }
}
idx.generated = new Date().toISOString();
fs.writeFileSync(idxPath, JSON.stringify(idx, null, 2));
console.log('packs in index:', idx.packs.length, 'built now:', made);
