/* Core Translate v0.2 — نواة ترجمة عربية/إنجليزية
 * تطبيع الحروف والهمزات، تجريد السوابق واللواحق، تقريب الكلمات الناقصة،
 * جدول عبارات، وتقسيم الفقرات إلى جمل. بدون اعتمادية. تعمل في المتصفح وNode.
 */
(function (global) {
  'use strict';
  var VERSION = '5.0.0';
  var cache = {};
  var dicts = {};
  var extras = {};
  var sentences = {};
  var extraLoaded = {};  // ذاكرة جمل موازية   // طبقة العامية (أولوية أعلى من القاموس العام)
  var phrases = {};
  var models = {};

  var REV = null;


  var CONTEXT_PICK = {
    'wrote letter': '\u0631\u0633\u0627\u0644\u0629', 'write letter': '\u0631\u0633\u0627\u0644\u0629',
    'send letter': '\u0631\u0633\u0627\u0644\u0629', 'read letter': '\u0631\u0633\u0627\u0644\u0629',
    'set table': '\u0627\u0644\u0637\u0627\u0648\u0644\u0629', 'set password': '\u0643\u0644\u0645\u0629 \u0645\u0631\u0648\u0631',
    'set date': '\u0645\u0648\u0639\u062f\u0627\u064b', 'set price': '\u0627\u0644\u0633\u0639\u0631',
    'run company': '\u064a\u062f\u064a\u0631 \u0634\u0631\u0643\u0629', 'runs company': '\u064a\u062f\u064a\u0631 \u0634\u0631\u0643\u0629',
    'made decision': '\u0642\u0631\u0627\u0631\u0627\u064b', 'take decision': '\u0642\u0631\u0627\u0631\u0627\u064b',
    'heavy rain': '\u0623\u0645\u0637\u0627\u0631 \u063a\u0632\u064a\u0631\u0629', 'strong wind': '\u0631\u064a\u0627\u062d \u0634\u062f\u064a\u062f\u0629',
    'high price': '\u0633\u0639\u0631 \u0645\u0631\u062a\u0641\u0639', 'low price': '\u0633\u0639\u0631 \u0645\u0646\u062e\u0641\u0636'
  };

  var EN_FUNC = {
    'to': '\u0625\u0644\u0649', 'in': '\u0641\u064a', 'on': '\u0639\u0644\u0649', 'at': '\u0639\u0646\u062f',
    'from': '\u0645\u0646', 'with': '\u0645\u0639', 'about': '\u0639\u0646', 'of': '\u0645\u0646',
    'this': '\u0647\u0630\u0627', 'that': '\u0630\u0644\u0643', 'these': '\u0647\u0630\u0647', 'those': '\u0623\u0648\u0644\u0626\u0643',
    'which': '\u0627\u0644\u062a\u064a', 'who': '\u0627\u0644\u0630\u064a', 'whom': '\u0627\u0644\u0630\u064a',
    'was': '\u0643\u0627\u0646', 'were': '\u0643\u0627\u0646\u0648\u0627', 'be': '\u064a\u0643\u0648\u0646', 'been': '\u0643\u0627\u0646',
    'he': '\u0647\u0648', 'she': '\u0647\u064a', 'they': '\u0647\u0645', 'we': '\u0646\u062d\u0646',
    'i': '\u0623\u0646\u0627', 'you': '\u0623\u0646\u062a', 'not': '\u0644\u0627', 'no': '\u0644\u0627',
    'what': '\u0645\u0627', 'may': '\u0642\u062f', 'all': '\u0643\u0644', 'some': '\u0628\u0639\u0636',
    'but': '\u0644\u0643\u0646', 'then': '\u062b\u0645', 'or': '\u0623\u0648', 'and': '\u0648',
    'after': '\u0628\u0639\u062f', 'before': '\u0642\u0628\u0644', 'between': '\u0628\u064a\u0646',
    'until': '\u062d\u062a\u0649', 'when': '\u0639\u0646\u062f\u0645\u0627', 'if': '\u0625\u0630\u0627',
    'because': '\u0644\u0623\u0646', 'also': '\u0623\u064a\u0636\u0627\u064b', 'very': '\u062c\u062f\u0627\u064b',
    'now': '\u0627\u0644\u0622\u0646', 'today': '\u0627\u0644\u064a\u0648\u0645', 'yesterday': '\u0623\u0645\u0633',
    'tomorrow': '\u063a\u062f\u0627\u064b', 'there': '\u0647\u0646\u0627\u0643', 'here': '\u0647\u0646\u0627',
    'how': '\u0643\u064a\u0641', 'why': '\u0644\u0645\u0627\u0630\u0627', 'where': '\u0623\u064a\u0646',
    'do': '\u0647\u0644', 'yes': '\u0646\u0639\u0645', 'since': '\u0645\u0646\u0630', 'during': '\u062e\u0644\u0627\u0644',
    'around': '\u062d\u0648\u0644', 'against': '\u0636\u062f', 'while': '\u0628\u064a\u0646\u0645\u0627',
    'as': '\u0643\u0645\u0627', 'any': '\u0623\u064a', 'will': '\u0633\u0648\u0641', 'can': '\u064a\u0645\u0643\u0646',
    'should': '\u064a\u062c\u0628', 'must': '\u064a\u062c\u0628', 'more': '\u0623\u0643\u062b\u0631', 'most': '\u0645\u0639\u0638\u0645',
    'very much': '\u062c\u062f\u0627\u064b', 'both': '\u0643\u0644\u0627', 'each': '\u0643\u0644', 'every': '\u0643\u0644',
    'other': '\u0622\u062e\u0631', 'another': '\u0622\u062e\u0631', 'same': '\u0646\u0641\u0633', 'such': '\u0645\u062b\u0644',
    'own': '\u0627\u0644\u062e\u0627\u0635', 'only': '\u0641\u0642\u0637', 'just': '\u0641\u0642\u0637', 'still': '\u0644\u0627 \u064a\u0632\u0627\u0644',
    'already': '\u0628\u0627\u0644\u0641\u0639\u0644', 'never': '\u0623\u0628\u062f\u0627\u064b', 'always': '\u062f\u0627\u0626\u0645\u0627\u064b',
    'often': '\u063a\u0627\u0644\u0628\u0627\u064b', 'sometimes': '\u0623\u062d\u064a\u0627\u0646\u0627\u064b', 'usually': '\u0639\u0627\u062f\u0629\u064b'
  };

  var POSS_AR = { 'its': '\u00d8\u0647', 'their': '\u00d8\u0647\u0645', 'our': '\u00d8\u0646\u0627', 'his': '\u00d8\u0647', 'her': '\u00d8\u0647\u0627', 'my': '\u00d8\u064a', 'your': '\u00d8\u0643' };
  var OBJ_AR = { 'him': '\u00d4\u0647', 'them': '\u00d4\u0647\u0645', 'us': '\u00d4\u0646\u0627', 'me': '\u00d4\u064a' };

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

  /* نقل صوتي تقريبي للأعلام الإنجليزية إلى الحروف العربية */
  var TR_DI = [['sh', 'ش'], ['ch', 'تش'], ['th', 'ث'], ['kh', 'خ'], ['gh', 'غ'], ['ph', 'ف'], ['ck', 'ك'],
    ['oo', 'و'], ['ee', 'ي'], ['ea', 'ي'], ['ou', 'او'], ['ow', 'او'], ['ai', 'اي'], ['ay', 'اي'], ['oa', 'و'],
    ['qu', 'كو'], ['x', 'كس']];
  var TR_ONE = { a: 'ا', b: 'ب', c: 'ك', d: 'د', e: 'ي', f: 'ف', g: 'غ', h: 'ه', i: 'ي', j: 'ج', k: 'ك',
    l: 'ل', m: 'م', n: 'ن', o: 'و', p: 'ب', q: 'ق', r: 'ر', s: 'س', t: 'ت', u: 'و', v: 'ف', w: 'و',
    y: 'ي', z: 'ز' };
  function translitEn(w) {
    var s = String(w).toLowerCase(), out = '', i = 0;
    while (i < s.length) {
      var two = s.substr(i, 2), hit = null;
      for (var k = 0; k < TR_DI.length; k++) if (TR_DI[k][0] === two) { hit = TR_DI[k][1]; break; }
      if (hit) { out += hit; i += 2; continue; }
      var ch = s.charAt(i);
      out += TR_ONE[ch] || (ch === "'" ? '' : '');
      i++;
    }
    return out.replace(/(.)\1{2,}/g, '$1$1');
  }

  var TR_AR = { 'ا': 'a', 'أ': 'a', 'إ': 'i', 'آ': 'aa', 'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'j', 'ح': 'h',
    'خ': 'kh', 'د': 'd', 'ذ': 'dh', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'd', 'ط': 't',
    'ظ': 'z', 'ع': 'a', 'غ': 'gh', 'ف': 'f', 'ق': 'q', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h',
    'و': 'w', 'ي': 'y', 'ى': 'a', 'ة': 'a', 'ء': '', 'ئ': '', 'ؤ': '', 'لا': 'la' };
  function translitAr(w) {
    var t = String(w).replace(/[\u064B-\u0652\u0670\u0640]/g, ''), out = '';
    for (var i = 0; i < t.length; i++) {
      var ch = t.charAt(i);
      out += TR_AR[ch] != null ? TR_AR[ch] : ch;
    }
    out = out.replace(/^a(?=[a-z])/, 'a');
    return out;
  }

  /* ---------- استقبال حزمة نموذج (ملف واحد في كل نداء) ---------- */
  /* يغذّي المحرك بنص ملف حزمة دون إعادة تحميل أي شيء آخر، ويقبل التغذية التدريجية. */
  function addPack(pair, kind, text) {
    var added = 0;
    if (kind === 'phrase') {
      var p = parsePhrases(text);
      if (!phrases[pair]) phrases[pair] = { map: new Map(), maxLen: 1, size: 0 };
      var tgt = phrases[pair];
      p.map.forEach(function (v, k) { if (!tgt.map.has(k)) { tgt.map.set(k, v); added++; } });
      if (p.maxLen > tgt.maxLen) tgt.maxLen = p.maxLen;
      tgt.size = tgt.map.size;
      return added;
    }
    if (kind === 'sentence') {
      if (!sentences[pair]) sentences[pair] = { map: new Map(), list: [] };
      var st = sentences[pair];
      var lines = String(text).split('\n');
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        if (!line) continue;
        var cut = line.indexOf('|');
        if (cut < 0) continue;
        var k = line.slice(0, cut).trim(), v = line.slice(cut + 1).trim();
        if (!k || !v || st.map.has(k)) continue;
        st.map.set(k, v);
        st.list.push({ k: k, w: k.split(' '), en: v });
        added++;
      }
      return added;
    }
    /* dict */
    var d = parseDict(text);
    if (!dicts[pair]) dicts[pair] = { map: new Map(), nmap: new Map(), size: 0 };
    var dd = dicts[pair];
    d.map.forEach(function (vals, k) {
      if (!dd.map.has(k)) { dd.map.set(k, vals); added++; }
    });
    d.nmap.forEach(function (k, nk) { if (!dd.nmap.has(nk)) dd.nmap.set(nk, k); });
    dd.size = dd.map.size;
    return added;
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

  var IMPERATIVE = {
    read: 'اقرأ', open: 'افتح', click: 'انقر', close: 'أغلق', write: 'اكتب', send: 'أرسل',
    call: 'اتصل', try: 'جرّب', use: 'استخدم', add: 'أضف', go: 'اذهب', stop: 'توقف',
    start: 'ابدأ', begin: 'ابدأ', choose: 'اختر', select: 'اختر', enter: 'أدخل',
    download: 'نزّل', upload: 'ارفع', install: 'ثبّت', run: 'شغّل', check: 'تحقق',
    contact: 'تواصل', visit: 'زر', buy: 'اشترِ', make: 'اصنع', keep: 'احتفظ',
    note: 'لاحظ', remember: 'تذكّر', save: 'احفظ', delete: 'احذف', copy: 'انسخ',
    paste: 'الصق', search: 'ابحث', find: 'ابحث', learn: 'تعلّم', help: 'ساعد',
    tell: 'أخبر', give: 'أعطِ', take: 'خذ', look: 'انظر', listen: 'استمع',
    watch: 'شاهد', wait: 'انتظر', follow: 'اتبع', implement: 'نفّذ', create: 'أنشئ',
    build: 'ابنِ', edit: 'عدّل', update: 'حدّث', review: 'راجع', submit: 'أرسل',
    sign: 'وقّع', pay: 'ادفع', book: 'احجز', confirm: 'أكّد', cancel: 'ألغِ',
    print: 'اطبع', share: 'شارك', load: 'حمّل', enable: 'فعّل', disable: 'عطّل',
    type: 'اكتب', tap: 'اضغط', press: 'اضغط', drag: 'اسحب',
    refresh: 'حدّث', ask: 'اسأل', answer: 'أجب', repeat: 'كرّر', explain: 'اشرح',
    show: 'اعرض', apply: 'طبّق', accept: 'اقبل', reject: 'ارفض', agree: 'وافق',
    continue: 'تابع', finish: 'أنهِ', complete: 'أكمل', play: 'شغّل', translate: 'ترجم',
    compare: 'قارن', calculate: 'احسب', fix: 'أصلح', solve: 'حلّ', plan: 'خطّط',
    prepare: 'جهّز', organize: 'نظّم', move: 'انقل', bring: 'أحضر', meet: 'قابل',
    join: 'انضم', invite: 'ادعُ', reply: 'رُدّ', respond: 'استجب', register: 'سجّل',
    install_all: 'ثبّت الكل', scroll: 'مرّر', switch: 'بدّل', turn: 'أدر'
  };

  var FUNC_STOP = { the: 1, a: 1, an: 1, of: 1, in: 1, on: 1, at: 1, to: 1, is: 1, are: 1, was: 1, were: 1, and: 1, or: 1, but: 1, not: 1, for: 1, with: 1, by: 1, as: 1, it: 1, its: 1, this: 1, that: 1, he: 1, she: 1, we: 1, you: 1, i: 1, they: 1, be: 1, do: 1, does: 1, did: 1, has: 1, have: 1, had: 1, will: 1, would: 1, can: 1, could: 1, should: 1, must: 1, from: 1, than: 1, then: 1, there: 1, here: 1, what: 1, when: 1, where: 1, why: 1, how: 1, who: 1 };

  function fuzzyLookup(d, word) {
    var w = norm(word);
    if (w.length < 4) return null;   /* الكلمات القصيرة لا تُطابق تقريبيًا: the ← they */
    if (FUNC_STOP && FUNC_STOP[w]) return null;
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

  function translateSentence(d, ph, sentence, ex, isAr, trace, ctx) {
    var AN = null, CTX = null;
    if (typeof CoreAnalyzer !== 'undefined' && typeof CoreContext !== 'undefined') {
      try {
        AN = CoreAnalyzer.analyze(sentence, isAr ? 'en' : 'ar');
        CTX = CoreContext;
      } catch (e) { AN = null; }
    }
    if (!d || !d.map) d = { map: new Map(), list: [] };
    var toks = sentence.split(/(\s+)/);
    var words = [], i;
    for (i = 0; i < toks.length; i++) if (toks[i].trim()) words.push(toks[i]);
    words = grammarPrep(words, d, ex);
    var PAST1 = /^(ذهب|رحت|جيت|قلت|شفت|عرفت|فهمت|خلصت|عملت|كتبت|قرات|اكلت|شربت|لعبت|درست|سافرت|وصلت|رجعت|بدات|انتهيت|حاولت|سالت|رديت|اشتريت)(ت|)$/;
    if (words.length && PAST1.test(clean(words[0]).replace(/[\u064B-\u0652]/g, ''))) words.unshift('\u0623\u0646\u0627');
    var out = [], covered = 0, unknown = [], suggestions = {}, levels = {};
    var outI = [];
    function pushOut(v, idx) { out.push(v); outI.push(typeof idx === 'number' ? idx : i); }


    for (i = 0; i < words.length; i++) {
      var raw = words[i];
      if (raw.charAt(0) === '\u0001') { pushOut(raw.slice(1)); covered++; continue; }
      var w = clean(raw).toLowerCase();
      /* ترقيم أو رمز فقط: ليس كلمة تُترجم، فلا يُحسب ناقصًا */
      if (!w) { pushOut(raw); covered++; levels.punct = (levels.punct || 0) + 1; continue; }
      /* صيغة الأمر: الفعل في أول الجملة بلا فاعل ظاهر */
      if (isAr && i === 0 && words.length > 1 && IMPERATIVE[w]) {
        pushOut(IMPERATIVE[w]); covered++; levels.imperative = (levels.imperative || 0) + 1;
        tracePush(trace, raw, IMPERATIVE[w], [IMPERATIVE[w]], 'imperative');
        continue;
      }
      if (isKeepToken(raw)) { pushOut(raw); covered++; continue; }
      /* الجملة الاسمية في العربية بلا فعل رابط: حُذف عن قصد فيُحسب معالَجًا */
      if (isAr && (w === 'is' || w === 'are' || w === 'am')) { covered++; levels.copula = (levels.copula || 0) + 1; continue; }
      var matched = false;
      if (typeof CoreTerm !== 'undefined') {
        var cw = [];
        for (var z = i; z < words.length; z++) cw.push(clean(words[z]));
        var tm = CoreTerm.lookup(cw, 0, isAr ? 'en' : 'ar', 6);
        if (tm && tm.len > 0) {
          pushOut(tm.value);
          covered += tm.len;
          levels[tm.locked ? 'locked' : 'term'] = (levels[tm.locked ? 'locked' : 'term'] || 0) + tm.len;
          tracePush(trace, cw.slice(0, tm.len).join(' '), tm.value, [tm.value], tm.locked ? 'locked-term' : 'term');
          i += tm.len - 1;
          continue;
        }
      }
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
            pushOut(pv);
            tracePush(trace, parts.join(' '), pv, String(ph.map.get(key)).split(';'), 'phrase');
            covered += n; i += n - 1; matched = true;
            levels.phrase = (levels.phrase || 0) + n;
            break;
          }
        }
      }
      if (matched) continue;
      if (isAr) {
        var SKIPA = { 'a': 1, 'an': 1, 'the': 1, 'some': 1, 'any': 1, 'his': 1, 'her': 1, 'its': 1, 'their': 1, 'our': 1, 'my': 1, 'your': 1 };
        var pk = i - 1;
        while (pk >= 0 && SKIPA[clean(words[pk]).toLowerCase()]) pk--;
        var prevW = pk >= 0 ? clean(words[pk]).toLowerCase() : '';
        var cpick = prevW ? CONTEXT_PICK[prevW + ' ' + w] : null;
        if (cpick) {
          if (cpick.indexOf(' ') >= 0) { while (outI.length && outI[outI.length - 1] >= pk) { out.pop(); outI.pop(); } }
          pushOut(cpick, pk); covered++;
          levels.context = (levels.context || 0) + 1;
          tracePush(trace, prevW + ' ' + raw, cpick, [cpick], 'context');
          continue;
        }
      }
      var ctxWord = w;
      if (AN && CTX && isAr && !CTX.has(w, 'ar') && /^\u0627\u0644/.test(w) && CTX.has(w.slice(2), 'ar')) ctxWord = w.slice(2);
      if (AN && CTX && !CTX.has(ctxWord, isAr ? 'en' : 'ar') && typeof CoreMorph !== 'undefined' && isAr) {
        try {
          var lem = CoreMorph.enLemma(w);
          for (var li = 0; li < lem.length; li++) { if (CTX.has(lem[li], 'en')) { ctxWord = lem[li]; break; } }
        } catch (e) { ctxWord = w; }
      }
      if (AN && CTX && CTX.has(ctxWord, isAr ? 'en' : 'ar')) {
        var cp = CTX.pick(ctxWord, AN, { lang: isAr ? 'en' : 'ar', topic: (ctx && ctx.topic) || [], domain: ctx && ctx.domain });
        if (cp && cp.hit && cp.translation) {
          pushOut(cp.translation);
          covered++;
          levels.context = (levels.context || 0) + 1;
          tracePush(trace, raw, cp.translation, [cp.translation].concat((cp.scores || []).map(function (x) { return x.out + '(' + x.score + ')'; })), 'context:' + cp.sense);
          continue;
        }
      }
      if (ex) {
        var r0 = resolve(ex, w);
        if (!r0 && /^و/.test(w) && w.length > 2) r0 = resolve(ex, w.slice(1));
        if (r0) {
          var c0 = ex.map.get(r0.key) || [];
          pushOut(c0[0] || w);
          tracePush(trace, raw, c0[0] || w, c0, 'colloquial');
          covered++;
          levels.colloquial = (levels.colloquial || 0) + 1;
          if (c0.length > 1) suggestions[raw] = c0.slice(0, 3);
          continue;
        }
      }
      if (isAr && POSS_AR[w]) { pushOut(POSS_AR[w]); covered++; levels.func = (levels.func || 0) + 1; continue; }
      if (isAr && OBJ_AR[w] && out.length) { pushOut(OBJ_AR[w]); covered++; levels.func = (levels.func || 0) + 1; continue; }
      if (isAr && EN_FUNC[w] && !(ph && ph.map.has(w))) { pushOut(EN_FUNC[w]); covered++; levels.func = (levels.func || 0) + 1; continue; }
      if (FUNC[w] && !(ph && ph.map.has(w))) {
        pushOut(FUNC[w]);
        covered++;
        levels.func = (levels.func || 0) + 1;
        continue;
      }
      if (!matched && typeof CoreMorph !== 'undefined') {
        var cands0 = isAr ? CoreMorph.enLemma(w) : CoreMorph.arCandidates(w);
        for (var mi = 0; mi < cands0.length; mi++) {
          var mc = cands0[mi];
          if (!mc) continue;
          var mr = ex ? resolve(ex, mc) : null;
          var mv = null, mlvl = 'morph';
          if (mr) mv = (ex.map.get(mr.key) || [])[0];
          if (!mv) { var md = resolve(d, mc); if (md) { mv = (d.map.get(md.key) || [])[0]; mlvl = 'morph-' + md.level; } }
          if (mv) {
            var FUNCW = { 'the': 1, 'a': 1, 'an': 1, 'of': 1, 'and': 1, 'to': 1, 'in': 1, 'on': 1, 'is': 1, 'it': 1 };
            if (FUNCW[String(mv).toLowerCase()] && w.length > 4) continue;
            pushOut(mv);
            tracePush(trace, raw, mv, [mv], mlvl);
            covered++;
            levels.morph = (levels.morph || 0) + 1;
            matched = true;
            break;
          }
        }
        if (matched) continue;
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
        pushOut(typeof pickc !== 'undefined' && pickc ? pickc : (cands[0] || w));
        covered++;
        levels[res.level] = (levels[res.level] || 0) + 1;
        if (res.level === 'fuzzy') suggestions[raw] = [res.key].concat(cands.slice(0, 3));
        else if (cands.length > 1) suggestions[raw] = cands.slice(0, 3);
      } else {
        pushOut(raw);
        var fb = extras[(isAr ? 'en>ar' : 'ar>en') + '#fb'];
        if (fb) {
          var fbr = resolve(fb, w);
          if (fbr) {
            var fbv = (fb.map.get(fbr.key) || [])[0];
            if (fbv) { out[out.length - 1] = fbv; covered++; levels.fallback = (levels.fallback || 0) + 1; tracePush(trace, raw, fbv, [fbv], 'fallback'); continue; }
          }
        }
        /* محاولة أخيرة: تقشير الترقيم ثم النقل الصوتي للأعلام اللاتينية */
        var core = String(raw).replace(/^[^A-Za-z\u0621-\u064A]+/, '').replace(/[^A-Za-z\u0621-\u064A]+$/, '');
        if (!core) { covered++; levels.punct = (levels.punct || 0) + 1; continue; }
        if (core && core !== raw) {
          var cr = resolve(d, core.toLowerCase()) || resolve(d, core);
          if (cr) {
            var cv = (d.map.get(cr.key) || [])[0];
            if (cv) { out[out.length - 1] = cv; covered++; levels.punct = (levels.punct || 0) + 1; tracePush(trace, raw, cv, [cv], 'punct'); continue; }
          }
        }
        /* عربي أصلاً (نص مصدر مختلط): يمر كما هو */
        if (isAr && /[\u0621-\u064A]/.test(core)) { covered++; levels.passthrough = (levels.passthrough || 0) + 1; continue; }
        /* عربي في اتجاه إنجليزي: جرّد التشكيل ثم ابحث، وإلا انقله صوتيًا */
        if (!isAr && /[\u0621-\u064A]/.test(core)) {
          var bare = core.replace(/[\u064B-\u0652\u0670\u0640]/g, '');
          var br = resolve(d, bare) || resolve(d, bare.replace(/^ال/, ''));
          if (br) { out[out.length - 1] = (d.map.get(br.key) || [])[0]; covered++; levels.diacritics = (levels.diacritics || 0) + 1; continue; }
          var ta = translitAr(bare);
          if (ta) { out[out.length - 1] = ta; covered++; levels.translitAr = (levels.translitAr || 0) + 1; continue; }
        }
        /* اختصارات وحروف أولى: e. / g. / c. / G. */
        if (isAr && core.length === 1 && /[A-Za-z]/.test(core)) { covered++; levels.abbr = (levels.abbr || 0) + 1; continue; }
        /* مركبات بشرطة: pre-dynastic */
        if (isAr && core.indexOf('-') > 0) {
          var segs = core.split('-'), allOk = true, segOut = [];
          for (var si = 0; si < segs.length; si++) {
            if (!segs[si]) continue;
            var sr = resolve(d, segs[si].toLowerCase());
            if (!sr) { allOk = false; break; }
            segOut.push((d.map.get(sr.key) || [])[0]);
          }
          if (allOk && segOut.length) { out[out.length - 1] = segOut.join(' '); covered++; levels.compound = (levels.compound || 0) + 1; continue; }
        }
        if (isAr && /^[A-Z]/.test(core) && core.length > 2 && !/[\u0621-\u064A]/.test(core)) {
          var tv = translitEn(core);
          if (tv) { out[out.length - 1] = tv; covered++; levels.translit = (levels.translit || 0) + 1; tracePush(trace, raw, tv, [tv], 'translit'); continue; }
        }
        unknown.push(raw);
      }
    }
    
    if (isAr) {
      var EN_ADJ = { 'new': 1, 'old': 1, 'big': 1, 'small': 1, 'long': 1, 'short': 1, 'good': 1, 'bad': 1, 'great': 1, 'important': 1, 'difficult': 1, 'easy': 1, 'fast': 1, 'slow': 1, 'strong': 1, 'weak': 1, 'rich': 1, 'poor': 1, 'happy': 1, 'sad': 1, 'beautiful': 1, 'ugly': 1, 'safe': 1, 'dangerous': 1, 'famous': 1, 'strange': 1, 'normal': 1, 'private': 1, 'public': 1, 'local': 1, 'international': 1, 'global': 1, 'national': 1, 'official': 1, 'personal': 1, 'real': 1, 'main': 1, 'major': 1, 'urban': 1, 'ancient': 1, 'modern': 1, 'traditional': 1, 'historical': 1, 'cultural': 1, 'social': 1, 'economic': 1, 'military': 1, 'religious': 1, 'scientific': 1, 'technical': 1, 'natural': 1, 'human': 1, 'political': 1, 'full': 1, 'empty': 1, 'clean': 1, 'dirty': 1, 'correct': 1, 'wrong': 1, 'clear': 1, 'simple': 1, 'complex': 1, 'useful': 1, 'necessary': 1, 'possible': 1, 'free': 1, 'available': 1, 'whole': 1, 'entire': 1, 'large': 1, 'huge': 1, 'little': 1, 'several': 1, 'many': 1, 'few': 1 };
      var STOPW = { 'the': 1, 'a': 1, 'an': 1, 'of': 1, 'in': 1, 'on': 1, 'at': 1, 'to': 1, 'from': 1, 'with': 1, 'by': 1, 'for': 1, 'and': 1, 'or': 1, 'but': 1, 'is': 1, 'are': 1, 'was': 1, 'were': 1, 'be': 1, 'been': 1, 'has': 1, 'have': 1, 'had': 1, 'will': 1, 'would': 1, 'can': 1, 'could': 1, 'should': 1, 'must': 1, 'not': 1, 'its': 1, 'their': 1, 'our': 1, 'his': 1, 'her': 1, 'my': 1, 'your': 1, 'this': 1, 'that': 1, 'these': 1, 'those': 1, 'than': 1, 'as': 1 };
      var j2;
      for (j2 = 0; j2 < out.length - 1; j2++) {
        var si = outI[j2], sn = outI[j2 + 1];
        if (typeof si !== 'number' || typeof sn !== 'number') continue;
        var sw = clean(words[si]).toLowerCase(), nw = clean(words[sn]).toLowerCase();
        if (!EN_ADJ[sw] || STOPW[nw] || EN_ADJ[nw]) continue;
        var tmp = out[j2]; out[j2] = out[j2 + 1]; out[j2 + 1] = tmp;
        var ti = outI[j2]; outI[j2] = outI[j2 + 1]; outI[j2 + 1] = ti;
        if (/\u0629$/.test(out[j2]) && !/\u0629$/.test(out[j2 + 1])) out[j2 + 1] = out[j2 + 1] + '\u0629';
        /* النعت يتبع الاسم المعرّف في التعريف: "the full guide" ← «الدليل الكامل» */
        var defNoun = (si > 0 && /^the$/i.test(clean(words[si - 1]).toLowerCase())) ||
                      /^\u0627\u0644/.test(out[j2] || '');
        if (defNoun && !/^\u0627\u0644/.test(out[j2 + 1] || '') && /[\u0600-\u06FF]/.test(out[j2 + 1] || '')) {
          out[j2 + 1] = '\u0627\u0644' + out[j2 + 1];
        }
        j2++;
      }
    }

return { text: out.join(' '), words: words.length, covered: covered, unknown: unknown, suggestions: suggestions, levels: levels };
  }

