/* Core Morphology — محلل صرفي للاتجاهين
   عربي: سوابق ولواحق وجذر approximated
   إنجليزي: أفعال شاذة ولواحق (s, es, ed, ing, ies) */
(function (g) {
  'use strict';
  var TASH = /[\u064B-\u0652\u0670\u0640\u06D6-\u06ED]/g;
  function bare(w) { return String(w).replace(TASH, ''); }

  var AR_PRE = ['وال', 'بال', 'كال', 'فال', 'ولل', 'لل', 'ال', 'و', 'ف', 'ب', 'ل', 'ك', 'س'];
  var AR_SUF = ['هما', 'ها', 'هم', 'هن', 'كم', 'كن', 'نا', 'ني', 'ات', 'ون', 'ين', 'ان', 'ه', 'ك', 'ي', 'ا', 'ت'];

  function arCandidates(word) {
    var w = bare(word), out = [w], i, j, pre, suf, mid;
    for (i = 0; i < AR_PRE.length; i++) {
      pre = AR_PRE[i];
      if (w.indexOf(pre) === 0 && w.length > pre.length + 2) {
        mid = w.slice(pre.length);
        out.push(mid);
        for (j = 0; j < AR_SUF.length; j++) {
          suf = AR_SUF[j];
          if (mid.length > suf.length + 2 && mid.slice(-suf.length) === suf) out.push(mid.slice(0, -suf.length));
        }
      }
    }
    for (j = 0; j < AR_SUF.length; j++) {
      suf = AR_SUF[j];
      if (w.length > suf.length + 2 && w.slice(-suf.length) === suf) out.push(w.slice(0, -suf.length));
    }
    return out;
  }

  /* جذر تقريبي: إزالة حروف الزيادة الشائعة */
  function arRoot(word) {
    var w = bare(word).replace(/^(وال|بال|كال|فال|ولل|لل|ال|و|ف|ب|ل|ك|س)/, '');
    w = w.replace(/(هما|ها|هم|هن|كم|كن|نا|ني|ات|ون|ين|ان|ه|ك|ي)$/, '');
    if (w.length > 4) w = w.replace(/^(است|مست|ان|افت|ات)/, '');
    if (w.length > 4) w = w.replace(/[اويى]/g, '');
    return w;
  }

  var EN_IRREG = { be: 'be', was: 'be', were: 'be', been: 'be', being: 'be', is: 'be', are: 'be', am: 'be', has: 'have', had: 'have', having: 'have', does: 'do', did: 'do', done: 'do', doing: 'do', went: 'go', gone: 'go', goes: 'go', said: 'say', says: 'say', made: 'make', makes: 'make', took: 'take', taken: 'take', takes: 'take', came: 'come', comes: 'come', saw: 'see', seen: 'see', sees: 'see', knew: 'know', known: 'know', knows: 'know', thought: 'think', thinks: 'think', gave: 'give', given: 'give', gives: 'give', found: 'find', finds: 'find', told: 'tell', tells: 'tell', became: 'become', becomes: 'become', left: 'leave', leaves: 'leave', felt: 'feel', feels: 'feel', brought: 'bring', brings: 'bring', began: 'begin', begun: 'begin', begins: 'begin', kept: 'keep', keeps: 'keep', held: 'hold', holds: 'hold', wrote: 'write', written: 'write', writes: 'write', stood: 'stand', stands: 'stand', heard: 'hear', hears: 'hear', let: 'let', lets: 'let', meant: 'mean', means: 'mean', set: 'set', sets: 'set', met: 'meet', meets: 'meet', ran: 'run', runs: 'run', paid: 'pay', pays: 'pay', sat: 'sit', sits: 'sit', spoke: 'speak', spoken: 'speak', speaks: 'speak', lay: 'lie', led: 'lead', leads: 'lead', grew: 'grow', grown: 'grow', grows: 'grow', lost: 'lose', loses: 'lose', fell: 'fall', fallen: 'fall', falls: 'fall', sent: 'send', sends: 'send', built: 'build', builds: 'build', understood: 'understand', understands: 'understand', drew: 'draw', drawn: 'draw', draws: 'draw', broke: 'break', broken: 'break', breaks: 'break', spent: 'spend', spends: 'spend', cut: 'cut', cuts: 'cut', rose: 'rise', risen: 'rise', rises: 'rise', drove: 'drive', driven: 'drive', drives: 'drive', bought: 'buy', buys: 'buy', wore: 'wear', worn: 'wear', wears: 'wear', chose: 'choose', chosen: 'choose', chooses: 'choose', ate: 'eat', eaten: 'eat', eats: 'eat', threw: 'throw', thrown: 'throw', throws: 'throw', caught: 'catch', catches: 'catch', taught: 'teach', teaches: 'teach', fought: 'fight', fights: 'fight', slept: 'sleep', sleeps: 'sleep', won: 'win', wins: 'win', forgot: 'forget', forgotten: 'forget', forgets: 'forget', hit: 'hit', hits: 'hit', put: 'put', puts: 'put', read: 'read', reads: 'read', spread: 'spread', spreaded: 'spread' };

  function enLemma(word) {
    var w = String(word).toLowerCase().replace(/[^a-z']/g, '');
    if (!w) return [];
    var out = [];
    if (EN_IRREG[w]) out.push(EN_IRREG[w]);
    if (/ies$/.test(w) && w.length > 4) out.push(w.slice(0, -3) + 'y');
    if (/es$/.test(w) && w.length > 3) out.push(w.slice(0, -2));
    if (/s$/.test(w) && w.length > 3) out.push(w.slice(0, -1));
    if (/ied$/.test(w) && w.length > 4) out.push(w.slice(0, -3) + 'y');
    if (/ed$/.test(w) && w.length > 4) { out.push(w.slice(0, -2)); out.push(w.slice(0, -1)); }
    if (/ing$/.test(w) && w.length > 5) { out.push(w.slice(0, -3)); out.push(w.slice(0, -3) + 'e'); }
    if (/([bdgklmnprt])\1(ed|ing)$/.test(w)) out.push(w.replace(/([bdgklmnprt])\1(ed|ing)$/, '$1'));
    if (/ly$/.test(w) && w.length > 4) out.push(w.slice(0, -2));
    if (/er$/.test(w) && w.length > 4) out.push(w.slice(0, -2));
    if (/est$/.test(w) && w.length > 5) out.push(w.slice(0, -3));
    return out.filter(function (x, i2) { return x && x !== w && out.indexOf(x) === i2; });
  }

  function analyze(word, lang) {
    var w = bare(word);
    if (lang === 'ar') return { lang: 'ar', word: w, candidates: arCandidates(w), root: arRoot(w) };
    return { lang: 'en', word: w, candidates: enLemma(w), root: w };
  }

  var api = { analyze: analyze, arCandidates: arCandidates, arRoot: arRoot, enLemma: enLemma, bare: bare, version: '1.0.0' };
  g.CoreMorph = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
