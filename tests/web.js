/* اختبار محرك ترجمة المواقع وفاحص الجودة */
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..');
global.fetch = (u) => Promise.resolve({
  headers: { get: () => null },
  text: () => Promise.resolve(fs.readFileSync(path.join(dir, u), 'utf8')),
  json: () => Promise.resolve(JSON.parse(fs.readFileSync(path.join(dir, u), 'utf8')))
});
require(path.join(dir, 'neuron.js'));
require(path.join(dir, 'morphology.js'));
require(path.join(dir, 'core-translate.js'));
require(path.join(dir, 'web-translate.js'));
require(path.join(dir, 'quality.js'));
const CT = globalThis.CoreTranslate, W = globalThis.CoreWeb, Q = globalThis.CoreQuality;

(async () => {
  await CT.loadDict('en>ar', 'en-ar-dict.txt');
  await CT.loadExtra('en>ar#fb', 'en-ar-fb.txt');
  await CT.loadExtra('en>ar', 'en-ar-tech.txt');
  await CT.loadExtra('en>ar', 'en-ar-big.txt');
  await CT.loadPhrases('en>ar', 'en-ar-phrases.txt');
  await CT.loadExtra('en>ar', 'en-core.txt');
  await CT.loadDict('ar>en', 'ar-en-dict.txt');
  await CT.loadPhrases('ar>en', 'ar-en-phrases.txt');
  for (const f of ['ar-colloquial.txt','ar-tech.txt','ar-glossary.txt','ar-fix.txt','ar-domain.txt','ar-knowledge.txt','ar-core.txt']) await CT.loadExtra('ar>en', f);

  const html = `<h1>Science</h1><p>The students studied in the universities.</p><a href="https://example.com/x?a=1">https://example.com/x?a=1</a><code>const x = 1;</code><p>Version 0.1.5</p>`;
  const out = W.translateHtml(html, { to: 'ar' });

  const checks = [];
  const t = (name, cond) => checks.push([name, !!cond]);
  t('العنوان اتترجم', /<h1>[^<]*[\u0600-\u06FF]/.test(out));
  t('الوسم h1 موجود', out.includes('<h1>'));
  t('الرابط ما اتغيرش', out.includes('https://example.com/x?a=1'));
  t('الكود ما اتترجمش', out.includes('const x = 1;'));
  t('رقم الإصدار موجود', out.includes('0.1.5'));
  t('النص العربي موجود', /الطلاب/.test(out));

  const cached = W.translateHtml(html, { to: 'ar' });
  t('الذاكرة رجّعت نفس الناتج', cached === out);

  const q1 = Q.check('The students studied in the universities.', CT.translate('The students studied in the universities.', { to: 'ar' }).text, 'ar');
  t('فحص الجودة شغال', q1.score > 0 && q1.score <= 100);
  const q2 = Q.check('They did not finish the work.', 'أنهوا العمل.', 'ar');
  t('يكشف النفي الضايع', q2.issues.some(i => i.type === 'نفي ضائع'));

  let pass = 0;
  for (const [n, ok] of checks) { if (ok) pass++; else console.log('FAIL', n); }
  console.log(`WEB PASS ${pass}/${checks.length} (${Math.round(pass / checks.length * 100)}%)`);
  if (pass !== checks.length) process.exit(1);
})();
