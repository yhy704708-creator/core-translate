/* يبني حزم النماذج: كل اتجاه حزمة مستقلة، مقسّمة لملفات ~500KB
   node build-packs.js */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const ROOT = __dirname;
const OUT = path.join(ROOT, 'packs');
const SHARD = 500 * 1024;          // حجم الملف المستهدف
const FIRST = 120 * 1024;          // أول ملف أصغر عشان الترجمة تبدأ بسرعة

const PACKS = [
  {
    id: 'ar-en', from: 'ar', to: 'en', title: 'عربي ← إنجليزي',
    version: '1.0.0',
    sources: [
      { file: 'ar-core.txt', kind: 'dict', priority: 0, label: 'نواة الكلمات الوظيفية' },
      { file: 'core-bilingual.tsv', kind: 'dict', priority: 0, label: 'ثنائي عالي الثقة' },
      { file: 'ar-colloquial.txt', kind: 'dict', priority: 1, label: 'عامية مصرية/خليجية/شامية' },
      { file: 'ar-tech.txt', kind: 'dict', priority: 1, label: 'تقني' },
      { file: 'ar-domain.txt', kind: 'dict', priority: 1, label: 'مجالات' },
      { file: 'ar-idioms.txt', kind: 'dict', priority: 1, label: 'تعبيرات اصطلاحية' },
      { file: 'ar-glossary.txt', kind: 'dict', priority: 1, label: 'مصطلحات' },
      { file: 'ar-fix.txt', kind: 'dict', priority: 1, label: 'تصحيحات' },
      { file: 'ar-knowledge.txt', kind: 'dict', priority: 2, label: 'معرفة عامة' },
      { file: 'ar-en-phrases.txt', kind: 'phrase', priority: 2, label: 'عبارات' },
      { file: 'ar-en-dict.txt', kind: 'dict', priority: 3, label: 'القاموس الكبير' },
      { file: 'ar-en-sentences.txt', kind: 'sentence', priority: 4, label: 'ذاكرة الجمل' }
    ]
  },
  {
    id: 'en-ar', from: 'en', to: 'ar', title: 'إنجليزي ← عربي',
    version: '1.0.0',
    sources: [
      { file: 'en-core.txt', kind: 'dict', priority: 0, label: 'نواة الكلمات الوظيفية' },
      { file: 'core-bilingual.tsv', kind: 'dict', priority: 0, label: 'ثنائي عالي الثقة' },
      { file: 'en-ar-curated.txt', kind: 'dict', priority: 1, label: 'مُنتقى يدويًا' },
      { file: 'en-ar-dict.txt', kind: 'dict', priority: 1, label: 'قاموس أساسي' },
      { file: 'en-ar-tech.txt', kind: 'dict', priority: 1, label: 'تقني' },
      { file: 'en-ar-extra.tsv', kind: 'dict', priority: 1, label: 'إضافات منسقة' },
      { file: 'en-ar-big.txt', kind: 'dict', priority: 2, label: 'موسّع' },
      { file: 'en-ar-trained.txt', kind: 'dict', priority: 2, label: 'مدرّب' },
      { file: 'en-ar-phrases.txt', kind: 'phrase', priority: 2, label: 'عبارات' },
      { file: 'en-ar-modern.txt', kind: 'dict', priority: 2, label: 'حديث/تقني/أعلام' },
      { derived: 'invertSentences', kind: 'sentence', priority: 3, label: 'ذاكرة جمل معكوسة من العربي' },
      { file: 'en-ar-fb.txt', kind: 'dict', priority: 3, label: 'احتياطي معكوس' },
      { derived: 'invert', kind: 'dict', priority: 4, label: 'مشتق من الطبقات العربية الموثوقة (توسيع)' },
      { derived: 'invertWide', kind: 'dict', priority: 5, label: 'مشتق موسّع من القاموس العربي الكبير' }
    ]
  }
];

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex').slice(0, 16);

function readPairs(file) {
  const p = path.join(ROOT, file);
  if (!fs.existsSync(p)) return [];
  const lines = fs.readFileSync(p, 'utf8').split('\n');
  const out = [];
  for (const line of lines) {
    if (!line || line.startsWith('#')) continue;
    const cut = line.indexOf('|');
    if (cut < 0) continue;
    const k = line.slice(0, cut).trim(), v = line.slice(cut + 1).trim();
    if (!k || !v) continue;
    out.push(k + '|' + v);
  }
  return out;
}

/* قلب الطبقات العربية الموثوقة إلى إنجليزي→عربي: أول معنى سليم فقط */
const DERIVE_SOURCES = ['ar-core.txt', 'core-bilingual.tsv', 'ar-colloquial.txt', 'ar-tech.txt',
  'ar-domain.txt', 'ar-idioms.txt', 'ar-glossary.txt', 'ar-knowledge.txt', 'ar-en-phrases.txt'];
const SHORT_OK = new Set(['a', 'i', 'an', 'the', 'of', 'to', 'in', 'is', 'it', 'on', 'at', 'by', 'do', 'go',
  'no', 'so', 'up', 'us', 'we', 'he', 'she', 'my', 'me', 'be', 'or', 'as', 'if', 'am', 'are', 'not', 'can',
  'you', 'was', 'has', 'had', 'his', 'her', 'our', 'who', 'why', 'how', 'all', 'any', 'new', 'old', 'day']);
