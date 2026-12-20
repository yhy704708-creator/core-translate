/* Core Context — محرك السياق: يختار معنى الكلمة من الجملة والفقرة والموضوع */
(function (g) {
  'use strict';
  var TABLE = null;
  var INDEX = { en: {}, ar: {} };
  var MIN_SCORE = 2;
  var TASH = /[\u064B-\u0652\u0670\u0640]/g;

  function norm(s) {
    return String(s || '').replace(TASH, '')
      .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
      .replace(/\u0649/g, '\u064A')
      .replace(/\u0629/g, '\u0647')
      .toLowerCase().trim();
  }

  function load(json) {
    TABLE = typeof json === 'string' ? JSON.parse(json) : json;
    INDEX = { en: {}, ar: {} };
    ['en', 'ar'].forEach(function (lang) {
      (TABLE[lang] || []).forEach(function (entry) {
        var key = norm(entry.w);
        INDEX[lang][key] = entry;
      });
    });
    return { en: Object.keys(INDEX.en).length, ar: Object.keys(INDEX.ar).length };
  }

  /* analysis: CoreAnalyzer sentence object; topic: paragraph topic array */
  function pick(word, analysis, opts) {
    opts = opts || {};
    var lang = opts.lang || (analysis && analysis.lang) || 'en';
    var key = norm(word);
    var entry = INDEX[lang][key];
    if (!entry) return null;
    var sentWords = {};
    var allWords = (analysis && analysis.words) || [];
    allWords.forEach(function (w) { sentWords[norm(w)] = 1; });
    var topic = {};
    (opts.topic || []).forEach(function (t) { topic[norm(t)] = 1; });

    var best = null, bestScore = 0, scores = [];
    (entry.senses || []).forEach(function (sense) {
      var score = 0;
      (sense.cues || []).forEach(function (cue) {
        var c = norm(cue);
        if (sentWords[c]) score += 2;
        else if (topic[c]) score += 1;
        else if (c.indexOf(' ') > 0) {
          var parts = c.split(' ');
          var hit = parts.every(function (p) { return sentWords[norm(p)]; });
          if (hit) score += 3;
        }
      });
      if (sense.domain && opts.domain && sense.domain === opts.domain) score += 2;
      scores.push({ sense: sense.domain, out: sense[lang === 'en' ? 'ar' : 'en'], score: score });
      if (score > bestScore) { bestScore = score; best = sense; }
    });
    if (!best || bestScore < (opts.minScore || MIN_SCORE)) {
      return { hit: false, scores: scores, translation: null };
    }
    return {
      hit: true,
      score: bestScore,
      sense: best.domain,
      translation: best[lang === 'en' ? 'ar' : 'en'],
      scores: scores
    };
  }

  function has(word, lang) { return !!(INDEX[lang || 'en'][norm(word)]); }

  g.CoreContext = {
    version: '1.0.0',
    load: load,
    pick: pick,
    has: has,
    norm: norm,
    get size() { return { en: Object.keys(INDEX.en).length, ar: Object.keys(INDEX.ar).length }; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
