/* تقييم جودة Core Translate: تغطية + تصنيف أخطاء + chrF مقابل ترجمة مرجعية */
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..');
global.fetch = (u) => Promise.resolve({ headers: { get: () => null }, text: () => Promise.resolve(fs.readFileSync(path.join(dir, u), 'utf8')), json: () => Promise.resolve(JSON.parse(fs.readFileSync(path.join(dir, u), 'utf8'))) });
require(path.join(dir, 'neuron.js'));
require(path.join(dir, 'morphology.js'));
require(path.join(dir, 'core-translate.js'));
const CT = globalThis.CoreTranslate;

const AR = /[\u0621-\u064A]/;
const norm = (s) => String(s).toLowerCase().replace(/[\u064B-\u0652\u0670\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[^\w\u0621-\u064A]+/g, ' ').replace(/\s+/g, ' ').trim();

/* chrF: دقة واستدعاء لمقاطع الحروف n=1..6 مع beta=2 */
function ngrams(s, n) {
  const t = norm(s).replace(/ /g, '');
  const out = new Map();
  for (let i = 0; i + n <= t.length; i++) { const g = t.slice(i, i + n); out.set(g, (out.get(g) || 0) + 1); }
  return out;
}
function chrf(hyp, ref) {
  let ps = 0, rs = 0, cnt = 0;
  for (let n = 1; n <= 6; n++) {
    const h = ngrams(hyp, n), r = ngrams(ref, n);
    let hit = 0;
    for (const [g, c] of h) if (r.has(g)) hit += Math.min(c, r.get(g));
    let htot = 0, rtot = 0;
    for (const c of h.values()) htot += c;
    for (const c of r.values()) rtot += c;
    const p = htot ? hit / htot : 0, rc = rtot ? hit / rtot : 0;
    ps += p; rs += rc; cnt++;
  }
  const P = ps / cnt, R = rs / cnt, b = 4;
  if (P + R === 0) return 0;
  return (1 + b) * P * R / (b * P + R);
}

const REF = [
  ['القاهرة هي عاصمة جمهورية مصر العربية وأكبر مدنها.', 'Cairo is the capital of the Arab Republic of Egypt and its largest city.'],
  ['تُشكِّلُ اليوم إسبانيا والبرتغال جزءاً من أوروبا.', 'Spain and Portugal form part of Europe today.'],
  ['يعمل في شركة كبيرة في وسط المدينة.', 'He works in a big company in the city centre.'],
  ['ذهبت إلى السوق واشتريت خبزا.', 'I went to the market and bought bread.'],
  ['لم أذهب إلى المدرسة أمس.', "I didn't go to school yesterday."],
  ['البيت كبير ولكن الغرفة صغيرة.', 'The house is big but the room is small.'],
  ['يذهب الطلاب إلى المدرسة كل صباح.', 'The students go to school every morning.'],
  ['نهر النيل أطول نهر في إفريقيا.', 'The Nile is the longest river in Africa.'],
  ['ابن خلدون مؤرخ وعالم اجتماع عربي.', 'Ibn Khaldun was an Arab historian and sociologist.'],
  ['الذكاء الاصطناعي يغير طريقة عملنا.', 'Artificial intelligence is changing the way we work.'],
  ['The government announced a new plan yesterday.', 'الحكومة أعلنت خطة جديدة أمس.'],
  ['She wrote a letter to her friend.', 'كتبت رسالة إلى صديقتها.'],
  ['The city is famous for its old market.', 'المدينة مشهورة بسوقها القديم.'],
  ['Science does not need money.', 'العلم لا يحتاج إلى المال.'],
  ['He runs a company in Cairo.', 'يدير شركة في القاهرة.'],
  ['We must take into account the cost.', 'يجب أن نأخذ في الاعتبار التكلفة.'],
  ['The students studied in the universities.', 'الطلاب درسوا في الجامعات.'],
  ['Their house is near the school.', 'بيتهم قريب من المدرسة.'],
  ['She will come tomorrow.', 'ستأتي غداً.'],
  ['A set of tools is on the table.', 'طقم أدوات على الطاولة.']
];

function errors(src, out, to) {
  const e = {};
  if (to === 'en') {
    const arLeft = (out.match(/[\u0621-\u064A]+/g) || []);
    if (arLeft.length) e['كلمات عربية غير مترجمة'] = arLeft.slice(0, 3);
    if (/^[a-z]/.test(out.trim())) e['حرف أول صغير'] = true;
    if (/^[A-Z][a-z]+ /.test(out) && /\b(is|are|was)\b/.test(out) === false && /^(Form|Works|Said|Went|Goes|Makes)\b/.test(out)) e['ترتيب فعل في الأول'] = true;
  } else {
    const enLeft = (out.match(/\b[a-zA-Z]{2,}\b/g) || []);
    if (enLeft.length) e['كلمات إنجليزية غير مترجمة'] = enLeft.slice(0, 3);
    if (AR.test(src) === false && / the /i.test(' ' + src + ' ') && !/ال/.test(out)) e['أداة تعريف ناقصة'] = true;
  }
  if (/\s{2,}/.test(out)) e['مسافات مزدوجة'] = true;
  if (/[،,]\s*[.،,]/.test(out) || /\.\./.test(out)) e['ترقيم مكسور'] = true;
  const negSrc = /(\bnot\b|\bnever\b|\bno\b|لم |لا |لن |ليس |غير )/i.test(src);
  const negOut = /(\bnot\b|\bnever\b|\bno\b|لا |لم |لن |ليس |غير )/i.test(out);
  if (negSrc && !negOut) e['نفي ضائع'] = true;
  const numsSrc = (src.match(/\d+/g) || []).length;
  const numsOut = (out.match(/\d+/g) || []).length;
  if (numsSrc && numsOut < numsSrc) e['أرقام ضائعة'] = true;
  return e;
}

(async () => {
  await CT.loadDict('ar>en', 'ar-en-dict.txt');
  await CT.loadPhrases('ar>en', 'ar-en-phrases.txt');
  for (const f of ['ar-colloquial.txt','ar-tech.txt','ar-glossary.txt','ar-fix.txt','ar-domain.txt','ar-knowledge.txt','ar-core.txt']) await CT.loadExtra('ar>en', f);
  await CT.loadSentences('ar>en', 'ar-en-sentences.txt');
  try { globalThis.CoreContext.load(JSON.parse(fs.readFileSync(path.join(dir,'senses.json'),'utf8'))); globalThis.CoreTerm.load(JSON.parse(fs.readFileSync(path.join(dir,'terms.json'),'utf8'))); } catch(e){}
await CT.loadDict('en>ar', 'en-ar-dict.txt');
  await CT.loadExtra('en>ar#fb', 'en-ar-fb.txt');
  await CT.loadExtra('en>ar', 'en-ar-tech.txt');
  await CT.loadExtra('en>ar', 'en-ar-big.txt');
  await CT.loadPhrases('en>ar', 'en-ar-phrases.txt');
  await CT.loadExtra('en>ar', 'en-core.txt');

  const corpus = JSON.parse(fs.readFileSync(path.join(__dirname, 'corpus.json'), 'utf8'));
  const report = { date: new Date().toISOString(), version: CT.version, directions: {}, ref: {}, errors: {}, unknown: {} };

  for (const [from, to] of [['ar', 'en'], ['en', 'ar']]) {
    let words = 0, covered = 0; const unk = {};
    for (const p of corpus[from]) {
      const r = CT.translate(p.text, { to });
      words += r.stats.words; covered += r.stats.covered;
      (r.stats.unknown || []).forEach((u) => { unk[u] = (unk[u] || 0) + 1; });
      const e = errors(p.text, r.text, to);
      for (const k of Object.keys(e)) report.errors[k] = (report.errors[k] || 0) + 1;
    }
    report.directions[from + '>' + to] = { words, coverage: Math.round(covered / words * 100), paragraphs: corpus[from].length };
    report.unknown[from + '>' + to] = Object.entries(unk).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([w, c]) => w + ' (' + c + ')');
  }

  let sum = 0;
  const rows = [];
  for (const [src, ref] of REF) {
    const to = AR.test(src) ? 'en' : 'ar';
    const got = CT.translate(src, { to }).text;
    const sc = chrf(got, ref);
    sum += sc;
    rows.push({ src, ref, got, score: +(sc * 100).toFixed(1) });
  }
  report.ref = { count: REF.length, chrf: +(sum / REF.length * 100).toFixed(1), worst: rows.sort((a, b) => a.score - b.score).slice(0, 6) };

  fs.writeFileSync(path.join(__dirname, 'eval-report.json'), JSON.stringify({ ...report, rows }, null, 1));
  console.log('VERSION', report.version);
  console.log('COVERAGE', JSON.stringify(report.directions));
  console.log('CHRF', report.ref.chrf + '%', 'on', report.ref.count, 'reference sentences');
  console.log('ERRORS', JSON.stringify(report.errors));
  console.log('TOP UNKNOWN ar>en:', report.unknown['ar>en'].slice(0, 12).join(' | '));
  console.log('TOP UNKNOWN en>ar:', report.unknown['en>ar'].slice(0, 12).join(' | '));
  console.log('WORST:');
  report.ref.worst.forEach((r) => console.log('  ' + r.score + '% | ' + r.src + ' => ' + r.got));
})();
