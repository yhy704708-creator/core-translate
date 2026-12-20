/* Core Analyzer — طبقة تحليل النص قبل الترجمة
   تنتج تمثيلاً منظماً: فقرات، جمل، كلمات بأدوار، نفي/سؤال/شرط/زمن،
   أرقام وتواريخ وروابط، وسياق الفقرة (topic). */
(function (g) {
  'use strict';
  var AR = /[\u0600-\u06FF]/;
  var TASH = /[\u064B-\u0652\u0670\u0640]/g;
  var STOP_EN = ('a an the and or but if then of to in on at by for with from as is are was were be been being ' +
    'this that these those it its he she they we you i not no do does did have has had will would can could ' +
    'should may might must').split(' ');
  var STOP_AR = ('في من على إلى عن مع بين حتى و ف ب ل ك ال هذا هذه ذلك التي الذي هم هي هو نحن أنا أنت كان كانت ' +
    'يكون قد ما لا لم لن إن أن ثم أو لكن كل بعض').split(' ');
  var NEG_EN = /\b(not|never|no|none|nobody|nothing|neither|nor|n't)\b/i;
  var NEG_AR = /(^|\s)(لم|لن|لا|ليس|غير|بدون)(\s|$)/;
  var Q_EN = /\?|^(is|are|was|were|do|does|did|have|has|can|could|will|would|should|who|what|where|when|why|how)\b/i;
  var COND_EN = /\b(if|unless|whether|provided)\b/i;
  var COND_AR = /(^|\s)(إذا|لو|لولا|حالما)(\s|$)/;
  var TENSE = [
    [/\b(will|shall|going to)\b/i, 'future'],
    [/\b(was|were|did|had|yesterday|ago)\b/i, 'past'],
    [/\b(has|have) been\b/i, 'perfect'],
    [/\b(is|are|am|does|do)\b/i, 'present']
  ];

  function isAr(s) { return AR.test(String(s)); }

  function splitSentences(text) {
    var out = [], buf = '', i, ch, s = String(text);
    for (i = 0; i < s.length; i++) {
      ch = s.charAt(i); buf += ch;
      if (ch === '.') {
        var prevDigit = /[0-9]/.test(s.charAt(i - 1)) && /[0-9]/.test(s.charAt(i + 1));
        if (!prevDigit && !/https?:\/\/\S*$/.test(buf)) { out.push(buf); buf = ''; }
        continue;
      }
      if (ch === '!' || ch === '?' || ch === '\u061F' || ch === '\u061B') { out.push(buf); buf = ''; }
    }
    if (buf.trim()) out.push(buf);
    return out.filter(function (x) { return x.trim(); });
  }

  function tokenize(sentence) {
    var parts = String(sentence).split(/\s+/), out = [], i;
    for (i = 0; i < parts.length; i++) {
      var t = parts[i];
      if (!t) continue;
      var m = t.match(/^([^0-9A-Za-z\u0600-\u06FF]*)([0-9A-Za-z'\-\u0600-\u06FF]+)([^0-9A-Za-z\u0600-\u06FF]*)$/);
      var word = m ? m[2] : t;
      out.push({
        raw: t,
        lead: m ? m[1] : '',
        word: word,
        trail: m ? m[3] : '',
        norm: word.replace(TASH, '').toLowerCase()
      });
    }
    return out;
  }

  function detectKind(w) {
    if (/^https?:\/\/|^www\./i.test(w)) return 'url';
    if (/^[\w.+-]+@[\w-]+\.[\w.]+$/.test(w)) return 'email';
    if (/^\d{4}-\d{2}-\d{2}$/.test(w)) return 'date';
    if (/^\d+([.,]\d+)?%?$/.test(w)) return 'number';
    if (/^[A-Z]{2,}$/.test(w)) return 'acronym';
    if (/^v?\d+\.\d+/.test(w)) return 'version';
    return 'word';
  }

  function analyzeSentence(sentence, lang) {
    var lang2 = lang || (isAr(sentence) ? 'ar' : 'en');
    var stop = lang2 === 'en' ? STOP_EN : STOP_AR;
    var toks = tokenize(sentence).map(function (t) {
      t.kind = detectKind(t.word);
      t.stop = stop.indexOf(t.norm) >= 0;
      return t;
    });
    var tense = 'none', i;
    if (lang2 === 'en') {
      for (i = 0; i < TENSE.length; i++) { if (TENSE[i][0].test(sentence)) { tense = TENSE[i][1]; break; } }
    }
    return {
      text: sentence,
      lang: lang2,
      tokens: toks,
      words: toks.map(function (t) { return t.norm; }),
      negation: lang2 === 'en' ? NEG_EN.test(sentence) : NEG_AR.test(sentence),
      question: lang2 === 'en' ? Q_EN.test(sentence) : /\?/.test(sentence),
      conditional: lang2 === 'en' ? COND_EN.test(sentence) : COND_AR.test(sentence),
      tense: tense,
      numbers: toks.filter(function (t) { return t.kind === 'number' || t.kind === 'date' || t.kind === 'version'; }).map(function (t) { return t.raw; }),
      protectedTokens: toks.filter(function (t) { return t.kind !== 'word'; }).map(function (t) { return t.raw; })
    };
  }

  function analyzeParagraph(paragraph, langHint) {
    var lang = langHint || (isAr(paragraph) ? 'ar' : 'en');
    var stop = lang === 'en' ? STOP_EN : STOP_AR;
    var sentences = splitSentences(paragraph).map(function (s) { return analyzeSentence(s, lang); });
    var freq = {};
    sentences.forEach(function (s) {
      s.tokens.forEach(function (t) {
        if (t.stop || t.kind !== 'word' || t.norm.length < 3) return;
        freq[t.norm] = (freq[t.norm] || 0) + 1;
      });
    });
    var topic = Object.keys(freq).sort(function (a, b) { return freq[b] - freq[a]; }).slice(0, 25);
    return { lang: lang, text: paragraph, sentences: sentences, topic: topic, freq: freq };
  }

  g.CoreAnalyzer = {
    version: '1.0.0',
    analyze: analyzeSentence,
    analyzeParagraph: analyzeParagraph,
    tokenize: tokenize,
    splitSentences: splitSentences,
    detectKind: detectKind
  };
})(typeof window !== 'undefined' ? window : globalThis);
