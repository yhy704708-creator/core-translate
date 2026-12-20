/* اختبار المرحلة الرابعة: الترجمة الصوتية الحية (partial / revised / final) */
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..');
global.fetch = (u) => Promise.resolve({ headers: { get: () => null }, text: () => Promise.resolve(fs.readFileSync(path.join(dir, u), 'utf8')), json: () => Promise.resolve(JSON.parse(fs.readFileSync(path.join(dir, u), 'utf8'))) });
require(path.join(dir, 'neuron.js'));
require(path.join(dir, 'core-translate.js'));
require(path.join(dir, 'terminology.js'));
require(path.join(dir, 'speech.js'));
const CT = globalThis.CoreTranslate, CL = globalThis.CoreLive;
const AR = /[\u0600-\u06FF]/;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' | ' + x : '')); } };

(async () => {
  await CT.loadDict('ar>en', 'ar-en-dict.txt');
  await CT.loadPhrases('ar>en', 'ar-en-phrases.txt');
  for (const f of ['ar-colloquial.txt','ar-tech.txt','ar-glossary.txt','ar-fix.txt','ar-domain.txt','ar-knowledge.txt','ar-core.txt']) await CT.loadExtra('ar>en', f);
  await CT.loadSentences('ar>en', 'ar-en-sentences.txt');
  await CT.loadDict('en>ar', 'en-ar-dict.txt');
  await CT.loadExtra('en>ar', 'en-ar-tech.txt');
  await CT.loadPhrases('en>ar', 'en-ar-phrases.txt');
  await CT.loadExtra('en>ar', 'en-core.txt');
  await CT.loadExtra('en>ar', 'en-ar-big.txt');
  await CT.loadExtra('en>ar#fb', 'en-ar-fb.txt');
  await CT.loadExtra('en>ar', 'en-ar-curated.txt');

  /* 1. مثال المستخدم: Ahmed → Ahmed made → Ahmed made a decision. */
  const s1 = CL.session({ to: 'ar', finalizeAfterMs: 0 });
  let st = s1.update('Ahmed');
  ok('1a أول نص جزئي', st.open && st.open.state === 'partial' && AR.test(st.open.translation), JSON.stringify(st.open));
  st = s1.update('Ahmed made');
  ok('1b النص يطول', st.open && st.open.translation.length > 0, JSON.stringify(st.open));
  st = s1.update('Ahmed made a decision.', { final: true });
  ok('1c تثبيت الجملة', st.segments.length === 1 && st.segments[0].state === 'final', JSON.stringify(st.segments));
  ok('1d المعنى كامل', /قرار/.test(st.segments[0].translation) && /أحمد/.test(st.segments[0].translation), st.segments[0].translation);
  ok('1e لا اسم مخترع', !/^(هو|هي) /.test(st.segments[0].translation.trim()), st.segments[0].translation);

  /* 2. I saw her */
  const s2 = CL.session({ to: 'ar', finalizeAfterMs: 0 });
  const r2 = s2.update('I saw her', { final: true });
  ok('2a ترجمة «رأيتها/رآها»', /رأي?ت?ها|رآها/.test(r2.segments[0].translation), r2.segments[0].translation);
  ok('2b الضمير لم يُفقد', /ها/.test(r2.segments[0].translation), r2.segments[0].translation);

  /* 3. He is looking → looking forward → looking forward to working with us */
  const s3 = CL.session({ to: 'ar', finalizeAfterMs: 0 });
  s3.update('He is looking');
  const a3 = s3.update('He is looking forward');
  const b3 = s3.update('He is looking forward to working with us.', { final: true });
  const seg3 = b3.segments[0];
  ok('3a تغيّر المعنى يُعلَّم revised', a3.metrics.revisions >= 1 || seg3.revisions >= 1, JSON.stringify(b3.metrics));
  ok('3b العبارة المركبة فُهمت', /يتطلع/.test(seg3.translation), seg3.translation);
  ok('3c «معنا» ظهرت', /معنا/.test(seg3.translation), seg3.translation);
  ok('3d الحالة النهائية نهائي', seg3.state === 'final', seg3.state);

  /* 4. الأرقام والنفي لا تُفقد */
  const s4 = CL.session({ to: 'ar', finalizeAfterMs: 0 });
  const r4 = s4.update('It costs 45 dollars and we do not accept returns.', { final: true });
  const t4 = r4.segments[0].translation;
  ok('4a الرقم موجود', t4.includes('45'), t4);
  ok('4b النفي موجود', /لا|ليس|غير/.test(t4), t4);
  ok('4c لا أخطاء فحص', r4.segments[0].issues.filter((x) => /رقم ضائع/.test(x)).length === 0, JSON.stringify(r4.segments[0].issues));

  /* 5. لا تكرار ولا فقدان كلمات */
  const dup = (s) => { const w = s.split(/\s+/).filter(Boolean); for (let i = 1; i < w.length; i++) if (w[i] === w[i - 1] && w[i].length > 1) return w[i]; return null; };
  ok('5a لا تكرار في 1', !dup(r2.segments[0].translation), r2.segments[0].translation);
  ok('5b لا تكرار في 3', !dup(seg3.translation), seg3.translation);

  /* 6. القياسات تُسجّل */
  ok('6a زمن أول ترجمة جزئية', typeof r4.metrics.firstPartialMs === 'number' && r4.metrics.firstPartialMs >= 0, JSON.stringify(r4.metrics));
  ok('6b زمن الاعتماد النهائي', typeof r4.metrics.finalizeMs === 'number', JSON.stringify(r4.metrics));
  ok('6c عدد القطع', r4.metrics.segments === 1, JSON.stringify(r4.metrics));

  /* 7. تصحيح من وحدة التعرف على الصوت */
  const r7 = s1.correct(1, 'Ahmed made a dessert');
  ok('7a التصحيح يُعيد الترجمة', r7.segments[0].translation !== st.segments[0].translation, r7.segments[0].translation);
  ok('7b يُعلَّم revised', r7.segments[0].state === 'revised' && r7.segments[0].reason === 'asr-correction', JSON.stringify(r7.segments[0]));

  /* 8. flush للقطعة المفتوحة */
  const s8 = CL.session({ to: 'ar', finalizeAfterMs: 0 });
  s8.update('Good morning');
  const r8 = s8.flush();
  ok('8a الإنهاء اليدوي يثبّت', r8.segments.length === 1 && r8.segments[0].state === 'final', JSON.stringify(r8.segments));

  /* 9. جملتان متتاليتان */
  const s9 = CL.session({ to: 'ar', finalizeAfterMs: 0 });
  s9.update('Hello there.', { final: true });
  const r9 = s9.update('How are you?', { final: true });
  ok('9a قطعتان', r9.segments.length === 2, JSON.stringify(r9.segments.map((x) => x.source)));
  ok('9b النص الكامل', s9.transcript().split(/\s+/).length >= 4, s9.transcript());

  /* 10. التثبيت بالسكون (المؤقّت الحقيقي) */
  const s10 = CL.session({ to: 'ar', finalizeAfterMs: 40 });
  s10.update('This is a test.');
  await new Promise((r) => setTimeout(r, 120));
  const r10 = s10.state();
  ok('10a السكون يثبّت الجملة', r10.segments.length === 1 && r10.segments[0].state === 'final', JSON.stringify(r10.segments));

  /* 11. التعرف على الصوت غير متاح لا يكسر شيئًا */
  const a11 = CL.listen({ to: 'ar' });
  ok('11a رجوع آمن بدون ASR', a11.ok === false && a11.reason === 'no-asr', JSON.stringify(a11 && a11.reason));

  /* 12. الاتجاه العربي → الإنجليزي */
  const s12 = CL.session({ from: 'ar', to: 'en', finalizeAfterMs: 0 });
  const r12 = s12.update('أحمد اتخذ قرارًا مهمًا.', { final: true });
  ok('12a عربي→إنجليزي يعمل', /decision|decided|important/i.test(r12.segments[0].translation), r12.segments[0].translation);

  console.log('\nSPEECH ' + pass + '/' + (pass + fail) + ' (' + Math.round(pass * 100 / (pass + fail)) + '%)');
  process.exit(fail ? 1 : 0);
})();
