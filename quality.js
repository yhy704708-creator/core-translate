/* Core Quality — فاحص جودة الترجمة: يكشف الأخطاء ويطلع درجة */
(function (g) {
  'use strict';
  var AR = /[\u0600-\u06FF]/;
  var NEG_AR = /(^|\s)[وف]?(لا|لم|لن|ليس|ليست|غير|بدون|ما)(\s|$)/;
  var NEG_EN = /\b(not|never|no|none|n't|nothing|nobody)\b/i;

  function words(s) { return String(s || '').trim().split(/\s+/).filter(Boolean); }

  function check(src, out, to) {
    var issues = [], s = String(src || ''), o = String(out || '');
    var sw = words(s), ow = words(o);

    if (!o.trim()) issues.push({ type: 'فارغ', detail: 'الناتج فاضي' });

    if (to === 'ar') {
      var latin = ow.filter(function (w) { return /^[A-Za-z][A-Za-z'\-]+$/.test(w); });
      if (latin.length) issues.push({ type: 'كلمة إنجليزية', detail: latin.slice(0, 8).join('، ') });
    } else {
      var arabic = ow.filter(function (w) { return AR.test(w); });
      if (arabic.length) issues.push({ type: 'كلمة عربية', detail: arabic.slice(0, 8).join('، ') });
    }

    var dup = [];
    for (var i = 1; i < ow.length; i++) if (ow[i] === ow[i - 1] && ow[i].length > 1) dup.push(ow[i]);
    if (dup.length) issues.push({ type: 'تكرار', detail: dup.slice(0, 5).join('، ') });

    if (/\s{2,}/.test(o)) issues.push({ type: 'مسافات', detail: 'مسافات مزدوجة' });
    if (/[.،]\s*[.،]/.test(o)) issues.push({ type: 'ترقيم', detail: 'ترقيم مزدوج' });

    var srcNeg = to === 'ar' ? NEG_EN.test(s) : NEG_AR.test(s);
    var outNeg = to === 'ar' ? NEG_AR.test(o) : NEG_EN.test(o);
    if (srcNeg && !outNeg) issues.push({ type: 'نفي ضائع', detail: 'النفي مش موجود في الناتج' });

    var sn = (s.match(/\d+/g) || []).sort().join(',');
    var on = (o.match(/\d+/g) || []).sort().join(',');
    if (sn && !on) issues.push({ type: 'أرقام ضائعة', detail: 'الأرقام اختفت' });

    if (ow.length && sw.length && (ow.length > sw.length * 2.5)) issues.push({ type: 'إطالة', detail: 'الناتج أطول من المتوقع' });
    if (ow.length && sw.length && (ow.length * 2.5 < sw.length)) issues.push({ type: 'اختصار', detail: 'الناتج أقصر من المتوقع' });

    var score = 100;
    issues.forEach(function (it) {
      if (it.type === 'فارغ') score -= 60;
      else if (it.type === 'كلمة إنجليزية' || it.type === 'كلمة عربية') score -= Math.min(30, 8 + 3 * it.detail.split('،').length);
      else if (it.type === 'نفي ضائع' || it.type === 'أرقام ضائعة') score -= 12;
      else score -= 5;
    });
    if (score < 0) score = 0;

    return { score: score, issues: issues, words: { src: sw.length, out: ow.length } };
  }

  g.CoreQuality = { check: check };
})(typeof window !== 'undefined' ? window : globalThis);
