/* Core Terminology — المصطلحات والعبارات المتعددة الكلمات + مصطلحات معتمدة للجلسة */
(function (g) {
  'use strict';
  var TERMS = { en: {}, ar: {} };
  var LOCKED = { en: {}, ar: {} };
  var MAXLEN = 1;
  var TASH = /[\u064B-\u0652\u0670\u0640]/g;

  function norm(s) {
    return String(s || '').replace(TASH, '')
      .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
      .replace(/\u0649/g, '\u064A')
      .replace(/\u0629/g, '\u0647')
      .toLowerCase().trim();
  }

  function addOne(lang, src, dst) {
    var k = norm(src);
    if (!k) return;
    var n = k.split(/\s+/).length;
    if (n > MAXLEN) MAXLEN = n;
    TERMS[lang][k] = dst;
  }

  /* json: { terms: [ {en:'machine learning', ar:'تعلم الآلة'}, ... ] } */
  function load(json) {
    var data = typeof json === 'string' ? JSON.parse(json) : json;
    var list = (data && data.terms) || [];
    list.forEach(function (t) {
      if (t.en && t.ar) { addOne('en', t.en, t.ar); addOne('ar', t.ar, t.en); }
    });
    return { en: Object.keys(TERMS.en).length, ar: Object.keys(TERMS.ar).length, maxLen: MAXLEN };
  }

  function lock(source, translation, lang) {
    var l = lang || (/[\u0600-\u06FF]/.test(source) ? 'ar' : 'en');
    LOCKED[l][norm(source)] = translation;
    return { locked: Object.keys(LOCKED[l]).length };
  }

  function unlock(source, lang) {
    var l = lang || (/[\u0600-\u06FF]/.test(source) ? 'ar' : 'en');
    delete LOCKED[l][norm(source)];
  }

  function clearLocks() { LOCKED = { en: {}, ar: {} }; }

  /* longest-match lookup over a token window */
  function lookup(words, i, lang, maxWords) {
    var l = lang || 'en';
    var limit = Math.min(maxWords || MAXLEN, words.length - i);
    for (var n = limit; n >= 1; n--) {
      var parts = [];
      for (var q = 0; q < n; q++) parts.push(words[i + q]);
      var key = norm(parts.join(' '));
      if (LOCKED[l][key]) return { len: n, value: LOCKED[l][key], locked: true };
      if (TERMS[l][key]) return { len: n, value: TERMS[l][key], locked: false };
    }
    return null;
  }

  function isTerm(text, lang) {
    var l = lang || 'en';
    return !!TERMS[l][norm(text)] || !!LOCKED[l][norm(text)];
  }

  g.CoreTerm = {
    version: '1.0.0',
    load: load,
    lock: lock,
    unlock: unlock,
    clearLocks: clearLocks,
    lookup: lookup,
    isTerm: isTerm,
    norm: norm,
    get size() { return { en: Object.keys(TERMS.en).length, ar: Object.keys(TERMS.ar).length, locked: Object.keys(LOCKED.en).length + Object.keys(LOCKED.ar).length, maxLen: MAXLEN }; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
