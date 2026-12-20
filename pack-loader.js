/* Core Packs — مشغّل حزم النماذج
   المكتبة هي المشغّل الوحيد: تكتشف الاتجاه، تجيب البيان (manifest)،
   تنزّل الملف الأول (النواة ~10–120KB) وتبدأ الترجمة فورًا،
   ثم تكمّل بقية الملفات في الخلفية وتخزّنها في الكاش.
   كل اتجاه حزمة مستقلة بملفاتها وإصدارها. */
(function (g) {
  'use strict';

  var BASE = 'packs/';
  var CACHE_NAME = 'core-packs';
  var state = {
    base: BASE,
    index: null,
    packs: {},        // id -> {manifest, loaded:{name:bytes}, entries, ready, done, status, error}
    memory: new Map(), // احتياطي لو Cache API غير متاح
    lex: {},           // id -> Map(source -> target) لحزم اللغات غير الإنجليزية
    stats: { files: 0, bytes: 0, fromCache: 0, fromNet: 0 }
  };

  function abs(url) { return new URL(url, (g.location && g.location.href) || 'https://x/').href; }

  async function cacheGet(url) {
    try {
      if (typeof caches !== 'undefined' && caches.open) {
        var c = await caches.open(CACHE_NAME);
        var hit = await c.match(url);
        if (hit) return await hit.text();
      }
    } catch (e) { /* الكاش غير متاح */ }
    return state.memory.get(url) || null;
  }

  async function cachePut(url, text) {
    state.memory.set(url, text);
    try {
      if (typeof caches !== 'undefined' && caches.open) {
        var c = await caches.open(CACHE_NAME);
        var body = (typeof Response !== 'undefined')
          ? new Response(text, { headers: { 'content-type': 'text/plain; charset=utf-8' } })
          : { text: function () { return Promise.resolve(text); } };
        await c.put(url, body);
      }
    } catch (e) { /* الكاش غير متاح */ }
  }

  async function cacheDrop(prefix) {
    try {
      if (typeof caches !== 'undefined' && caches.open) {
        var c = await caches.open(CACHE_NAME);
        var keys = await c.keys();
        for (var i = 0; i < keys.length; i++) if (keys[i].url.indexOf(prefix) === 0) await c.delete(keys[i]);
      }
    } catch (e) { /* ignore */ }
  }

  function pairId(from, to) { return (from || 'auto') + '-' + to; }

  async function index() {
    if (state.index) return state.index;
    var r = await fetch(abs(state.base + 'index.json'));
    state.index = await r.json();
    return state.index;
  }

  async function manifest(id) {
    var p = state.packs[id];
    if (p && p.manifest) return p.manifest;
    var r = await fetch(abs(state.base + id + '/manifest.json'));
    if (!r.ok) throw new Error('pack not found: ' + id);
    var m = await r.json();
    state.packs[id] = state.packs[id] || { loaded: {}, entries: 0, status: 'idle' };
    state.packs[id].manifest = m;
    return m;
  }

  /* تنزيل ملف واحد وتغذيته للمحرك */
  async function loadFile(id, f, pair) {
    var url = abs(state.base + id + '/' + f.name);
    var key = url + '?v=' + (state.packs[id].manifest.version || '1');
    var text = await cacheGet(key);
    var cached = !!text;
    if (cached) state.stats.fromCache++;
    if (!text) {
      var r = await fetch(url);
      if (!r.ok) throw new Error('missing file ' + f.name);
      text = await r.text();
      state.stats.fromNet++;
      await cachePut(key, text);
    }
    var added = 0;
    if (g.CoreTranslate && g.CoreTranslate.addPack && (pair === 'ar>en' || pair === 'en>ar')) {
      added = g.CoreTranslate.addPack(pair, f.kind, text);
    } else {
      /* حزمة لغة أخرى: نبني معجمًا خاصًا بها لأن المحرك الأساسي للعربية/الإنجليزية */
      var map = state.lex[id] || new Map();
      var rows = String(text).split('\n');
      for (var ri = 0; ri < rows.length; ri++) {
        var line = rows[ri];
        if (!line || line.charAt(0) === '#') continue;
        var cut = line.indexOf('|');
        if (cut < 0) continue;
        var k = line.slice(0, cut).trim().toLowerCase();
        var v = line.slice(cut + 1).trim();
        if (!k || !v) continue;
        if (!map.has(k)) { map.set(k, v); added++; }
        var nk = normKey(k);
        if (nk !== k && !map.has(nk)) map.set(nk, v);
      }
      state.lex[id] = map;
    }
    state.stats.files++;
    /* الحساب ببايتات البيان لا بعدد الحروف: العربي حرفان لكل حرف */
    var size = f.bytes || text.length;
    state.stats.bytes += size;
    var rec = state.packs[id];
    rec.loaded[f.name] = { bytes: size, entries: added, cached: cached, priority: f.priority };
    rec.entries += added;
    return { added: added, cached: cached, bytes: size };
  }

  /* فتح حزمة: onFirst عند جاهزية النواة، done عند اكتمال كل الملفات */
  function open(from, to, opts) {
    opts = opts || {};
    var id = pairId(from, to);
    var pair = from + '>' + to;
    var rec = state.packs[id] = state.packs[id] || { loaded: {}, entries: 0, status: 'idle' };
    if (rec.done) return rec;
    if (rec.status === 'complete' && rec.manifest) {
      /* محمّلة من ملف .coremodel أو من جلسة سابقة: لا شبكة */
      rec.done = Promise.resolve(true);
      rec.ready = Promise.resolve(true);
      return rec;
    }
    rec.status = 'loading';

    rec.ready = (async function () {
      var m = await manifest(id);
      rec.manifest = m;
      /* ننزّل بالترتيب حتى نصل للحد الأدنى (افتراضيًا 400KB) ثم نبدأ الترجمة فورًا */
      var minBytes = opts.firstBytes == null ? 400 * 1024 : opts.firstBytes;
      var ordered = m.files.slice().sort(function (a, b) { return a.priority - b.priority; });
      var loaded = 0;
      for (var i = 0; i < ordered.length; i++) {
        if (loaded >= minBytes && i > 0) break;
        await loadFile(id, ordered[i], pair);
        loaded += ordered[i].bytes;
        if (opts.onProgress) opts.onProgress(progress(id, m));
      }
      rec.status = 'ready';
      if (opts.onFirst) opts.onFirst(progress(id, m));
      return progress(id, m);
    })();

    rec.done = rec.ready.then(async function () {
      var m = rec.manifest;
      var rest = m.files.filter(function (f) { return f.priority > 0; });
      for (var i = 0; i < rest.length; i++) {
        try { await loadFile(id, rest[i], pair); } catch (e) { rec.error = String(e && e.message || e); }
        if (opts.onProgress) opts.onProgress(progress(id, m));
      }
      rec.status = 'complete';
      if (opts.onComplete) opts.onComplete(progress(id, m));
      return progress(id, m);
    }).catch(function (e) {
      rec.status = 'error';
      rec.error = String(e && e.message || e);
      return progress(id, rec.manifest || { files: [], totals: {} });
    });

    return rec;
  }

  function progress(id, m) {
    var rec = state.packs[id];
    var files = (m && m.files) || [];
    var totalBytes = (m && m.totals && m.totals.bytes) || 0;
    var loadedBytes = 0, loadedFiles = 0;
    files.forEach(function (f) { if (rec.loaded[f.name]) { loadedBytes += rec.loaded[f.name].bytes; loadedFiles++; } });
    return {
      id: id,
      status: rec.status,
      files: loadedFiles,
      totalFiles: files.length,
      bytes: loadedBytes,
      totalBytes: totalBytes,
      percent: totalBytes ? Math.min(100, Math.round(loadedBytes / totalBytes * 100)) : 0,
      entries: rec.entries,
      totalEntries: (m && m.totals && m.totals.entries) || 0,
      version: m && m.version,
      error: rec.error || null
    };
  }

  function status(id) {
    var rec = state.packs[id];
    if (!rec) return { id: id, status: 'idle', percent: 0 };
    return progress(id, rec.manifest || { files: [], totals: {} });
  }

  /* الترجمة عبر الحزمة: تضمن جاهزية النواة أولًا */
  async function translate(text, opts) {
    opts = opts || {};
    var to = opts.to || 'ar';
    var from = opts.from || (to === 'ar' ? 'en' : 'ar');
    var id = pairId(from, to);
    var rec = open(from, to, opts);
    await rec.ready;
    if (!g.CoreTranslate) throw new Error('CoreTranslate not loaded');
    return g.CoreTranslate.translate(text, { to: to, explain: opts.explain });
  }


  /* ---------- ترجمة أي حزمة لغة: بحث معجمي مع تطبيع ---------- */
  var AR_DIAC = /[\u064B-\u0652\u0670\u0640]/g;
  function normKey(w) {
    var t = String(w).toLowerCase().replace(AR_DIAC, '');
    t = t.replace(/[\u0623\u0625\u0622]/g, '\u0627').replace(/\u0649/g, '\u064A').replace(/\u0629/g, '\u0647');
    return t;
  }
  function arRoot(w) {
    var x = String(w).replace(/[\u064B-\u0652\u0640]/g, '');
    var PRE = ['وال', 'بال', 'كال', 'فال', 'ال', 'و', 'ب', 'ل', 'ك', 'ف', 'م', 'ت', 'ن', 'ي'];
    for (var i = 0; i < PRE.length; i++) if (x.indexOf(PRE[i]) === 0 && x.length > PRE[i].length + 2) { x = x.slice(PRE[i].length); break; }
    var SUF = ['هما', 'ها', 'هم', 'كم', 'نا', 'ني', 'ات', 'ين', 'ون', 'ان', 'ية', 'ه', 'ك', 'ي', 'ة', 'ا'];
    for (var j = 0; j < SUF.length; j++) if (x.length > SUF[j].length + 2 && x.slice(-SUF[j].length) === SUF[j]) { x = x.slice(0, -SUF[j].length); break; }
    x = x.replace(/[\u0627\u0648\u064A\u0621]/g, '');
    return x.length >= 2 ? x : null;
  }
  function lookupLex(map, w) {
    if (!map) return null;
    var k = String(w).toLowerCase();
    if (map.has(k)) return map.get(k);
    var n = normKey(k);
    if (map.has(n)) return map.get(n);
    if (/^\u0627\u0644/.test(n) && map.has(n.slice(2))) return map.get(n.slice(2));
    if (/^(the|a|an) /.test(k) && map.has(k.replace(/^(the|a|an) /, ''))) return map.get(k.replace(/^(the|a|an) /, ''));
    var cands = [k.replace(/s$/, ''), k.replace(/es$/, ''), k.replace(/ed$/, ''), k.replace(/ing$/, '')];
    /* العربية: سوابق ولاحقات شائعة (و/ب/ل/ال + ة/ي/ه/ها/هم/نا/ين/ون/ات) */
    var PRE = ['وال', 'بال', 'كال', 'فال', 'ال', 'و', 'ب', 'ل', 'ك', 'ف'];
    var SUF = ['هما', 'ها', 'هم', 'كم', 'نا', 'ني', 'ات', 'ين', 'ون', 'ان', 'ه', 'ك', 'ي', 'ة', 'ا'];
    /* التركية: لواحق إعرابية واشتقاقية شائعة */
    var TRSUF = ['larından', 'lerinden', 'larında', 'lerinde', 'larını', 'lerini', 'ların', 'lerin', 'lara', 'lere', 'lardan', 'lerden', 'ları', 'leri', 'lar', 'ler', 'dan', 'den', 'tan', 'ten', 'da', 'de', 'ta', 'te', 'nin', 'nın', 'nun', 'nün', 'ın', 'in', 'un', 'ün', 'ı', 'i', 'u', 'ü', 'ya', 'ye', 'a', 'e', 'mış', 'miş', 'muş', 'müş', 'yor', 'dır', 'dir', 'dur', 'dür', 'ki', 'ce', 'ca'];
    for (var ti = 0; ti < TRSUF.length; ti++) {
      var tsf = TRSUF[ti];
      if (k.length > tsf.length + 2 && k.slice(-tsf.length) === tsf && map.has(k.slice(0, -tsf.length))) return map.get(k.slice(0, -tsf.length));
    }
    /* جذر عربي: مطابقة على ثلاثة أحرف بعد تجريد السوابق واللواحق */
    {
      if (!map.__roots) {
        var roots = new Map();
        map.forEach(function (v, kk) {
          if (!/[\u0621-\u064A]/.test(kk)) return;
          var r = arRoot(kk);
          if (r && !roots.has(r)) roots.set(r, v);
        });
        try { Object.defineProperty(map, '__roots', { value: roots, enumerable: false }); } catch (e) { map.__roots = roots; }
      }
      var rr = arRoot(n);
      if (rr && map.__roots.has(rr)) return map.__roots.get(rr);
    }
    var bases = [n];
    for (var pi = 0; pi < PRE.length; pi++) {
      if (n.indexOf(PRE[pi]) === 0 && n.length > PRE[pi].length + 1) bases.push(n.slice(PRE[pi].length));
    }
    var more = [];
    for (var bi = 0; bi < bases.length; bi++) {
      for (var si = 0; si < SUF.length; si++) {
        var b = bases[bi];
        if (b.length > SUF[si].length + 1 && b.slice(-SUF[si].length) === SUF[si]) more.push(b.slice(0, -SUF[si].length));
      }
    }
    cands = cands.concat(more);
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      if (c && c !== k && map.has(c)) return map.get(c);
    }
    return null;
  }

  var TRL = [['sch','ش'],['sh','ش'],['ch','تش'],['th','ث'],['kh','خ'],['gh','غ'],['ph','ف'],['ou','و'],['oo','و'],['ei','اي'],['ie','ي'],['au','او'],['ai','اي'],['eu','ي'],['a','ا'],['b','ب'],['c','ك'],['d','د'],['e','ي'],['f','ف'],['g','ج'],['h','ه'],['i','ي'],['j','ج'],['k','ك'],['l','ل'],['m','م'],['n','ن'],['o','و'],['p','ب'],['q','ق'],['r','ر'],['s','س'],['t','ت'],['u','و'],['v','ف'],['w','و'],['x','كس'],['y','ي'],['z','ز']];
  function translitToAr(w) {
    var s0 = String(w).toLowerCase().replace(/[^a-z\u00C0-\u024F]/g, '');
    if (!s0) return null;
    var outS = '', i = 0;
    while (i < s0.length) {
      var two = s0.substr(i, 2), hit = null;
      for (var k = 0; k < TRL.length; k++) if (TRL[k][0] === two) { hit = TRL[k][1]; break; }
      if (hit) { outS += hit; i += 2; continue; }
      var one = s0.charAt(i);
      for (var j = 0; j < TRL.length; j++) if (TRL[j][0] === one) { outS += TRL[j][1]; break; }
      i += 1;
    }
    return outS || null;
  }
  function splitCompound(map, w) {
    if (!w || w.length < 10) return null;
    for (var cut = 4; cut <= w.length - 4; cut++) {
      var a = map.get(w.slice(0, cut)), b = map.get(w.slice(cut));
      if (a && b) return a + ' ' + b;
    }
    return null;
  }
  async function translateIn(text, from, to, opts) {
    opts = opts || {};
    var id = pairId(from, to);
    var rec = open(from, to, opts);
    await rec.ready;
    if ((id === 'ar-en' || id === 'en-ar') && g.CoreTranslate) {
      var r = g.CoreTranslate.translate(text, { to: to, explain: opts.explain });
      return { text: r.text, coverage: r.stats ? r.stats.coverage : null, engine: 'core-translate', id: id };
    }
    var map = state.lex[id] || new Map();
    /* الصينية بلا مسافات: تقطيع بالجملة ثم مطابقة أطول مفتاح */
    if (/[\u4E00-\u9FFF]/.test(text)) {
      var maxLen = 1;
      map.forEach(function (v, k) { if (k.length > maxLen) maxLen = k.length; });
      var outZh = '', covZh = 0, wZh = 0;
      var chunks = String(text).split(/([\u3000-\u303F\uFF00-\uFFEF\s]+)/);
      for (var ci = 0; ci < chunks.length; ci++) {
        var chunk = chunks[ci];
        if (!chunk || /^[\u3000-\u303F\uFF00-\uFFEF\s]+$/.test(chunk)) { outZh += chunk; continue; }
        var pos = 0;
        while (pos < chunk.length) {
          var hitLen = 0, hitVal = null;
          for (var L = Math.min(maxLen, chunk.length - pos); L >= 1; L--) {
            var sub = chunk.substr(pos, L);
            var v = lookupLex(map, sub);
            if (v) { hitLen = L; hitVal = v; break; }
          }
          if (hitVal) { outZh += hitVal; covZh++; wZh++; pos += hitLen; }
          else { outZh += chunk.charAt(pos); wZh++; pos++; }
        }
      }
      return { text: outZh, words: wZh, covered: covZh, coverage: wZh ? Math.round(covZh / wZh * 100) : 0, engine: 'pack-lexicon', id: id, entries: map.size };
    }
    var toks = String(text).split(/(\s+)/);
    var out = [], covered = 0, words = 0, levelsTranslit = 0;
    for (var i = 0; i < toks.length; i++) {
      var raw = toks[i];
      if (!raw.trim()) { out.push(raw); continue; }
      var lead = raw.match(/^[^\p{L}\p{N}]+/u), tail = raw.match(/[^\p{L}\p{N}]+$/u);
      var core = raw.replace(/^[^\p{L}\p{N}]+/u, '').replace(/[^\p{L}\p{N}]+$/u, '');
      if (!core) { out.push(raw); continue; }
      words++;
      var hit = lookupLex(map, core);
      if (!hit && to === 'ar' && /^[A-Za-z\u00C0-\u024F][A-Za-z\u00C0-\u024F'’-]*$/.test(core)) {
        /* أعلام وكلمات لاتينية غير معروفة: نقل صوتي للعربية بدل تركها */
        hit = translitToAr(core);
        if (hit) { levelsTranslit++; }
      }
      if (!hit && to === 'ar') {
        /* مركبات ألمانية طويلة: تقسيم إلى جزأين معروفين */
        var comp = splitCompound(map, core);
        if (comp) { hit = comp; }
      }
      if (hit) covered++;
      out.push((lead ? lead[0] : '') + (hit || core) + (tail ? tail[0] : ''));
    }
    return {
      text: out.join(''), words: words, covered: covered,
      coverage: words ? Math.round(covered / words * 100) : 0,
      engine: 'pack-lexicon', id: id, entries: map.size
    };
  }

  /* فتح حزمة .coremodel من ملف محلي: نفس المشغّل، بدون شبكة */
  async function openBundle(buf, opts) {
    opts = opts || {};
    var u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    var magic = new TextDecoder().decode(u8.slice(0, 11));
    if (magic.replace(/\n$/, '') !== 'COREMODEL1') throw new Error('ليس ملف coremodel');
    var dv = new DataView(u8.buffer, u8.byteOffset + 11, 4);
    var headLen = dv.getUint32(0, true);
    var head = JSON.parse(new TextDecoder().decode(u8.slice(15, 15 + headLen)));
    var base = 15 + headLen;
    var id = head.id;
    var lex = state.lex[id] || new Map();
    state.lex[id] = lex;
    var total = 0;
    for (var i = 0; i < head.files.length; i++) {
      var f = head.files[i];
      var text = new TextDecoder().decode(u8.slice(base + f.offset, base + f.offset + f.length));
      var lines = String(text).split('\n');
      for (var li = 0; li < lines.length; li++) {
        var ln = lines[li];
        if (!ln || ln.indexOf('|') < 1) continue;
        var cut = ln.indexOf('|');
        var k = ln.slice(0, cut).trim().toLowerCase(), v = ln.slice(cut + 1).trim();
        if (!k || !v) continue;
        if (!lex.has(k)) { lex.set(k, v); total++; }
        var nk = normKey(k);
        if (nk !== k && !lex.has(nk)) lex.set(nk, v);
      }
      if (f.kind === 'sentence') { if (!state.sents) state.sents = {}; state.sents[id] = (state.sents[id] || 0) + 1; }
    }
    var rec = state.packs[id] || (state.packs[id] = { id: id, loaded: {}, files: 0, bytes: 0, entries: 0, status: 'idle', error: null });
    rec.manifest = head; rec.status = 'complete'; rec.entries = lex.size; rec.files = head.files.length;
    rec.bytes = head.totals.bytes; rec.totalBytes = head.totals.bytes; rec.totalFiles = head.files.length;
    return { id: id, manifest: head, entries: lex.size, files: head.files.length, source: 'bundle' };
  }
  g.CorePacks = {
    version: '1.1.0',
    base: function (b) { if (b) state.base = b; return state.base; },
    index: index,
    manifest: manifest,
    open: open,
    status: status,
    translate: translate,
    translateIn: translateIn,
    openBundle: openBundle,
    lexicon: function (id) { return state.lex[id] ? state.lex[id].size : 0; },
    ready: function (id) { return !!(state.packs[id] && state.packs[id].status === 'ready'); },
    complete: function (id) { return !!(state.packs[id] && state.packs[id].status === 'complete'); },
    list: async function () {
      var idx = await index();
      return idx.packs.map(function (p) {
        var id = p.from + '-' + p.to;
        return Object.assign({}, p, status(id));
      });
    },
    clearCache: function () { state.memory.clear(); return cacheDrop(abs(state.base)); },
    stats: function () { return Object.assign({}, state.stats); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