const AR_OK = /[\u0621-\u064A]/;
/* قلب موسّع: يقبل كل معاني القاموس الكبير، عربي ≥ 3 حروف، وإنجليزي حتى 4 كلمات */
function widePairs() {
  const out = [], seen = new Set();
  const files = ['ar-en-dict.txt', 'ar-knowledge.txt', 'ar-domain.txt', 'ar-tech.txt', 'ar-glossary.txt'];
  for (const file of files) {
    for (const line of readPairs(file)) {
      const cut = line.indexOf('|');
      const ar = line.slice(0, cut).trim();
      if (!ar || !AR_OK.test(ar) || ar.length < 3) continue;
      for (const gl of line.slice(cut + 1).split(';')) {
        const g = gl.trim().toLowerCase().replace(/\s+/g, ' ');
        if (!g || g.length < 2 || g.length > 40) continue;
        if (!/^[a-z][a-z' \-]*$/.test(g)) continue;
        if (g.split(' ').length > 4) continue;
        if (seen.has(g)) continue;
        seen.add(g);
        out.push(g + '|' + ar);
      }
    }
  }
  return out;
}

/* قلب ذاكرة الجمل: كل جملة عربي/إنجليزي تصبح مدخلًا إنجليزي→عربي */
function sentencePairs() {
  const out = [], seen = new Set();
  const files = ['ar-en-sentences.txt', 'ar-en-examples.txt'];
  for (const file of files) {
    if (!fs.existsSync(path.join(ROOT, file))) continue;
    for (const line of fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n')) {
      const cut = line.indexOf('|');
      if (cut < 0) continue;
      const ar = line.slice(0, cut).trim(), en = line.slice(cut + 1).trim();
      if (!ar || !en) continue;
      if (ar.split(' ').length < 2 || en.split(' ').length < 2) continue;
      if (ar.length < 6 || en.length < 6) continue;
      if (!AR_OK.test(ar)) continue;
      if (!/^[A-Za-z]/.test(en)) continue;
      if (seen.has(en)) continue;
      seen.add(en);
      out.push(en + '|' + ar);
    }
  }
  return out;
}

function derivedPairs() {
  const out = [], seen = new Set();
  for (const file of DERIVE_SOURCES) {
    for (const line of readPairs(file)) {
      const cut = line.indexOf('|');
      const ar = line.slice(0, cut).trim();
      if (!ar || !AR_OK.test(ar) || ar.length < 2) continue;
      for (const gl of line.slice(cut + 1).split(';')) {
        const g = gl.trim().toLowerCase().replace(/\s+/g, ' ');
        if (!g) continue;
        if (!/^[a-z][a-z' \-]*$/.test(g)) continue;              // إنجليزي حقيقي فقط
        if (g.length < 3 && !SHORT_OK.has(g)) continue;
        if (g.length > 30) continue;
        if (seen.has(g)) break;                                    // أول عربي يفوز
        seen.add(g);
        out.push(g + '|' + ar);
        break;
      }
    }
  }
  return out;
}

function shardize(lines, kind, priority, limit) {
  const shards = [];
  let cur = [], curBytes = 0;
  for (const l of lines) {
    const b = Buffer.byteLength(l, 'utf8') + 1;
    if (cur.length && curBytes + b > limit) { shards.push(cur); cur = []; curBytes = 0; }
    cur.push(l); curBytes += b;
  }
  if (cur.length) shards.push(cur);
  return shards;
}

let totalFiles = 0;
for (const pack of PACKS) {
  const dir = path.join(OUT, pack.id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const manifest = {
    id: pack.id, from: pack.from, to: pack.to, title: pack.title,
    version: pack.version, runner: 'core-translate', runner_min: '4.3.0',
    shard_target_bytes: SHARD,
    files: [], totals: { bytes: 0, brotli: 0, entries: 0, files: 0 }
  };
  const seen = new Set();
  for (const src of pack.sources) {
    let pairs = src.derived === 'invertWide' ? widePairs()
      : src.derived === 'invertSentences' ? sentencePairs()
      : src.derived ? derivedPairs() : readPairs(src.file);
    /* إزالة التكرار: الطبقة الأعلى أولوية هي التي تفوز */
    const kept = [];
    for (const line of pairs) {
      const cut = line.indexOf('|');
      const k = line.slice(0, cut);
      if (seen.has(k)) continue;
      seen.add(k);
      kept.push(line);
    }
    pairs = kept;
    if (!pairs.length) continue;
    const limit = src.priority === 0 ? FIRST : SHARD;
    const parts = shardize(pairs, src.kind, src.priority, limit);
    parts.forEach((part, i) => {
      const slug = (src.file || 'derived').replace(/\.[a-z]+$/i, '').replace(/[^a-z0-9]+/gi, '-');
      const name = String(src.priority) + '-' + src.kind + '-' + slug + '-' + String(i).padStart(2, '0') + '.txt';
      const body = Buffer.from(part.join('\n') + '\n', 'utf8');
      fs.writeFileSync(path.join(dir, name), body);
      const br = zlib.brotliCompressSync(body);
      manifest.files.push({
        name, kind: src.kind, priority: src.priority, label: src.label + (parts.length > 1 ? ' — جزء ' + (i + 1) : ''),
        source: src.file, bytes: body.length, brotli: br.length, entries: part.length, sha256: sha(body)
      });
      manifest.totals.bytes += body.length;
      manifest.totals.brotli += br.length;
      manifest.totals.entries += part.length;
      manifest.totals.files++;
      totalFiles++;
    });
  }
  manifest.files.sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(pack.id, 'files=' + manifest.totals.files, 'entries=' + manifest.totals.entries,
    'raw=' + (manifest.totals.bytes / 1048576).toFixed(2) + 'MB',
    'brotli=' + (manifest.totals.brotli / 1048576).toFixed(2) + 'MB',
    'first=' + (manifest.files[0].bytes / 1024).toFixed(0) + 'KB');
}
const idx = { generated: new Date().toISOString(), packs: PACKS.map(p => ({ id: p.id, from: p.from, to: p.to, title: p.title, version: p.version })) };
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(idx, null, 2));
console.log('total files', totalFiles);
