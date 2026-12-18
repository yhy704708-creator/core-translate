/* Core Translate v0.2 — نواة ترجمة عربية/إنجليزية
 * تطبيع الحروف والهمزات، تجريد السوابق واللواحق، تقريب الكلمات الناقصة،
 * جدول عبارات، وتقسيم الفقرات إلى جمل. بدون اعتمادية. تعمل في المتصفح وNode.
 */
(function (global) {
  'use strict';
  var VERSION = '0.2.0';
  var cache = {};
  var dicts = {};
  var extras = {};
  var sentences = {};
  var extraLoaded = {};  // ذاكرة جمل موازية   // طبقة العامية (أولوية أعلى من القاموس العام)
  var phrases = {};
  var models = {};

  var REV = null;
  function revFunc() {
    if (REV) return REV;
    REV = {};
    for (var k in FUNC) { var v = String(FUNC[k]).toLowerCase(); if (!REV[v]) REV[v] = k; }
    return REV;
  }

  /* ---------- تطبيع عربي ---------- */
  var HARAKAT = /[\u064B-\u0652\u0670\u0640]/g;
  function stripMarks(s) { return String(s).replace(HARAKAT, ''); }
  function norm(s) {
    s = stripMarks(s).toLowerCase().trim();
    s = s.replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627');
    s = s.replace(/\u0649/g, '\u064A').replace(/\u0629/g, '\u0647');
    s = s.replace(/\u0624/g, '\u0648').replace(/\u0626/g, '\u064A');
    return s;
  }

  /* ---------- كشف اللغة ---------- */
  var STOP = {
    ar: ['في','من','على','إلى','انا','أنا','هو','هي','البيت','كيف','ما','لا','نعم','هذا','التي','الذي'],
    en: ['the','is','are','i','you','to','of','and','in','how','what','this','that','my'],
    fr: ['le','la','les','je','tu','est','et','de','des','vous','nous','dans','pour'],
    it: ['il','la','gli','io','tu','e','di','che','non','per','sono','questo']
  };
  function detectLang(text) {
    if (!text) return 'unknown';
    var t = String(text);
    if (/[\u0600-\u06FF]/.test(t)) return 'ar';
    var words = t.toLowerCase().split(/[^a-z\u00C0-\u024F]+/).filter(Boolean);
    if (!words.length) return 'unknown';
    var best = 'unknown', bestScore = 0;
    for (var lang in STOP) {
      var set = STOP[lang], s = 0;
      for (var i = 0; i < words.length; i++) if (set.indexOf(words[i]) >= 0) s++;
      if (lang === 'fr' && /[\u00E0\u00E2\u00E7\u00E9\u00E8\u00EA\u00EB\u00EE\u00EF\u00F4\u00FB\u00F9\u00FC\u00FF\u0153]/.test(t)) s += 2;
      if (lang === 'it' && /[\u00E0\u00E8\u00E9\u00EC\u00F2\u00F9]/.test(t)) s += 1;
      if (s > bestScore) { bestScore = s; best = lang; }
    }
    return bestScore > 0 ? best : 'unknown';
  }

  /* ---------- بناء القاموس والفهرس ---------- */
  function parseDict(text) {
    var map = new Map(), nmap = new Map(), size = 0;
    var lines = String(text).split('\n');
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (!line || line.charCodeAt(0) === 35) continue;
      var parts = line.indexOf('|') >= 0 ? line.split('|') : line.split('\t');
      if (parts.length < 2) continue;
      var key = parts[0].trim().toLowerCase();
      if (!key) continue;
      var vals = parts[1].split(';').map(function (s) { return s.trim(); }).filter(Boolean);
      if (!vals.length) continue;
      if (map.has(key)) map.get(key).push.apply(map.get(key), vals);
      else { map.set(key, vals); size++; }
      var nk = norm(key);
      if (!nmap.has(nk)) nmap.set(nk, key);
    }
    return { map: map, nmap: nmap, size: size };
  }

  function stripAl(phrase) {
    return phrase.split(' ').map(function (w) {
      return (w.length > 3 && w.indexOf('ال') === 0) ? w.slice(2) : w;
    }).join(' ');
  }

  function parsePhrases(text) {
    var map = new Map(), maxLen = 1;
    var lines = String(text).split('\n');
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (!line || line.charCodeAt(0) === 35) continue;
      var p = line.split('|');
      if (p.length < 2) continue;
      var src = norm(p[0]).replace(/\s+/g, ' ').trim();
      var dst = p[1].trim();
      if (!src || !dst) continue;
      map.set(src, dst);
      var sa = stripAl(src);
      if (sa !== src && !map.has(sa)) map.set(sa, dst);
      var n = src.split(' ').length;
      if (n > maxLen) maxLen = n;
    }
    return { map: map, maxLen: maxLen, size: map.size };
  }

  function readBody(resp, onProgress) {
    var total = +resp.headers.get('content-length') || 0;
    if (resp.body && onProgress && total) {
      var reader = resp.body.getReader(), chunks = [], got = 0;
      return (async function () {
        for (;;) {
          var r = await reader.read();
          if (r.done) break;
          chunks.push(r.value); got += r.value.length;
          onProgress(got / total, got, total);
        }
        var all = new Uint8Array(got), o = 0;
        for (var i = 0; i < chunks.length; i++) { all.set(chunks[i], o); o += chunks[i].length; }
        return new TextDecoder().decode(all);
      })();
    }
    return resp.text();
  }

  function loadSentences(pair, url) {
    if (sentences[pair]) return Promise.resolve(sentences[pair]);
    return fetch(url).then(function (r) { return r.text(); }).then(function (txt) {
      var map = new Map(), list = [], lines = txt.split('\n');
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        if (!line) continue;
        var cut = line.indexOf('|');
        if (cut < 0) continue;
        var k = line.slice(0, cut).trim(), v = line.slice(cut + 1).trim();
        if (!k || !v) continue;
        map.set(k, v);
        list.push({ k: k, w: k.split(' '), en: v });
      }
      var d = { map: map, list: list };
      sentences[pair] = d;
      return d;
    });
  }

  function loadExtra(pair, url) {
    if (extraLoaded[pair + '|' + url]) return Promise.resolve(extras[pair]);
    extraLoaded[pair + '|' + url] = 1;
    return fetch(url).then(function (r) { return r.text(); }).then(function (txt) {
      var d = parseDict(txt);
      if (extras[pair]) {
        d.map.forEach(function (vals, k) {
          if (extras[pair].map.has(k)) extras[pair].map.set(k, vals);
          else extras[pair].map.set(k, vals);
        });
        extras[pair].size = extras[pair].map.size;
      } else {
        extras[pair] = d;
      }
      return extras[pair];
    });
  }

  function loadDict(pair, url, onProgress) {
    if (dicts[pair]) return Promise.resolve(dicts[pair]);
    if (!cache['d:' + pair]) {
      cache['d:' + pair] = fetch(url).then(function (r) { return readBody(r, onProgress); }).then(function (buf) {
        var d = parseDict(buf); dicts[pair] = d; return d;
      });
    }
    return cache['d:' + pair];
  }

  function loadPhrases(pair, url) {
    if (phrases[pair]) return Promise.resolve(phrases[pair]);
    if (!cache['p:' + pair]) {
      cache['p:' + pair] = fetch(url).then(function (r) { return r.text(); }).then(function (buf) {
        var p = parsePhrases(buf); phrases[pair] = p; return p;
      });
    }
    return cache['p:' + pair];
  }

  /* ---------- السوابق واللواحق ---------- */
  var PRE = ['وال', 'بال', 'كال', 'فال', 'ولل', 'لل', 'ال', 'و', 'ف', 'ب', 'ل', 'ك', 'س'];
  var SUF = ['هما', 'ها', 'هم', 'كم', 'كن', 'نا', 'ني', 'ات', 'ون', 'ين', 'ان', 'ه', 'ك', 'ي', 'ا'];

  function dam1(a, b) {
    if (a === b) return true;
    var la = a.length, lb = b.length;
    if (Math.abs(la - lb) > 1) return false;
    var i = 0, j = 0, diff = 0;
    while (i < la && j < lb) {
      if (a.charAt(i) === b.charAt(j)) { i++; j++; continue; }
      if (++diff > 1) return false;
      if (la > lb) i++;
      else if (lb > la) j++;
      else { i++; j++; }
    }
    return true;
  }

  function fuzzyLookup(d, word) {
    var w = norm(word);
    if (w.length < 3) return null;
    var best = null;
    d.nmap.forEach(function (orig, key) {
      if (best) return;
      if (Math.abs(key.length - w.length) > 1) return;
      if (key.charAt(0) !== w.charAt(0) && key.charAt(0) !== w.charAt(1)) return;
      if ((String(key).length > 3 && dam1(key, w))) best = orig;
    });
    return best;
  }

  function resolve(d, word) {
    if (!d) return null;
    var k = word.toLowerCase();
    if (d.map.has(k)) return { key: k, level: 'exact' };
    var n = norm(k);
    if (d.nmap.has(n)) return { key: d.nmap.get(n), level: 'normalized' };
    var i, r;
    for (i = 0; i < PRE.length; i++) {
      var p = PRE[i];
      if (n.length > p.length + 2 && n.indexOf(p) === 0) {
        r = n.slice(p.length);
        if (d.nmap.has(r)) return { key: d.nmap.get(r), level: 'prefix' };
      }
    }
    for (i = 0; i < SUF.length; i++) {
      var s = SUF[i];
      if (n.length > s.length + 2 && n.slice(-s.length) === s) {
        r = n.slice(0, -s.length);
        if (d.nmap.has(r)) return { key: d.nmap.get(r), level: 'suffix' };
      }
    }
    for (i = 0; i < PRE.length; i++) {
      var p2 = PRE[i];
      if (n.length > p2.length + 3 && n.indexOf(p2) === 0) {
        var mid = n.slice(p2.length);
        for (var j = 0; j < SUF.length; j++) {
          var s2 = SUF[j];
          if (mid.length > s2.length + 1 && mid.slice(-s2.length) === s2) {
            r = mid.slice(0, -s2.length);
            if (d.nmap.has(r)) return { key: d.nmap.get(r), level: 'both' };
          }
        }
      }
    }
    var f = fuzzyLookup(d, n);
    if (f) return { key: f, level: 'fuzzy' };
    return null;
  }


  /* ---------- جدول الكلمات الوظيفية عالية التكرار ---------- */
  var FUNC = {
    'اللي':'that','اللّي':'that','ماخوذ':'taken','ماخوذة':'taken','حاجه':'thing','عشان':'because','علشان':'because',
    'ان':'that','أن':'that','الي':'to','إلى':'to','الى':'to','علي':'on','على':'on','في':'in','من':'from',
    'هذا':'this','هذه':'this','ذلك':'that','التي':'which','الذي':'who','الذين':'who','كان':'was','كانت':'was',
    'هو':'he','هي':'she','هم':'they','نحن':'we','انا':'I','أنا':'I','انت':'you','أنت':'you','لا':'not',
    'ما':'what','مع':'with','عن':'about','قد':'may','كل':'all','بعض':'some','لكن':'but','ثم':'then',
    'او':'or','أو':'or','بعد':'after','قبل':'before','بين':'between','حتى':'until','عندما':'when',
    'اذا':'if','إذا':'if','لان':'because','لأن':'because','ايضا':'also','أيضا':'also','جدا':'very',
    'جداا':'very','الان':'now','الآن':'now','اليوم':'today','امس':'yesterday','غدا':'tomorrow',
    'يوجد':'there is','هناك':'there','كيف':'how','لماذا':'why','اين':'where','متى':'when','هل':'do',
    'نعم':'yes','و':'and','و ':'and','او ':'or','عند':'at','منذ':'since','خلال':'during','حول':'around',
    'ضد':'against','بينما':'while','كما':'as','اي':'any','أي':'any','سوف':'will','لم':'did not',
    'لن':'will not','ليس':'is not','كانوا':'were','تكون':'be','يكون':'be','اصبح':'became','أصبح':'became'
  };

  /* ---------- الترجمة ---------- */
  var PUNCT = '.,!?;:\u060C\u061B\u061F"\'()[]\u00AB\u00BB-';
  function asciiDigits(t) {
    return String(t).replace(/[\u0660-\u0669]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0x0660 + 48); })
                     .replace(/[\u06F0-\u06F9]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0x06F0 + 48); });
  }

  var KEEP = { api: 1, http: 1, https: 1, json: 1, html: 1, css: 1, sql: 1, url: 1, pdf: 1, ai: 1, cpu: 1, gpu: 1, usb: 1, id: 1, ok: 1, wifi: 1, app: 1, cache: 0 };

  function isKeepToken(w) {
    if (KEEP[w.toLowerCase()] === 1) return true;
    if (/[0-9]/.test(w)) return true;
    if (/^[A-Z]{2,}$/.test(w)) return true;
    if (/^https?:|^www\.|@/.test(w)) return true;
    if (/^[A-Za-z]+\.[A-Za-z]{2,}$/.test(w)) return true;
    return false;
  }

  function clean(w) {
    var s = String(w).replace(/[\u064B-\u0652\u0670\u0640\u06D6-\u06ED]/g, '');
    while (s.length && PUNCT.indexOf(s.charAt(0)) >= 0) s = s.slice(1);
    while (s.length && PUNCT.indexOf(s.charAt(s.length - 1)) >= 0) s = s.slice(0, -1);
    return s;
  }

  function splitSentences(text) {
    var out = [], buf = '', i, ch;
    for (i = 0; i < text.length; i++) {
      ch = text.charAt(i);
      buf += ch;
      if (ch === '.') {
        var nxt = text.charAt(i + 1), prv = text.charAt(i - 1);
        var betweenDigits = /[0-9]/.test(prv) && /[0-9]/.test(nxt);
        if (!betweenDigits && !/https?:\/\/\S*$/.test(buf)) { out.push(buf); buf = ''; }
        continue;
      }
      if (ch === '!' || ch === '?' || ch === '\u061F' || ch === '\u061B') { out.push(buf); buf = ''; continue; }
      if (ch === '\u060C' && buf.length > 70) { out.push(buf); buf = ''; }
    }
    if (buf) out.push(buf);
    return out;
  }

  function tracePush(trace, word, chosen, cands, level) {
    if (!trace) return;
    trace.push({ w: word, out: chosen, cands: (cands || []).slice(0, 4), level: level });
  }

  var NEG_MAP = { '\u0644\u0645': "didn't", '\u0644\u0646': "won't", '\u0644\u0627': "doesn't", '\u0645\u0627': "didn't" };
  var PRON_SUF = { '\u064A': 'my', '\u0643': 'your', '\u0647': 'his', '\u0647\u0627': 'her', '\u0647\u0645': 'their', '\u0646\u0627': 'our' };

  function grammarPrep(words, d, ex) {
    var out = [], neg = null, i, w;
    for (i = 0; i < words.length; i++) {
      w = words[i];
      var bare = w.replace(/[\u064B-\u0652\u0670\u0640]/g, '');
      if (NEG_MAP[bare]) { neg = NEG_MAP[bare]; continue; }
      if (neg) {
        var base = '';
        var rex = ex ? resolve(ex, w) : null;
        if (rex) base = String((ex.map.get(rex.key) || [''])[0] || '').split(';')[0].trim();
        if (!base) { var rd = resolve(d, w); if (rd) base = String((d.map.get(rd.key) || [''])[0] || '').split(';')[0].trim(); }
        if (/^(tom|t|s|da|gallon|liberty|backgammon)$/i.test(base)) base = '';
        if (/^i\s/i.test(base)) base = base.replace(/^i\s+/i, '');
        out.push('\u0001' + neg + ' ' + (base || w));
        neg = null;
        continue;
      }
      out.push(w);
    }
    return out;
  }

  var POSS = { '\u064A': 'my', '\u0643': 'your', '\u0647': 'his', '\u0647\u0627': 'her', '\u0647\u0645': 'their', '\u0646\u0627': 'our', '\u0643\u0645': 'your' };

  function possessive(w, d, ex) {
    var suf = ['\u0647\u0645', '\u0643\u0645', '\u0647\u0627', '\u0646\u0627', '\u0643', '\u0647', '\u064A'], i, stem, r, g;
    for (i = 0; i < suf.length; i++) {
      if (w.length > suf[i].length + 2 && w.slice(-suf[i].length) === suf[i]) {
        stem = w.slice(0, -suf[i].length);
        r = (ex ? resolve(ex, stem) : null) || resolve(d, stem);
        if (r) {
          g = (ex && ex.map.get(r.key)) || (d.map.get(r.key) || []);
          g = String((g[0] || '')).split(';')[0].trim();
          g = g.replace(/^(the|a|an)\s+/i, '');
          if (g) return POSS[suf[i]] + ' ' + g;
        }
      }
    }
    return null;
  }

  function translateSentence(d, ph, sentence, ex, isAr, trace) {
    if (!d || !d.map) d = { map: new Map(), list: [] };
    var toks = sentence.split(/(\s+)/);
    var words = [], i;
    for (i = 0; i < toks.length; i++) if (toks[i].trim()) words.push(toks[i]);
    words = grammarPrep(words, d, ex);
    var PAST1 = /^(ذهب|رحت|جيت|قلت|شفت|عرفت|فهمت|خلصت|عملت|كتبت|قرات|اكلت|شربت|لعبت|درست|سافرت|وصلت|رجعت|بدات|انتهيت|حاولت|سالت|رديت|اشتريت)(ت|)$/;
    if (words.length && PAST1.test(clean(words[0]).replace(/[\u064B-\u0652]/g, ''))) words.unshift('\u0623\u0646\u0627');
    var out = [], covered = 0, unknown = [], suggestions = {}, levels = {};

    for (i = 0; i < words.length; i++) {
      var raw = words[i];
      if (raw.charAt(0) === '\u0001') { out.push(raw.slice(1)); covered++; continue; }
      var w = clean(raw).toLowerCase();
      if (!w) { out.push(raw); continue; }
      if (isKeepToken(raw)) { out.push(raw); covered++; continue; }
      if (isAr && (w === 'is' || w === 'are' || w === 'am')) { continue; }
      var matched = false;
      if (ph && ph.map.size) {
        for (var n = Math.min(ph.maxLen, words.length - i); n >= 2; n--) {
          var parts = [];
          for (var q = 0; q < n; q++) parts.push(clean(words[i + q]));
          var key = norm(parts.join(' '));
          if (!ph.map.has(key)) { var k2 = stripAl(key); if (ph.map.has(k2)) key = k2; }
          if (!ph.map.has(key)) { var k3 = key.replace(/^و/, ''); if (ph.map.has(k3)) key = k3; }
          if (!ph.map.has(key)) { var k4 = stripAl(key).replace(/^و/, ''); if (ph.map.has(k4)) key = k4; }
          if (ph.map.has(key)) {
            var pv = String(ph.map.get(key)).split(';')[0].trim();
            out.push(pv);
            tracePush(trace, parts.join(' '), pv, String(ph.map.get(key)).split(';'), 'phrase');
            covered += n; i += n - 1; matched = true;
            levels.phrase = (levels.phrase || 0) + n;
            break;
          }
        }
      }
      if (matched) continue;
      if (ex) {
        var r0 = resolve(ex, w);
        if (!r0 && /^و/.test(w) && w.length > 2) r0 = resolve(ex, w.slice(1));
        if (r0) {
          var c0 = ex.map.get(r0.key) || [];
          out.push(c0[0] || w);
          tracePush(trace, raw, c0[0] || w, c0, 'colloquial');
          covered++;
          levels.colloquial = (levels.colloquial || 0) + 1;
          if (c0.length > 1) suggestions[raw] = c0.slice(0, 3);
          continue;
        }
      }
      if (isAr && revFunc()[w]) { out.push(revFunc()[w]); covered++; levels.func = (levels.func || 0) + 1; continue; }
      if (FUNC[w] && !(ph && ph.map.has(w))) {
        out.push(FUNC[w]);
        covered++;
        levels.func = (levels.func || 0) + 1;
        continue;
      }
      var res = resolve(d, w);
      if (res) {
        var cc = d.map.get(res.key) || [];
        var pickc = cc[0] || w;
        var nrn = (typeof Neuron !== 'undefined' && Neuron.state && Neuron.state.ready) ? Neuron.choose(cc, { prev: out.length ? String(out[out.length - 1]).split(/\s+/).pop() : '', levelPrior: 0.5 }) : null;
        if (nrn && nrn.pick) pickc = nrn.pick;
        tracePush(trace, raw, pickc, cc, res.level);
        if (nrn && trace && trace.length) { trace[trace.length - 1].p = nrn.all; }
      }
      if (res) {
        var cands = d.map.get(res.key) || [];
        out.push(typeof pickc !== 'undefined' && pickc ? pickc : (cands[0] || w));
        covered++;
        levels[res.level] = (levels[res.level] || 0) + 1;
        if (res.level === 'fuzzy') suggestions[raw] = [res.key].concat(cands.slice(0, 3));
        else if (cands.length > 1) suggestions[raw] = cands.slice(0, 3);
      } else {
        out.push(raw);
        unknown.push(raw);
      }
    }
    return { text: out.join(' '), words: words.length, covered: covered, unknown: unknown, suggestions: suggestions, levels: levels };
  }

  function translate(text, opts) {
    opts = opts || {};
    var src = asciiDigits(String(text == null ? '' : text));
    var from = opts.from || detectLang(src);
    var to = opts.to;
    if (!to) return { error: 'target language required', detected: from };
    var pair = from + '>' + to;
    var d = dicts[pair] || dicts['ar>en'] || dicts['en>ar'] || { map: new Map(), list: [] };
    var ph = phrases[pair] || null;
    var sm = sentences[pair] || null;
    var ex = extras[pair] || null;
    var trace = [];
    var parts = [], totWords = 0, totCov = 0, unknown = [], suggestions = {}, levels = {};
    var lines = src.split('\n');
    for (var l = 0; l < lines.length; l++) {
      if (!lines[l].trim()) { parts.push(''); continue; }
      var sents = splitSentences(lines[l]), outS = [];
      for (var s = 0; s < sents.length; s++) {
        var smHit = null;
        if (sm && sm.map.size) {
          var sk = norm(sents[s]);
          smHit = sm.map.get(sk) || null;
          if (!smHit) {
            var sw = sk.split(' ');
            if (sw.length >= 3) {
              var best = 0, bestEn = null, seen = {};
              for (var a1 = 0; a1 < sw.length; a1++) seen[sw[a1]] = 1;
              for (var si = 0; si < sm.list.length; si++) {
                var it = sm.list[si];
                if (Math.abs(it.w.length - sw.length) > 3) continue;
                var inter = 0;
                for (var a2 = 0; a2 < it.w.length; a2++) if (seen[it.w[a2]]) inter++;
                var jac = inter / (sw.length + it.w.length - inter);
                if (jac > best) { best = jac; bestEn = it.en; }
              }
              if (best >= 0.8) smHit = bestEn;
            }
          }
        }
        if (smHit) {
          outS.push(smHit);
          var wn = sents[s].split(/\s+/).filter(Boolean).length;
          totWords += wn; totCov += wn;
          levels.sentence = (levels.sentence || 0) + wn;
          continue;
        }
        var r = translateSentence(d, ph, sents[s], ex, to === 'ar', opts.explain ? trace : null);
        outS.push(r.text.trim());
        totWords += r.words; totCov += r.covered;
        unknown = unknown.concat(r.unknown);
        for (var k in r.suggestions) suggestions[k] = r.suggestions[k];
        for (var lv in r.levels) levels[lv] = (levels[lv] || 0) + r.levels[lv];
      }
      parts.push(outS.join(' '));
    }

    var modelOut = null;
    var m = models[pair];
    if (m && typeof m.translate === 'function') { try { modelOut = m.translate(src); } catch (e) { modelOut = null; } }
    function arabicPolish(t) {
      var ADJ = ['\u062c\u062f\u064a\u062f','\u0642\u062f\u064a\u0645','\u0643\u0628\u064a\u0631','\u0635\u063a\u064a\u0631','\u062c\u0645\u064a\u0644','\u0645\u0647\u0645','\u0645\u062d\u0644\u064a\u0629','\u0645\u062d\u0644\u064a','\u0627\u0644\u0633\u0627\u0628\u0642\u0629','\u0627\u0644\u0645\u0637\u0644\u0648\u0628\u0629','\u0627\u0644\u0627\u062d\u062a\u064a\u0627\u0637\u064a','\u0627\u0644\u0623\u0633\u0627\u0633\u064a','\u0627\u0644\u0645\u062e\u0632\u0646\u0629','\u0645\u0624\u0642\u062a\u0627\u064b','\u0645\u0624\u0642\u062a\u0629','\u0628\u0633\u064a\u0637','\u0645\u0639\u0642\u062f'];
      var out = String(t).split(/\s+/), i, w, nx;
      for (i = 0; i < out.length - 1; i++) {
        if (ADJ.indexOf(out[i]) >= 0 && out[i + 1] && out[i + 1].length > 1 && ADJ.indexOf(out[i + 1]) < 0) {
          w = out[i]; out[i] = out[i + 1]; out[i + 1] = w;
        }
      }
      for (i = 0; i < out.length - 1; i++) {
        w = out[i]; nx = out[i + 1];
        if ((w.slice(-1) === '\u0629' || w.slice(-1) === '\u0647') && ADJ.indexOf(nx) >= 0 && nx.slice(-1) !== '\u0629' && nx.slice(-1) !== '\u064B' && nx.slice(-1) !== '\u064C') out[i + 1] = nx + '\u0629';
      }
      var res = out.filter(function (x) { return x !== '\u0648\u0627\u062d\u062f'; }).join(' ');
      return res.replace(/\u0627\u0644\s+(?=[\u0621-\u064A])/g, '\u0627\u0644').replace(/\u0627\u0644\u0627\u0644/g, '\u0627\u0644').replace(/\s{2,}/g, ' ').trim();
    }
    var ADJ = /\b(big|small|good|bad|new|old|beautiful|easy|hard|fast|slow|important|ready|busy|free)\b/g;
    if (to === 'ar') parts = parts.map(arabicPolish);
    var outText = parts.join('\n').replace(/\s+([.,!?;:\u060C\u061B\u061F])/g, '$1')
      .replace(/\bi\b/g, 'I')
      .replace(/\bI m\b/g, 'I am')
      .replace(/^(didn't|doesn't|won't)\b/, 'I $1')
      .replace(/\b(didn't|doesn't|don't|won't) (\w+)s\b/g, '$1 $2')
      .replace(/\b(didn't|doesn't|don't) (went|ate|saw|took|gave|made|said|told|came|got|knew|thought|found|bought|brought|wrote|read|spoke|ran|sat|stood|left)\b/g, function (m0, aux, v) {
        var base = { went: 'go', ate: 'eat', saw: 'see', took: 'take', gave: 'give', made: 'make', said: 'say', told: 'tell', came: 'come', got: 'get', knew: 'know', thought: 'think', found: 'find', bought: 'buy', brought: 'bring', wrote: 'write', read: 'read', spoke: 'speak', ran: 'run', sat: 'sit', stood: 'stand', left: 'leave' };
        return aux + ' ' + (base[v] || v);
      })
      .replace(/\bthe (\w+) (big|small|good|bad|new|old|beautiful|easy|hard|fast|slow|important|ready|busy|free)\b(?!\s+is)/g, 'the $1 is $2')
      .replace(/(^|[.!?\u061F]\s+)([a-z])/g, function (m, a, b) { return a + b.toUpperCase();
    if (to === 'ar') outText = arabicPolish(outText); });

    return {
      text: modelOut || outText,
      literal: outText,
      model: modelOut,
      from: from, to: to,
      trace: trace,
      stats: {
        words: totWords,
        covered: totCov,
        coverage: totWords ? Math.round(totCov / totWords * 100) : 0,
        chars: src.length,
        sentences: parts.length,
        unknown: unknown.slice(0, 20),
        suggestions: suggestions,
        levels: levels,
        phrases: ph ? ph.size : 0,
        dictionary: d ? d.size : 0
      },
      version: VERSION
    };
  }

  function suggest(word, pair) {
    var d = dicts[pair || 'ar>en'];
    if (!d) return [];
    var res = resolve(d, word);
    if (!res) return [];
    return (d.map.get(res.key) || []).slice(0, 3).concat([res.key]);
  }

  function attachModel(pair, model) { models[pair] = model; return true; }
  function hasDict(pair) { return !!dicts[pair]; }
  function hasModel(pair) { return !!models[pair]; }
  function supported() { return Object.keys(dicts); }

  global.CoreTranslate = {
    version: VERSION,
    detectLang: detectLang,
    normalize: norm,
    parseDict: parseDict,
    parsePhrases: parsePhrases,
    loadDict: loadDict,
    loadExtra: loadExtra,
    loadSentences: loadSentences,
    loadPhrases: loadPhrases,
    translate: translate,
    suggest: suggest,
    attachModel: attachModel,
    hasDict: hasDict,
    hasModel: hasModel,
    supported: supported
  };
})(typeof window !== 'undefined' ? window : globalThis);
