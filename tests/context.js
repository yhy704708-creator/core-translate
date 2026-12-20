/* اختبار محرك السياق والمصطلحات — يُشغَّل: node tests/context.js */
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..');

global.fetch = (u) => Promise.resolve({
  headers: { get: () => null },
  text: () => Promise.resolve(fs.readFileSync(u, 'utf8')),
  json: () => Promise.resolve(JSON.parse(fs.readFileSync(u, 'utf8')))
});

require(path.join(dir, 'analyzer.js'));
require(path.join(dir, 'context.js'));
require(path.join(dir, 'terminology.js'));
require(path.join(dir, 'neuron.js'));
require(path.join(dir, 'morphology.js'));
require(path.join(dir, 'core-translate.js'));

const CT = globalThis.CoreTranslate;
const A = globalThis.CoreAnalyzer;
const C = globalThis.CoreContext;
const T = globalThis.CoreTerm;

async function main() {
  C.load(JSON.parse(fs.readFileSync(path.join(dir, 'senses.json'), 'utf8')));
  T.load(JSON.parse(fs.readFileSync(path.join(dir, 'terms.json'), 'utf8')));

  await CT.loadDict('ar>en', 'ar-en-dict.txt');
  await CT.loadPhrases('ar>en', 'ar-en-phrases.txt');
  for (const f of ['ar-colloquial.txt', 'ar-tech.txt', 'ar-glossary.txt', 'ar-fix.txt', 'ar-domain.txt', 'ar-knowledge.txt', 'ar-core.txt']) {
    await CT.loadExtra('ar>en', f);
  }
  await CT.loadDict('en>ar', 'en-ar-dict.txt');
  await CT.loadExtra('en>ar#fb', 'en-ar-fb.txt');
  await CT.loadExtra('en>ar', 'en-ar-tech.txt');
  await CT.loadExtra('en>ar', 'en-ar-big.txt');
  await CT.loadPhrases('en>ar', 'en-ar-phrases.txt');
  await CT.loadExtra('en>ar', 'en-core.txt');

  const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'polysemy.json'), 'utf8'));
  let pass = 0, total = 0;
  const failures = [];

  for (const [src, want] of cases.en2ar) {
    total++;
    const out = CT.translate(src, { to: 'ar' }).text;
    if (out.toLowerCase().includes(want.toLowerCase())) pass++; else failures.push('EN>AR | ' + src + ' | want: ' + want + ' | got: ' + out);
  }
  for (const [src, want] of cases.ar2en) {
    total++;
    const out = CT.translate(src, { to: 'en' }).text;
    if (out.toLowerCase().includes(want.toLowerCase())) pass++; else failures.push('AR>EN | ' + src + ' | want: ' + want + ' | got: ' + out);
  }

  // terminology locking must survive inside a document
  T.lock('Core Translate', 'كور ترانسليت');
  const locked = CT.translate('Core Translate is fast.', { to: 'ar' }).text;
  const lockOk = locked.includes('كور ترانسليت');
  total++; if (lockOk) pass++; else failures.push('LOCK | Core Translate is fast. | got: ' + locked);
  T.clearLocks();

  // analysis layer sanity
  const an = A.analyzeParagraph('If the server fails, we will retry. Version 0.1.5 is out.', 'en');
  const anOk = an.sentences.length === 2 && an.sentences[0].conditional === true && an.sentences[1].numbers.indexOf('0.1.5') >= 0;
  total++; if (anOk) pass++; else failures.push('ANALYZER | conditional/numbers not detected');

  failures.forEach((f) => console.log('FAIL ' + f));
  const pct = Math.round((pass / total) * 100);
  console.log('CONTEXT PASS ' + pass + '/' + total + ' (' + pct + '%)');
  if (pct < 100) process.exitCode = 1;
}

main().catch((e) => { console.error(e); process.exit(1); });
