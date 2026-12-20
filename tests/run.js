const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..');
global.fetch = (u) => Promise.resolve({ headers: { get: () => null }, text: () => Promise.resolve(fs.readFileSync(path.join(dir, u), 'utf8')), json: () => Promise.resolve(JSON.parse(fs.readFileSync(path.join(dir, u), 'utf8'))) });
require(path.join(dir, 'neuron.js'));
require(path.join(dir, 'core-translate.js'));
const CT = globalThis.CoreTranslate;
const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'cases.json'), 'utf8'));
const norm = (s) => String(s).replace(/[\u064B-\u0652\u0670\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim().toLowerCase();
(async () => {
  await CT.loadDict('ar>en', 'ar-en-dict.txt');
  await CT.loadPhrases('ar>en', 'ar-en-phrases.txt');
  for (const f of ['ar-colloquial.txt','ar-tech.txt','ar-glossary.txt','ar-fix.txt','ar-domain.txt','ar-knowledge.txt','ar-core.txt']) await CT.loadExtra('ar>en', f);
  await CT.loadSentences('ar>en', 'ar-en-sentences.txt');
  await CT.loadDict('en>ar', 'en-ar-dict.txt');
  await CT.loadExtra('en>ar', 'en-ar-tech.txt');
  await CT.loadPhrases('en>ar', 'en-ar-phrases.txt');
  await CT.loadExtra('en>ar', 'en-core.txt');
  let pass = 0, fail = 0; const fails = [];
  for (const [src, want] of cases.en2ar) {
    const got = CT.translate(src, { to: 'ar' }).text;
    if (norm(got).includes(norm(want))) pass++; else { fail++; fails.push(['EN>AR', src, want, got]); }
  }
  for (const [src, want] of cases.ar2en) {
    const got = CT.translate(src, { to: 'en' }).text;
    if (norm(got).includes(norm(want))) pass++; else { fail++; fails.push(['AR>EN', src, want, got]); }
  }
  const total = pass + fail;
  console.log(`PASS ${pass}/${total} (${Math.round(pass / total * 100)}%)`);
  for (const [d, s, w, g] of fails) console.log(`FAIL ${d} | ${s} | want: ${w} | got: ${g}`);
  process.exit(fail ? 1 : 0);
})();
