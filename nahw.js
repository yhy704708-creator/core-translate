/* Core Nahw — محرك النحو العربي: تقطيع الجمل، تحديد النوع، الإعراب، وترتيب الهدف */
(function (g) {
  'use strict';
  var TASH = /[\u064B-\u0652\u0670\u0640\u06D6-\u06ED]/g;
  function bare(w) { return String(w).replace(TASH, ''); }

  var HURUF_JAR = ['في', 'من', 'إلى', 'على', 'عن', 'مع', 'بين', 'حتى', 'منذ', 'خلال', 'بعد', 'قبل', 'عند', 'لدى', 'حول', 'ضد', 'حسب', 'وفق', 'رغم', 'كي', 'لكي', 'استنادا', 'وفقا', 'طيلة', 'خارج', 'داخل', 'أمام', 'وراء', 'تحت', 'فوق'];
  var HURUF_NASB = ['أن', 'إن', 'لأن', 'لكن', 'كأن', 'ليت', 'لعل'];
  var HURUF_ATF = ['و', 'ف', 'ثم', 'أو', 'بل', 'لكن', 'حتى'];
  var NEG = ['لم', 'لن', 'لا', 'ما', 'ليس', 'غير'];
  var FUT = ['سوف', 'س'];
  var PRON = ['هو', 'هي', 'هما', 'هم', 'هن', 'أنا', 'نحن', 'أنت', 'أنتم', 'أنتن', 'إياه', 'إياها'];
  var DEM = ['هذا', 'هذه', 'هؤلاء', 'ذلك', 'تلك', 'أولئك', 'التي', 'الذي', 'الذين', 'اللاتي'];
  var STOP_VERB = ['كان', 'يكون', 'صار', 'أصبح', 'ظل', 'بات', 'ليس', 'عاد', 'أضحى', 'مازال', 'لايزال'];

  function isDefinite(w) { return /^ال/.test(w) || DEM.indexOf(w) >= 0 || PRON.indexOf(w) >= 0; }

  function verbScore(w) {
    var s = 0;
    if (STOP_VERB.indexOf(w) >= 0) return 9;
    if (/^(ي|ت|أ|ن)[\u0621-\u064A]{2,}$/.test(w)) s += 3;
    if (/(ت|تم|وا|نا)$/.test(w) && w.length > 3) s += 2;
    if (/^(است|ان|افت|ات|ت)[\u0621-\u064A]{2,}$/.test(w)) s += 1;
    if (isDefinite(w)) s -= 4;
    if (HURUF_JAR.indexOf(w) >= 0 || HURUF_NASB.indexOf(w) >= 0) s -= 6;
    return s;
  }

  function isVerb(w) { return verbScore(w) >= 3; }

  function splitSentences(text) {
    var out = [], buf = '', i, ch, txt = String(text);
    for (i = 0; i < txt.length; i++) {
      ch = txt.charAt(i); buf += ch;
      if (ch === '.' || ch === '!' || ch === '?' || ch === '\u061F' || ch === '\u061B' || ch === '\n') {
        if (ch === '.' && /[0-9]/.test(txt.charAt(i - 1)) && /[0-9]/.test(txt.charAt(i + 1))) continue;
        if (ch === '.' && /https?:\/\/\S*$/.test(buf)) continue;
        out.push(buf); buf = '';
      } else if (ch === '\u060C' && buf.length > 90) { out.push(buf); buf = ''; }
    }
    if (buf.trim()) out.push(buf);
    return out.filter(function (s) { return s.trim().length > 1; });
  }

  function parseSentence(sentence) {
    var raw = String(sentence).trim();
    var words = raw.split(/\s+/).map(bare).filter(Boolean);
    if (!words.length) return null;
    var core = words.filter(function (w) { return !/^[.,!?;:\u060C\u061B\u061F\u00AB\u00BB"']+$/.test(w); });
    var first = core[0] || '';
    var type = isVerb(first) ? '\u0641\u0639\u0644\u064a\u0629' : '\u0627\u0633\u0645\u064a\u0629';
    var roles = [], i, w, prevRole = null, sawVerb = false, sawSubject = false, jarOpen = false;
    for (i = 0; i < core.length; i++) {
      w = core[i];
      var r = { w: w, type: '\u0627\u0633\u0645', role: '', i3rab: '', case: '' };
      if (HURUF_JAR.indexOf(w) >= 0) { r.type = '\u062d\u0631\u0641'; r.role = '\u062d\u0631\u0641 \u062c\u0631'; r.i3rab = '\u062d\u0631\u0641 \u062c\u0631 \u0648\u0645\u062c\u0631\u0648\u0631'; jarOpen = true; }
      else if (HURUF_NASB.indexOf(w) >= 0) { r.type = '\u062d\u0631\u0641'; r.role = '\u062d\u0631\u0641 \u0646\u0627\u0633\u062e'; r.i3rab = '\u062d\u0631\u0641 \u0645\u0634\u0628\u0647 \u0628\u0627\u0644\u0641\u0639\u0644'; }
      else if (NEG.indexOf(w) >= 0) { r.type = '\u062d\u0631\u0641'; r.role = '\u0623\u062f\u0627\u0629 \u0646\u0641\u064a'; r.i3rab = '\u062d\u0631\u0641 \u0646\u0641\u064a'; }
      else if (HURUF_ATF.indexOf(w) >= 0) { r.type = '\u062d\u0631\u0641'; r.role = '\u062d\u0631\u0641 \u0639\u0637\u0641'; r.i3rab = '\u062d\u0631\u0641 \u0639\u0637\u0641'; }
      else if (isVerb(w)) {
        r.type = '\u0641\u0639\u0644';
        if (sawSubject) { r.role = '\u0641\u0639\u0644'; r.i3rab = '\u0641\u0639\u0644 \u0645\u0636\u0627\u0631\u0639 \u0645\u0631\u0641\u0648\u0639'; }
        else { r.role = '\u0641\u0639\u0644'; r.i3rab = '\u0641\u0639\u0644 \u0645\u0627\u0636\u064d \u0645\u0628\u0646\u064a \u0639\u0644\u0649 \u0627\u0644\u0641\u062a\u062d'; }
        sawVerb = true;
      }
      else if (jarOpen) { r.role = '\u0627\u0633\u0645 \u0645\u062c\u0631\u0648\u0631'; r.case = '\u0645\u062c\u0631\u0648\u0631'; r.i3rab = '\u0627\u0633\u0645 \u0645\u062c\u0631\u0648\u0631 \u0648\u0639\u0644\u0627\u0645\u0629 \u062c\u0631\u0647 \u0627\u0644\u0643\u0633\u0631\u0629'; jarOpen = false; }
      else if (DEM.indexOf(w) >= 0) { r.role = '\u0645\u0628\u062a\u062f\u0623'; r.case = '\u0645\u0631\u0641\u0648\u0639'; r.i3rab = '\u0627\u0633\u0645 \u0625\u0634\u0627\u0631\u0629 \u0641\u064a \u0645\u062d\u0644 \u0631\u0641\u0639 \u0645\u0628\u062a\u062f\u0623'; }
      else if (sawVerb && !sawSubject && !isDefinite(w)) { r.role = '\u0641\u0627\u0639\u0644'; r.case = '\u0645\u0631\u0641\u0648\u0639'; r.i3rab = '\u0641\u0627\u0639\u0644 \u0645\u0631\u0641\u0648\u0639'; sawSubject = true; }
      else if (sawVerb && !sawSubject) { r.role = '\u0641\u0627\u0639\u0644'; r.case = '\u0645\u0631\u0641\u0648\u0639'; r.i3rab = '\u0641\u0627\u0639\u0644 \u0645\u0631\u0641\u0648\u0639'; sawSubject = true; }
      else if (sawVerb && sawSubject) { r.role = '\u0645\u0641\u0639\u0648\u0644 \u0628\u0647'; r.case = '\u0645\u0646\u0635\u0648\u0628'; r.i3rab = '\u0645\u0641\u0639\u0648\u0644 \u0628\u0647 \u0645\u0646\u0635\u0648\u0628'; }
      else if (!sawVerb && i === 0) { r.role = '\u0645\u0628\u062a\u062f\u0623'; r.case = '\u0645\u0631\u0641\u0648\u0639'; r.i3rab = '\u0645\u0628\u062a\u062f\u0623 \u0645\u0631\u0641\u0648\u0639'; }
      else if (!sawVerb && i === 1) { r.role = '\u062e\u0628\u0631'; r.case = '\u0645\u0631\u0641\u0648\u0639'; r.i3rab = '\u062e\u0628\u0631 \u0645\u0631\u0641\u0648\u0639'; }
      else if (!sawVerb) { r.role = '\u0635\u0641\u0629'; r.case = '\u0645\u0631\u0641\u0648\u0639'; r.i3rab = '\u0635\u0641\u0629 \u0648\u0646\u0639\u062a'; }
      else { r.role = '\u0645\u062a\u0645\u0645'; r.i3rab = '\u0645\u062a\u0645\u0645 \u0644\u0644\u062c\u0645\u0644\u0629'; }
      roles.push(r);
    }
    return { sentence: raw, type: type, count: roles.length, words: roles, targetOrder: type === '\u0641\u0639\u0644\u064a\u0629' ? 'VSO' : 'SVO' };
  }

  function parse(text) {
    var sents = splitSentences(text), out = [], i;
    for (i = 0; i < sents.length; i++) { var p = parseSentence(sents[i]); if (p) out.push(p); }
    return { sentences: out, count: out.length };
  }

  function i3rabText(p) {
    if (!p) return '';
    return p.words.map(function (r) { return r.w + ' : ' + r.role + (r.i3rab ? ' (' + r.i3rab + ')' : ''); }).join(' \u2022 ');
  }


  /* ===== English grammar engine ===== */
  var EN_ART = ['the', 'a', 'an'];
  var EN_PREP = ['in', 'on', 'at', 'by', 'for', 'with', 'from', 'to', 'of', 'about', 'into', 'over', 'under', 'between', 'after', 'before', 'during', 'without', 'through', 'against', 'among', 'across', 'near', 'upon'];
  var EN_PRON = ['i', 'you', 'he', 'she', 'it', 'we', 'they', 'me', 'him', 'her', 'us', 'them', 'this', 'that', 'these', 'those', 'who', 'which', 'what'];
  var EN_AUX = ['is', 'are', 'was', 'were', 'am', 'be', 'been', 'being', 'do', 'does', 'did', 'have', 'has', 'had', 'will', 'would', 'can', 'could', 'shall', 'should', 'may', 'might', 'must'];
  var EN_CONJ = ['and', 'or', 'but', 'so', 'because', 'although', 'while', 'if', 'unless', 'then', 'however', 'therefore', 'yet', 'nor'];
  var EN_ADV = ['not', 'very', 'also', 'too', 'just', 'still', 'already', 'always', 'never', 'often', 'sometimes', 'usually', 'again', 'now', 'today', 'tomorrow', 'yesterday', 'here', 'there', 'quickly', 'slowly', 'well', 'only', 'even', 'almost', 'quite', 'rather', 'never'];
  var EN_VERB_LEX = { go: 1, went: 1, come: 1, came: 1, see: 1, saw: 1, look: 1, make: 1, made: 1, take: 1, took: 1, give: 1, gave: 1, get: 1, got: 1, say: 1, said: 1, tell: 1, told: 1, ask: 1, asked: 1, read: 1, write: 1, wrote: 1, learn: 1, teach: 1, taught: 1, study: 1, know: 1, knew: 1, think: 1, thought: 1, want: 1, need: 1, like: 1, love: 1, use: 1, used: 1, work: 1, works: 1, worked: 1, play: 1, eat: 1, ate: 1, drink: 1, drank: 1, sleep: 1, run: 1, ran: 1, walk: 1, buy: 1, bought: 1, sell: 1, sold: 1, open: 1, close: 1, start: 1, stop: 1, help: 1, find: 1, found: 1, build: 1, built: 1, send: 1, sent: 1, store: 1, stores: 1, stored: 1, return: 1, returns: 1, provide: 1, provides: 1, form: 1, forms: 1, become: 1, became: 1, remain: 1, include: 1, includes: 1, cover: 1, covers: 1, represent: 1, represents: 1, announce: 1, announced: 1, explain: 1, explained: 1, add: 1, added: 1, rise: 1, rose: 1, fall: 1, fell: 1, grow: 1, grew: 1, reach: 1, reached: 1, extend: 1, extended: 1, change: 1, changed: 1, separate: 1, separated: 1, practice: 1, practiced: 1, live: 1, lived: 1, die: 1, died: 1, begin: 1, began: 1, continue: 1, continued: 1, allow: 1, allows: 1, require: 1, requires: 1, contain: 1, contains: 1, produce: 1, produces: 1, create: 1, creates: 1, develop: 1, developed: 1, increase: 1, decreased: 1, reduce: 1, reduced: 1, support: 1, supports: 1, manage: 1, manages: 1, process: 1, processes: 1, compute: 1, computes: 1 };

  function enIsVerb(w) {
    if (EN_VERB_LEX[w]) return true;
    if (EN_AUX.indexOf(w) >= 0) return true;
    if (/^[a-z]+(ed|ing)$/.test(w) && w.length > 4) return true;
    if (/^[a-z]{3,}s$/.test(w) && EN_VERB_LEX[w.slice(0, -1)]) return true;
    return false;
  }

  function enTense(words) {
    var j;
    for (j = 0; j < words.length; j++) {
      if (words[j] === 'will' || words[j] === 'shall') return '\u0645\u0633\u062a\u0642\u0628\u0644';
      if (words[j] === 'was' || words[j] === 'were' || words[j] === 'did' || /ed$/.test(words[j])) return '\u0645\u0627\u0636\u064a';
      if (words[j] === 'is' || words[j] === 'are' || words[j] === 'does') return '\u0645\u0636\u0627\u0631\u0639';
    }
    return '\u0645\u0636\u0627\u0631\u0639';
  }

  function parseEnglish(sentence) {
    var raw = String(sentence).trim();
    var words = raw.split(/\s+/).map(function (w) { return w.replace(/^[^\w']+|[^\w']+$/g, '').toLowerCase(); }).filter(Boolean);
    if (!words.length) return null;
    var roles = [], i, w, sawVerb = false, sawSubject = false, prepOpen = false;
    for (i = 0; i < words.length; i++) {
      w = words[i];
      var r = { w: w, type: 'noun', role: '', i3rab: '', case: '' };
      if (EN_ART.indexOf(w) >= 0) { r.type = 'article'; r.role = 'article'; r.i3rab = 'the definite article belongs to the noun after it'; }
      else if (EN_PREP.indexOf(w) >= 0) { r.type = 'preposition'; r.role = 'preposition'; r.i3rab = 'starts a prepositional phrase'; prepOpen = true; }
      else if (EN_CONJ.indexOf(w) >= 0) { r.type = 'conjunction'; r.role = 'conjunction'; r.i3rab = 'joins two clauses'; }
      else if (EN_AUX.indexOf(w) >= 0) { r.type = 'verb'; r.role = 'auxiliary'; r.i3rab = 'carries tense and negation'; }
      else if (EN_ADV.indexOf(w) >= 0 || /ly$/.test(w)) { r.type = 'adverb'; r.role = 'adverb'; r.i3rab = 'modifies the verb or the adjective'; }
      else if (enIsVerb(w) && !sawVerb) { r.type = 'verb'; r.role = 'verb'; r.i3rab = 'the main verb'; sawVerb = true; }
      else if (prepOpen) { r.type = 'noun'; r.role = 'object of preposition'; r.case = 'genitive in Arabic'; r.i3rab = 'becomes \u0627\u0633\u0645 \u0645\u062c\u0631\u0648\u0631 in Arabic'; prepOpen = false; }
      else if (!sawSubject && (EN_PRON.indexOf(w) >= 0 || i === 0 || i === 1)) { r.type = 'noun'; r.role = 'subject'; r.case = 'nominative'; r.i3rab = 'becomes \u0641\u0627\u0639\u0644 or \u0645\u0628\u062a\u062f\u0623 in Arabic'; sawSubject = true; }
      else if (EN_ART.indexOf(w) >= 0) { r.type = 'article'; r.role = 'article'; }
      else if (sawVerb) { r.type = 'noun'; r.role = 'object'; r.case = 'accusative in Arabic'; r.i3rab = 'becomes \u0645\u0641\u0639\u0648\u0644 \u0628\u0647 in Arabic'; }
      else { r.type = 'noun'; r.role = 'modifier'; r.i3rab = 'qualifies the noun before it'; }
      roles.push(r);
    }
    return { sentence: raw, lang: 'en', type: sawVerb ? 'verbal' : 'nominal', tense: enTense(words), count: roles.length, words: roles, targetOrder: 'VSO' };
  }

  function toArabicOrder(p) {
    if (!p || p.lang !== 'en') return null;
    var subj = [], verb = [], rest = [], i, r;
    for (i = 0; i < p.words.length; i++) {
      r = p.words[i];
      if (r.role === 'subject') subj.push(r.w);
      else if (r.role === 'verb' || r.role === 'auxiliary') verb.push(r.w);
      else rest.push(r.w);
    }
    if (!verb.length || !subj.length) return null;
    return verb.concat(subj, rest).join(' ');
  }

  var api = { parseEn: parseEnglish, toArabicOrder: toArabicOrder, parse: parse, parseSentence: parseSentence, splitSentences: splitSentences, i3rabText: i3rabText, isVerb: isVerb, bare: bare, version: '1.0.0' };
  g.CoreNahw = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