function englishPolish(t) {
      var ADJ = ['big','small','new','old','beautiful','fast','slow','easy','difficult','important','simple','complex','clear','correct','wrong','safe','dangerous','famous','strange','normal','private','public','local','global','national','official','personal','real','strong','weak','rich','poor','happy','sad','smart','long','short','modern','ancient'];
      var AUX = /^(is|are|was|were|be|been|being|am|not|and|or|but|the|a|an|very|too|so|more|most|as|than)$/i;
      var SENT = '\u0001';
      var guarded = String(t);
      var restores = [];
      if (typeof CoreTerm !== 'undefined') {
        [3, 2].forEach(function (n) {
          var re = new RegExp('\\b[A-Za-z\']+(?: [A-Za-z\']+){' + (n - 1) + '}\\b', 'g');
          guarded = guarded.replace(re, function (chunk) {
            if (!CoreTerm.isTerm(chunk, 'en')) return chunk;
            restores.push(chunk);
            return SENT + (restores.length - 1) + SENT;
          });
        });
      }
      var out = guarded.replace(/(^|\s)([A-Za-z']+) (big|small|new|old|beautiful|fast|slow|easy|difficult|important|simple|complex|clear|correct|wrong|safe|dangerous|famous|strange|normal|private|public|local|global|national|official|personal|real|strong|weak|rich|poor|happy|sad|smart|long|short|modern|ancient)\b/g, function (m0, sp, n0, a0) {
        if (AUX.test(n0)) return m0;
        return sp + a0 + ' ' + n0;
      });
      out = out.replace(new RegExp(SENT + '(\\d+)' + SENT, 'g'), function (m0, idx) { return restores[Number(idx)] || ''; });
      return out;
    }

    function englishArticles(t) {
      return String(t).replace(/(^|[.!?]\s+)([A-Za-z][A-Za-z'-]*)\b(?!\s+(is|are|was|were|and|or|but)\b)/g, function (m0, pre, w) {
        if (/^(the|a|an|I|we|you|he|she|it|they|this|that|these|those|there|here|and|or|but|to|of|in|on|at|for|with|from|by|as|not|no|yes|my|his|her|their|our|your)$/i.test(w)) return m0;
        if (w.charAt(0) !== w.charAt(0).toUpperCase()) return m0;
        return pre + (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w;
      });
    }


  var EN_TIME = ['today', 'yesterday', 'tomorrow', 'now', 'tonight', 'soon'];

  function englishReorder(en, arSrc) {
    var src = String(arSrc || '').trim().split(/\s+/).filter(Boolean);
    if (!src.length) return en;
    var first = src[0].replace(/[\u064B-\u0652\u0670\u0640]/g, '').replace(/^[^\u0621-\u064A]+|[^\u0621-\u064A]+$/g, '');
    if (!/^[\u064A\u062A\u0623\u0646][\u0621-\u064A]{2,}$/.test(first)) return en;
    if (typeof CoreTerm !== 'undefined' && src.length > 1) {
      var head2 = CoreTerm.lookup(src.map(function (x) { return x.replace(/[^\u0600-\u06FF0-9A-Za-z]/g, ''); }), 0, 'ar', 4);
      if (head2 && head2.len >= 2) return en;
    }
    if (/^(\u064A\u062C\u0628|\u064A\u0645\u0643\u0646|\u064A\u0646\u0628\u063A\u064A)$/.test(first)) return en;
    var subj = first.charAt(0) === '\u064A' ? 'He' : first.charAt(0) === '\u062A' ? 'She' : first.charAt(0) === '\u0646' ? 'We' : 'I';
    var toks = String(en).trim().split(/\s+/);
    if (toks.length < 2) return en;
    var head = toks[0].replace(/[^A-Za-z']/g, '');
    if (!head) return en;
    var tail = toks[toks.length - 1];
    var verb = toks.shift().toLowerCase();
    var PREPS = ['in', 'on', 'at', 'to', 'from', 'with', 'by', 'for', 'of', 'about', 'into', 'over', 'under', 'between', 'after', 'before', 'during', 'without', 'through'];
    var andIdx = toks.indexOf('and');
    var explicitSubject = andIdx > 0 && andIdx < 8;
    if (explicitSubject) {
      toks.splice(andIdx + 2, 0, verb);
    } else {
      var pi = -1;
      for (var q2 = 0; q2 < toks.length; q2++) { if (PREPS.indexOf(toks[q2].toLowerCase()) >= 0) { pi = q2; break; } }
      if (pi > 0) { toks.splice(pi, 0, verb); explicitSubject = true; }
      else toks.unshift(verb);
    }
    var t2 = [], moved = [], lastPunct = '';
    for (var i2 = 0; i2 < toks.length; i2++) {
      var tk = toks[i2];
      if (i2 === toks.length - 1) {
        var mp = tk.match(/[.!?,;:]+$/);
        if (mp) { lastPunct = mp[0]; tk = tk.slice(0, tk.length - mp[0].length); }
      }
      if (EN_TIME.indexOf(tk.toLowerCase()) >= 0 && i2 < 2) moved.push(tk);
      else t2.push(tk);
    }
    toks = t2.concat(moved);
    var res = (explicitSubject ? '' : subj + ' ') + toks.join(' ') + lastPunct;
    return res.charAt(0).toUpperCase() + res.slice(1);
  }


  function addEnglishCopula(en, arSrc) {
    var words = String(arSrc || '').trim().split(/\s+/).filter(Boolean);
    if (words.length < 2) return en;
    if (typeof CoreTerm !== 'undefined') {
      try {
        var head = CoreTerm.lookup(words.map(function (x) { return x.replace(/[^\u0600-\u06FF0-9A-Za-z]/g, ''); }), 0, 'ar', 4);
        if (head && head.len >= 2) {
          var tw = en.trim().split(/\s+/);
          var k = head.value.split(/\s+/).length;
          if (tw.length > k && /ing$/i.test(tw[k])) { tw.splice(k, 0, 'is'); return tw.join(' '); }
          return en;
        }
      } catch (e) {}
    }
    var first = words[0].replace(/[\u064B-\u0652\u0670\u0640]/g, '').replace(/^[^\u0621-\u064A]+|[^\u0621-\u064A]+$/g, '');
    if (!/^\u0627\u0644[\u0621-\u064A]{2,}$/.test(first)) return en;
    if (/[.!?]/.test(en.slice(0, -1))) return en;
    var toks = en.trim().split(/\s+/);
    if (toks.length < 2) return en;
    if (/^(the|a|an)$/i.test(toks[0])) return en;
    if (/\b(is|are|was|were|be|has|have|had|will|can|does|do|did)\b/i.test(toks.slice(0, 4).join(' '))) return en;
    var VERBISH = /(s|ed|ing)$/i;
    if (VERBISH.test(toks[1] || '')) return en;
    var plural = /(\u0648\u0646|\u0627\u062A|\u064A\u0646)$/.test(first);
    var cop = plural ? 'are' : 'is';
    var last = toks[toks.length - 1];
    var punct = '';
    var mp = last.match(/[.!?]+$/);
    if (mp) { punct = mp[0]; toks[toks.length - 1] = last.slice(0, last.length - mp[0].length); }
    toks.splice(1, 0, cop);
    return toks.join(' ') + punct;
  }

  function translate(text, opts) {
    opts = opts || {};
    var src = asciiDigits(String(text == null ? '' : text));
    var from = opts.from || detectLang(src);
    var to = opts.to;
    if (!to) return { error: 'target language required', detected: from };
    var pair = (to === 'ar') ? 'en>ar' : 'ar>en';
    var d = dicts[pair] || { map: new Map(), nmap: new Map(), list: [] };
    var ph = phrases[pair] || null;
    var sm = sentences[pair] || null;
    var ex = extras[pair] || null;
    var trace = [];
    var parts = [], totWords = 0, totCov = 0, unknown = [], suggestions = {}, levels = {};
    var lines = src.split('\n');
    for (var l = 0; l < lines.length; l++) {
      if (!lines[l].trim()) { parts.push(''); continue; }
      var sents = splitSentences(lines[l]), outS = [];
      var lineCtx = { topic: [] };
      if (typeof CoreAnalyzer !== 'undefined') {
        try {
          var para = CoreAnalyzer.analyzeParagraph(lines[l], to === 'ar' ? 'en' : 'ar');
          lineCtx.topic = para.topic || [];
        } catch (e) { lineCtx.topic = []; }
      }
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
                if (jac < 0.8) continue;
                if (Math.abs(it.w.length - sw.length) > 1) continue;
                var srcNeg = /(^|\s)(\u0644\u0645|\u0644\u0646|\u0644\u0627|\u0644\u064a\u0633|\u063a\u064a\u0631)(\s|$)/.test(sk);
                var memNeg = /(^|\s)(\u0644\u0645|\u0644\u0646|\u0644\u0627|\u0644\u064a\u0633|\u063a\u064a\u0631)(\s|$)/.test(it.k || '');
                if (srcNeg !== memNeg) continue;
                if (jac > best) { best = jac; bestEn = it.en; }
              }
              if (best >= 0.85) smHit = bestEn;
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
        var r = translateSentence(d, ph, sents[s], ex, to === 'ar', opts.explain ? trace : null, lineCtx);
        var tail = (String(sents[s]).match(/[.!?\u061F\u061B]+\s*$/) || [''])[0].trim();
        var txt = r.text.trim();
        if (tail && !/[.!?\u061F\u061B]\s*$/.test(txt)) txt += tail;
        if (to === 'ar') txt = arabicPolish(txt);
        else { txt = englishReorder(txt, sents[s]); txt = addEnglishCopula(txt, sents[s]); }
        outS.push(txt);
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
      var txt = String(t), segs = [], buf = '', i, ch;
      for (i = 0; i < txt.length; i++) {
        ch = txt.charAt(i); buf += ch;
        if (ch === '.' || ch === '!' || ch === '?' || ch === '\u061F' || ch === '\u061B') {
          if (ch === '.' && /[0-9]/.test(txt.charAt(i - 1)) && /[0-9]/.test(txt.charAt(i + 1))) continue;
          segs.push(buf); buf = '';
        }
      }
      if (buf.trim()) segs.push(buf);
      return segs.map(function (x) { return arabicPolishOne(x).trim(); }).filter(Boolean).join(' ').trim();
    }

    function arAgree(toks) {
      var PRON = { '\u0623\u0646\u0627': '\u0623', '\u0646\u062d\u0646': '\u0646', '\u0647\u0648': '\u064a', '\u0647\u064a': '\u062a', '\u0623\u0646\u062a': '\u062a', '\u0623\u0646\u062a\u0645': '\u062a', '\u0647\u0645': '\u064a' };
      var PAST1 = { '\u0631\u0623\u0649': '\u0631\u0623\u064a\u062a', '\u0630\u0647\u0628': '\u0630\u0647\u0628\u062a', '\u0642\u0627\u0644': '\u0642\u0644\u062a', '\u0643\u062a\u0628': '\u0643\u062a\u0628\u062a', '\u0639\u0645\u0644': '\u0639\u0645\u0644\u062a', '\u0623\u062e\u0630': '\u0623\u062e\u0630\u062a', '\u0641\u0639\u0644': '\u0641\u0639\u0644\u062a', '\u0623\u0639\u0637\u0649': '\u0623\u0639\u0637\u064a\u062a', '\u0648\u062c\u062f': '\u0648\u062c\u062f\u062a', '\u0623\u0643\u0644': '\u0623\u0643\u0644\u062a', '\u0634\u0631\u0628': '\u0634\u0631\u0628\u062a', '\u0642\u0631\u0623': '\u0642\u0631\u0623\u062a' };
      var out = [], i, w, nx;
      for (i = 0; i < toks.length; i++) {
        w = toks[i]; nx = toks[i + 1] || '';
        if (w === '\u0623\u0646\u0627' && PAST1[nx]) { out.push(PAST1[nx]); i++; continue; }
        if (w === '\u0647\u064a' && PAST1[nx]) { out.push(PAST1[nx]); i++; continue; }
        if (w === '\u0647\u0645' && PAST1[nx]) { var pv0 = PAST1[nx]; out.push((/\u062a$/.test(pv0) ? pv0.slice(0, -1) : pv0) + '\u0648\u0627'); i++; continue; }
        if (w === '\u0646\u062d\u0646' && nx === '\u0643\u0627\u0646\u0648\u0627') { out.push('\u0643\u0646\u0627'); i++; continue; }
        if (PRON[w] && nx === '\u0633\u0648\u0641' && /^[\u064A\u062A\u0623\u0646][\u0621-\u064A]{2,}$/.test(toks[i + 2] || '')) {
          out.push('\u0633' + PRON[w] + String(toks[i + 2]).slice(1)); i += 2; continue;
        }
        var MODAL = ['\u064A\u062C\u0628', '\u064A\u0645\u0643\u0646', '\u064A\u0646\u0628\u063A\u064A', '\u064A\u062D\u0628'];
        if (PRON[w] && /^[\u064A\u062A\u0623\u0646][\u0621-\u064A]{2,}$/.test(nx) && MODAL.indexOf(nx) < 0) { out.push(PRON[w] + nx.slice(1)); i++; continue; }
        if (w === '\u0648\u0627\u062d\u062f') continue;
        out.push(w);
      }
      var ADJ_SKIP = ['\u062c\u062f\u064a\u062f','\u0642\u062f\u064a\u0645','\u0643\u0628\u064a\u0631','\u0635\u063a\u064a\u0631','\u062c\u0645\u064a\u0644','\u0645\u0647\u0645','\u0633\u0631\u064a\u0639','\u0628\u0637\u064a\u0621','\u0628\u0633\u064a\u0637','\u0645\u0639\u0642\u062f','\u0635\u062d\u064a\u062d','\u062e\u0637\u0623','\u0622\u0645\u0646','\u0645\u0634\u0647\u0648\u0631','\u0645\u062d\u0644\u064a','\u0639\u0627\u0644\u0645\u064a'];
      var SKIP_HOST = ['\u0627\u0644','\u0628\u0640','\u0644\u0640','\u0643\u0640','\u0641\u064a','\u0645\u0646','\u0639\u0644\u0649','\u0639\u0646','\u0625\u0644\u0649','\u0645\u0639','\u0639\u0646\u062f','\u0644\u0627','\u0644\u064a\u0633','\u0642\u062f','\u0633\u0648\u0641','\u0648'];
      var z, jj, host;
      for (z = 0; z < out.length; z++) {
        if (String(out[z]).charAt(0) !== '\u00d4') continue;
        var osuf = String(out[z]).slice(1);
        for (jj = z - 1; jj >= 0; jj--) {
          var oc = String(out[jj]).replace(/[.,!?;:\u060C\u061B\u061F]+$/, '');
          if (!oc || oc.charAt(0) === '\u00d8' || oc.charAt(0) === '\u00d4') continue;
          if (SKIP_HOST.indexOf(oc) >= 0 || ADJ_SKIP.indexOf(oc) >= 0) continue;
          var ob = String(out[jj]), om = ob.match(/[.,!?;:\u060C\u061B\u061F]+$/);
          var op = om ? om[0] : '', obody = op ? ob.slice(0, ob.length - op.length) : ob;
          if (/[\u0649\u0627]$/.test(obody) && obody.length > 2) obody = obody.slice(0, -1);
          out[jj] = obody + osuf + op;
          out[z] = '';
          break;
        }
        if (out[z] !== '') out[z] = osuf === '\u0647' ? '\u0625\u064a\u0627\u0647' : osuf === '\u0647\u0645' ? '\u0625\u064a\u0627\u0647\u0645' : osuf === '\u0646\u0627' ? '\u0625\u064a\u0627\u0646\u0627' : '\u0625\u064a\u0627\u064a';
      }
      for (z = 0; z < out.length; z++) {
        if (String(out[z]).charAt(0) !== '\u00d8') continue;
        var suf = String(out[z]).slice(1);
        for (jj = z + 1; jj < out.length; jj++) {
          var cand = String(out[jj]).replace(/[.,!?;:\u060C\u061B\u061F]+$/, '');
          if (!cand || cand.charAt(0) === '\u00d8') continue;
          if (ADJ_SKIP.indexOf(cand) >= 0 || SKIP_HOST.indexOf(cand) >= 0) continue;
          host = String(out[jj]);
          var mP = host.match(/[.,!?;:\u060C\u061B\u061F]+$/);
          var punct = mP ? mP[0] : '';
          var body = punct ? host.slice(0, host.length - punct.length) : host;
          if (/[\u0649\u0627]$/.test(body) && body.length > 2) body = body.slice(0, -1);
          out[jj] = body + suf + punct;
          out[z] = '';
          break;
        }
        if (out[z] !== '' && suf) out[z] = suf === '\u0647' ? '\u0647\u0648' : suf === '\u0647\u0645' ? '\u0647\u0645' : suf === '\u0646\u0627' ? '\u0646\u062d\u0646' : '\u0647\u064a';
      }
      var joined = out.filter(function (x) { return x !== ''; });
      return joined;
    }

    function arabicPolishOne(t) {
      var ADJ = ['\u0645\u0634\u0647\u0648\u0631','\u062c\u062f\u064a\u062f','\u0642\u062f\u064a\u0645','\u0643\u0628\u064a\u0631','\u0635\u063a\u064a\u0631','\u062c\u0645\u064a\u0644','\u0645\u0647\u0645','\u0645\u062d\u0644\u064a\u0629','\u0645\u062d\u0644\u064a','\u0627\u0644\u0633\u0627\u0628\u0642\u0629','\u0627\u0644\u0645\u0637\u0644\u0648\u0628\u0629','\u0627\u0644\u0627\u062d\u062a\u064a\u0627\u0637\u064a','\u0627\u0644\u0623\u0633\u0627\u0633\u064a','\u0627\u0644\u0645\u062e\u0632\u0646\u0629','\u0628\u0633\u064a\u0637','\u0645\u0639\u0642\u062f','\u0633\u0631\u064a\u0639','\u0628\u0637\u064a\u0621','\u0622\u0645\u0646','\u0635\u062d\u064a\u062d','\u062e\u0637\u0623'];
      var BREAK = ['\u0644\u0643\u0646','\u0648','\u0641','\u0623\u0648','\u062b\u0645','\u0644\u0623\u0646','\u0628\u0644','\u062d\u062a\u0649','\u0628\u064a\u0646\u0645\u0627','\u0623\u064a\u0636\u0627\u064b'];
      var PART = ['\u0644\u0623\u0646\u0647','\u0623\u0646\u0647','\u0644\u0647','\u0628\u0647','\u0641\u064a\u0647','\u0645\u0646\u0647','\u0639\u0646\u0647','\u0639\u0644\u064a\u0647','\u0625\u0644\u064a\u0647','\u0645\u0639\u0647','\u0647\u0648','\u0647\u064a','\u0644\u0623\u0646\u0647\u0627','\u0623\u0646\u0647\u0627'];
      var PUNCT_RE = /[.,!?;:\u060C\u061B\u061F\u00AB\u00BB"'()]+$/;
      var pre = String(t).split(/\s+/).filter(Boolean);
      var PLURAL = /(\u0648\u0646|\u064A\u0646)$/;
      for (var pz = 0; pz < pre.length - 1; pz++) {
        var cw = pre[pz].replace(/[.,!?;:\u060C\u061B\u061F]+$/, '');
        var nx2 = pre[pz + 1].replace(/[.,!?;:\u060C\u061B\u061F]+$/, '');
        var BROKEN = ['\u0627\u0644\u0637\u0644\u0627\u0628','\u0627\u0644\u0631\u062c\u0627\u0644','\u0627\u0644\u0646\u0633\u0627\u0621','\u0627\u0644\u0623\u0637\u0641\u0627\u0644','\u0627\u0644\u0639\u0644\u0645\u0627\u0621','\u0627\u0644\u0645\u062f\u0646','\u0627\u0644\u062f\u0648\u0644','\u0627\u0644\u0643\u062a\u0628','\u0627\u0644\u0646\u0627\u0633','\u0627\u0644\u0645\u0639\u0627\u0644\u0645','\u0627\u0644\u0645\u062f\u0631\u0633\u0627\u062a','\u0627\u0644\u062c\u0627\u0645\u0639\u0627\u062a','\u0627\u0644\u0634\u0631\u0643\u0627\u062a'];
        var isPluralNoun = PLURAL.test(cw) || BROKEN.indexOf(cw) >= 0;
        if (/^\u0627\u0644/.test(cw) && isPluralNoun && /^[\u064A\u062A][\u0621-\u064A]{2,}$/.test(nx2) && !PLURAL.test(nx2)) {
          pre[pz + 1] = nx2 + '\u0648\u0646';
        }
      }
      var toks = arAgree(pre), out = [], clause = [], i, j, w;
      function split(tok) { var m = String(tok).match(PUNCT_RE); return { core: m ? tok.slice(0, tok.length - m[0].length) : tok, punct: m ? m[0] : '' }; }
      function flush() {
        var a = clause.map(function (x) { return split(x); }), t;
        for (j = 0; j < a.length - 1; j++) {
          if (ADJ.indexOf(a[j].core) >= 0 && ADJ.indexOf(a[j + 1].core) < 0 && a[j + 1].core.length > 1 && BREAK.indexOf(a[j + 1].core) < 0) {
            t = a[j].core; a[j].core = a[j + 1].core; a[j + 1].core = t;
          }
        }
        var SKIP = ['\u0623\u0645\u0633','\u0627\u0644\u064a\u0648\u0645','\u063a\u062f\u0627\u064b','\u063a\u062f\u0627','\u0627\u0644\u0622\u0646','\u0641\u064a','\u0645\u0646','\u0639\u0644\u0649','\u0625\u0644\u0649','\u0639\u0646','\u0645\u0639','\u0628\u064a\u0646','\u0644\u0627','\u0644\u0645','\u0642\u062f','\u0633\u0648\u0641','\u062c\u062f\u0627\u064b'];
        for (j = a.length - 1; j > 0; j--) {
          if (ADJ.indexOf(a[j].core) < 0) continue;
          var k2 = j - 1;
          while (k2 >= 0 && (SKIP.indexOf(a[k2].core) >= 0 || ADJ.indexOf(a[k2].core) >= 0)) k2--;
          if (k2 >= 0 && k2 !== j - 1) {
            var moved = a.splice(j, 1)[0];
            a.splice(k2 + 1, 0, moved);
          }
        }
        for (j = 0; j < a.length - 1; j++) {
          if (PART.indexOf(a[j].core) >= 0) continue;
          if (a[j].core.slice(-1) === '\u0629' && ADJ.indexOf(a[j + 1].core) >= 0 && a[j + 1].core.slice(-1) !== '\u0629' && a[j + 1].core.slice(-1) !== '\u064B' && a[j + 1].core.slice(-1) !== '\u064C') a[j + 1].core = a[j + 1].core + '\u0629';
        }
        for (j = 0; j < a.length - 1; j++) {
          if (/^(\u0623\u0639\u0644\u0646|\u0642\u0627\u0644|\u0643\u0627\u0646|\u0630\u0647\u0628|\u062c\u0627\u0621|\u0639\u0645\u0644|\u0623\u062e\u0630|\u0623\u0639\u0637\u0649|\u0648\u062c\u062f|\u0628\u062f\u0623|\u0623\u0646\u0634\u0623|\u0637\u0648\u0631)$/.test(a[j].core) && /(\u0629)$/.test(a[j + 1].core)) a[j].core = a[j].core + '\u062a';
        }
        var allPunct = '';
        for (j = 0; j < a.length; j++) { allPunct += a[j].punct; a[j].punct = ''; }
        if (a.length) a[a.length - 1].punct = allPunct;
        out = out.concat(a.map(function (x) { return x.core + x.punct; }));
        clause = [];
      }
      for (i = 0; i < toks.length; i++) {
        var c = split(toks[i]).core;
        if ((c === '\u064a\u0641\u0639\u0644' || c === '\u0641\u0639\u0644') && (split(toks[i + 1] || '').core === '\u0644\u0627' || split(toks[i + 1] || '').core === '\u0644\u0645')) continue;
        if (BREAK.indexOf(c) >= 0) { flush(); out.push(toks[i]); continue; }
        clause.push(toks[i]);
      }
      flush();
      var PRON_JOIN = { '\u0644\u0623\u0646': { '\u0647\u0648': '\u0644\u0623\u0646\u0647', '\u0647\u064a': '\u0644\u0623\u0646\u0647\u0627', '\u0647\u0645': '\u0644\u0623\u0646\u0647\u0645' }, '\u0623\u0646': { '\u0647\u0648': '\u0623\u0646\u0647', '\u0647\u064a': '\u0623\u0646\u0647\u0627', '\u0647\u0645': '\u0623\u0646\u0647\u0645' } };
      var joined = [];
      for (i = 0; i < out.length; i++) {
        var a1 = out[i], b1 = out[i + 1];
        if (PRON_JOIN[a1] && b1 && PRON_JOIN[a1][b1]) { joined.push(PRON_JOIN[a1][b1]); i++; continue; }
        joined.push(a1);
      }
      var res = joined.filter(function (x) { return x !== '\u0648\u0627\u062d\u062f' && x !== ''; }).join(' ');
      res = res.replace(/\u0644\u0627\s+(?=\u0639\u0644\u0649|\u0641\u064a|\u0645\u0646|\u0639\u0646\u062f|\u0645\u0639|\u0625\u0644\u0649)/g, '\u0644\u064a\u0633 ');
      return res.replace(/\u0627\u0644\s+(?=[\u0621-\u064A])/g, '\u0627\u0644').replace(/\u0627\u0644\u0627\u0644/g, '\u0627\u0644').replace(/\s{2,}/g, ' ').trim();
    }
    var ADJ = /\b(big|small|good|bad|new|old|beautiful|easy|hard|fast|slow|important|ready|busy|free)\b/g;
    if (to === 'ar') parts = parts.map(arabicPolish);
    var outText = parts.join('\n').replace(/\s+([.,!?;:\u060C\u061B\u061F])/g, '$1')
      .replace(/\bi\b/g, 'I')
      .replace(/\bI m\b/g, 'I am')
      .replace(/(^|[.!?\u061F]\s+)(didn't|doesn't|won't)\b/g, '$1I $2')
      .replace(/\b(didn't|doesn't|don't|won't) (\w+)s\b/g, '$1 $2')
      .replace(/\b(didn't|doesn't|don't) (went|ate|saw|took|gave|made|said|told|came|got|knew|thought|found|bought|brought|wrote|read|spoke|ran|sat|stood|left)\b/g, function (m0, aux, v) {
        var base = { went: 'go', ate: 'eat', saw: 'see', took: 'take', gave: 'give', made: 'make', said: 'say', told: 'tell', came: 'come', got: 'get', knew: 'know', thought: 'think', found: 'find', bought: 'buy', brought: 'bring', wrote: 'write', read: 'read', spoke: 'speak', ran: 'run', sat: 'sit', stood: 'stand', left: 'leave' };
        return aux + ' ' + (base[v] || v);
      })
      .replace(/\bthe (\w+) (big|small|good|bad|new|old|beautiful|easy|hard|fast|slow|important|ready|busy|free)\b(?!\s+is)/g, 'the $1 is $2')
      .replace(/(^|[.!?\u061F]\s+)([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); });
    if (to !== 'ar') outText = englishPolish(outText);

    return {
      text: modelOut || outText,
      from: from,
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
  /* ---------- المسار الهجين: تحليل ← مصطلحات ← سياق ← نموذج عصبي ← تحقق ← ترجمة نهائية ---------- */
  function isArText(t) { return /[\u0600-\u06FF]/.test(String(t)); }

  function verifyTranslation(src, out, to) {
    var problems = [];
    var an = (typeof CoreAnalyzer !== 'undefined') ? CoreAnalyzer.analyze(src, to === 'ar' ? 'en' : 'ar') : null;
    if (an) {
      (an.numbers || []).forEach(function (n) {
        var digits = String(n).replace(/[^0-9.,]/g, '');
        if (digits && out.indexOf(digits) < 0) problems.push('رقم ضائع: ' + n);
      });
      var negOut = /(^|\s)[وف]?(لا|لم|لن|ليس|ليست|غير|بدون|ما)(\s|$)/.test(out) || /\b(not|never|no|nothing|nobody)\b/i.test(out);
      if (an.negation && !negOut) problems.push('نفي ضائع');
    }
    if (typeof CoreTerm !== 'undefined') {
      var raw = String(src).trim().split(/\s+/);
      var cleanWords = raw.map(function (x) { return x.replace(/[^\u0600-\u06FF0-9A-Za-z]/g, ''); });
      for (var i = 0; i < cleanWords.length; i++) {
        var t = CoreTerm.lookup(cleanWords, i, to === 'ar' ? 'en' : 'ar', 4);
        if (t && t.locked && out.indexOf(t.value) < 0) problems.push('مصطلح مقفول ضائع: ' + t.value);
      }
    }
    return problems;
  }

  /* إصلاح موجّه: لا نستبدل ترجمة عصبية سليمة بترجمة قاموس أضعف، بل نصلح الخلل المحدد */
  function repairNeural(src, out, to, problems) {
    var text = String(out || '').trim();
    var changed = false;
    if (!text) return { text: text, changed: false };
    if (problems.indexOf('نفي ضائع') >= 0 && !/(^|\s)[وف]?(لا|لم|لن|ليس|ليست)(\s|$)/.test(text)) {
      if (to === 'ar') {
        var w = text.split(/\s+/);
        for (var i = 0; i < w.length; i++) {
          if (/^[يتن]/.test(w[i]) && w[i].length > 2) { w.splice(i, 0, 'لم'); changed = true; break; }
        }
        text = w.join(' ');
      } else {
        var w2 = text.split(/\s+/);
        var AUX = /^(is|are|was|were|do|does|did|has|have|had|can|could|will|would|should)$/i;
        for (var j = 0; j < w2.length; j++) {
          if (AUX.test(w2[j])) { w2.splice(j, 0, "didn't"); changed = true; break; }
        }
        text = w2.join(' ');
      }
    }
    var an = (typeof CoreAnalyzer !== 'undefined') ? CoreAnalyzer.analyze(src, to === 'ar' ? 'en' : 'ar') : null;
    if (an && an.numbers && an.numbers.length) {
      var missing = an.numbers.filter(function (n) {
        var d = String(n).replace(/[^0-9.,]/g, '');
        return d && text.indexOf(d) < 0;
      });
      if (missing.length) { text = text.replace(/\s*$/, '') + ' (' + missing.join(' ') + ')'; changed = true; }
    }
    text = text.replace(/\s{2,}/g, ' ').replace(/\s+([.,!?،؛])/g, '$1');
    return { text: text, changed: changed };
  }

  async function translateAsync(text, opts) {
    opts = opts || {};
    var to = opts.to || (isArText(text) ? 'en' : 'ar');
    if (!opts.neural || typeof CoreNMT === 'undefined') {
      var r0 = translate(text, opts);
      r0.source = 'dict';
      return r0;
    }
    var lines = String(text).split(/\n/), outLines = [], used = { nmt: 0, fallback: 0 }, ms = 0, problemsAll = [];
    for (var l = 0; l < lines.length; l++) {
      if (!lines[l].trim()) { outLines.push(lines[l]); continue; }
      var sents = (typeof CoreAnalyzer !== 'undefined') ? CoreAnalyzer.splitSentences(lines[l]) : [lines[l]];
      var parts = [];
      for (var si = 0; si < sents.length; si++) {
        var src = sents[si];
        var nt = await CoreNMT.translate(src, to, opts.onProgress);
        if (!nt || !nt.text) {
          var d = translate(src, opts);
          parts.push(d.text);
          used.fallback++;
          problemsAll.push('نموذج غير متاح لهذه الجملة');
          continue;
        }
        ms += nt.ms;
        var probs = verifyTranslation(src, nt.text, to);
        var fixed = repairNeural(src, nt.text, to, probs);
        parts.push(fixed.text);
        used.nmt++;
        if (fixed.changed) used.repaired = (used.repaired || 0) + 1;
        probs.forEach(function (x) { problemsAll.push(x + ' (أُصلحت)' + ' | ' + src.slice(0, 40)); });
      }
      outLines.push(parts.join(' '));
    }
    return {
      text: outLines.join('\n'),
      source: used.nmt ? (used.fallback ? 'nmt+dict' : 'nmt') : 'dict',
      neural: { sentences: used.nmt, fallbacks: used.fallback, ms: Math.round(ms), problems: problemsAll.slice(0, 10) },
      unknown: [], suggestions: {}, levels: {}, coverage: null
    };
  }

  function supported() { return Object.keys(dicts); }

  global.CoreTranslate = {
    version: VERSION,
    detectLang: detectLang,
    normalize: norm,
    parseDict: parseDict,
    parsePhrases: parsePhrases,
    loadDict: loadDict,
    addPack: addPack,
    loadExtra: loadExtra,
    loadSentences: loadSentences,
    loadPhrases: loadPhrases,
    translate: translate,
    translateAsync: translateAsync,
    verifyTranslation: verifyTranslation,
    suggest: suggest,
    attachModel: attachModel,
    hasDict: hasDict,
    hasModel: hasModel,
    supported: supported
  };
})(typeof window !== 'undefined' ? window : globalThis);
