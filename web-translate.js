/* Core Web Translation Engine v2 — ترجمة DOM حقيقية
 * يحافظ على HTML/CSS والروابط والأزرار والتنسيق، ويعامل الجملة الممتدة بين عدة وسوم كوحدة واحدة.
 * لا استبدال بنص واحد لكل عقدة، ولا regex على HTML.
 */
(function (g) {
  'use strict';

  var SKIP_TAGS = {
    SCRIPT: 1, STYLE: 1, CODE: 1, PRE: 1, KBD: 1, SAMP: 1, VAR: 1, TEXTAREA: 1, INPUT: 1,
    SELECT: 1, OPTION: 1, IFRAME: 1, SVG: 1, CANVAS: 1, IMG: 1, VIDEO: 1, AUDIO: 1,
    NOSCRIPT: 1, TEMPLATE: 1, HEAD: 1, META: 1, LINK: 1, BR: 1, HR: 1, OBJECT: 1, EMBED: 1
  };
  var BLOCK_TAGS = {
    P: 1, DIV: 1, LI: 1, UL: 1, OL: 1, H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1,
    TD: 1, TH: 1, TR: 1, TABLE: 1, DT: 1, DD: 1, DL: 1, BLOCKQUOTE: 1, FIGCAPTION: 1,
    FIGURE: 1, SUMMARY: 1, DETAILS: 1, LABEL: 1, BUTTON: 1, SECTION: 1, ARTICLE: 1,
    HEADER: 1, FOOTER: 1, NAV: 1, MAIN: 1, ASIDE: 1, FORM: 1, FIELDSET: 1, BODY: 1
  };
  var INLINE_TAGS = { A: 1, B: 1, I: 1, EM: 1, STRONG: 1, SPAN: 1, SMALL: 1, U: 1, S: 1, MARK: 1, SUB: 1, SUP: 1, CITE: 1, Q: 1, ABBR: 1, TIME: 1, BDI: 1 };

  var ENGINE_TAG = '4.3.0';
  var VER_KEY = 'coreweb.ver';
  var TM_KEY = 'coreweb.tm.v2';
  var GLOSS_KEY = 'coreweb.glossary.v2';
  var TM_LIMIT = 6000;

  var tm = {};                 /* ذاكرة ترجمة: to + \u0001 + src -> out */
  var glossary = {};           /* host -> { term: translation } */
  var restored = new WeakMap(); /* root -> [{node, original}] */
  var nodeOriginal = new WeakMap();
  var doneNodes = new WeakSet();
  var produced = {};           /* نواتج ترجمتنا، لمنع الترجمة الدائرية */
  var stats = { runs: 0, nodes: 0, translated: 0, cached: 0, skipped: 0, errors: 0, restored: 0 };

  function ls() { try { return g.localStorage || null; } catch (e) { return null; } }
  function load() {
    var s = ls(); if (!s) return;
    try {
      if (s.getItem(VER_KEY) !== ENGINE_TAG) {          /* نسخة المحرك اتغيرت: ذاكرة الترجمة تُعاد */
        s.removeItem(TM_KEY);
        s.setItem(VER_KEY, ENGINE_TAG);
      }
    } catch (e) {}
    try { tm = JSON.parse(s.getItem(TM_KEY) || '{}') || {}; } catch (e) { tm = {}; }
    try { glossary = JSON.parse(s.getItem(GLOSS_KEY) || '{}') || {}; } catch (e) { glossary = {}; }
  }
  function save() {
    var s = ls(); if (!s) return;
    try {
      var keys = Object.keys(tm);
      if (keys.length > TM_LIMIT) keys.slice(0, keys.length - TM_LIMIT).forEach(function (k) { delete tm[k]; });
      s.setItem(TM_KEY, JSON.stringify(tm));
      s.setItem(GLOSS_KEY, JSON.stringify(glossary));
    } catch (e) {}
  }

  function hostOf(root) {
    try {
      var d = (root && root.ownerDocument) || g.document;
      return (d && d.location && d.location.hostname) || 'local';
    } catch (e) { return 'local'; }
  }

  /* ---------- حماية ما يجب ألا يُترجم ---------- */
  var PROTECT_RE = /(\b[A-Z]{2,}\b|\b[A-Za-z]+[0-9][A-Za-z0-9._-]*\b|\b[A-Z][a-z]+[A-Z][A-Za-z]*\b|\bhttps?:\/\/\S+|\b[\w.+-]+@[\w-]+\.[\w.]+\b)/g;

  function protect(text, brands) {
    var list = [];
    var out = String(text).replace(PROTECT_RE, function (m) {
      list.push(brands && brands[m] ? brands[m] : m);
      return ' __K' + (list.length - 1) + '__ ';
    });
    return { text: out, list: list };
  }
  function unprotect(text, list) {
    return String(text).replace(/\s*__K(\d+)__\s*/g, function (m, i) {
      var v = list[Number(i)];
      return v === undefined ? '' : (' ' + v + ' ');
    }).replace(/\s{2,}/g, ' ');
  }

  function onlySymbols(t) {
    var s = String(t || '').trim();
    if (!s) return true;
    if (!/[A-Za-z\u0600-\u06FF]/.test(s)) return true;
    if (/^(https?:\/\/|\/\/|www\.)/i.test(s)) return true;
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return true;
    if (/^[\d\s.,:%+\-()\/#*·•|]+$/.test(s)) return true;
    return false;
  }

  function isSkipped(el) {
    if (!el || el.nodeType !== 1) return false;
    if (SKIP_TAGS[el.tagName]) return true;
    if (el.getAttribute && (el.getAttribute('data-no-translate') !== null || el.getAttribute('translate') === 'no')) return true;
    if (el.classList && (el.classList.contains('notranslate') || el.classList.contains('no-translate'))) return true;
    if (el.closest && el.closest('[data-no-translate],.notranslate,.no-translate,[translate="no"]')) return true;
    return false;
  }

  function isBlock(el) {
    if (!el || el.nodeType !== 1) return false;
    if (BLOCK_TAGS[el.tagName]) return true;
    var d = el.ownerDocument && el.ownerDocument.defaultView;
    try {
      var cs = d && d.getComputedStyle ? d.getComputedStyle(el) : null;
      if (cs && cs.display && /^(block|list-item|table|flex|grid|table-cell|table-row)$/.test(cs.display)) return true;
    } catch (e) {}
    return false;
  }

  function blockOwner(node, root) {
    var el = node.parentNode;
    while (el && el !== root && el.nodeType === 1) {
      if (isSkipped(el)) return null;
      if (isBlock(el)) return el;
      el = el.parentNode;
    }
    return root;
  }

  /* ---------- بناء وحدات الجملة ---------- */
  function buildRuns(root, opts) {
    var doc = root.ownerDocument || root;
    var walker = doc.createTreeWalker(root, 4 /* SHOW_TEXT */, null, false);
    var groups = [], index = new Map(), node;
    while ((node = walker.nextNode())) {
      var text = node.nodeValue;
      if (!text || !/\S/.test(text)) continue;
      var p = node.parentNode;
      if (!p || p.nodeType !== 1 || isSkipped(p)) { stats.skipped++; continue; }
      var owner = blockOwner(node, root);
      if (!owner) { stats.skipped++; continue; }
      var prev = nodeOriginal.get(node);
      if (prev !== undefined && prev === text) { stats.skipped++; continue; }  /* تُرجمت بالفعل */
      if (produced[text]) { stats.skipped++; continue; }                        /* نص من ناتجنا */
      if (doneNodes.has(node) && produced[text.trim()]) { stats.skipped++; continue; }
      var arr = index.get(owner);
      if (!arr) { arr = []; index.set(owner, arr); groups.push(arr); }
      arr.push(node);
    }
    return groups;
  }

  function translateText(text, to, opts) {
    var k = to + '\u0001' + text;
    if (tm[k]) { stats.cached++; return tm[k]; }
    try {
      var engine = g.CoreTranslate;
      if (!engine) return text;
      var r = engine.translate(text, { to: to, context: opts && opts.context, glossary: opts && opts.glossary });
      var out = (r && r.text) ? r.text : text;
      if (out && out !== text) tm[k] = out;
      return out;
    } catch (e) { stats.errors++; return text; }
  }

  /* ترجمة وحدة جملة بالنموذج العصبي (مسار هجين: تحليل ← مصطلحات ← نموذج ← تحقق ← إصلاح) */
  async function translateTextAsync(text, to, opts) {
    var k = to + '\u0001' + text;
    if (tm[k]) { stats.cached++; return tm[k]; }
    var engine = g.CoreTranslate;
    if (!engine || !engine.translateAsync) return translateText(text, to, opts);
    try {
      var r = await engine.translateAsync(text, { to: to, neural: true,
        context: opts && opts.context, glossary: opts && opts.glossary });
      var out = (r && r.text) ? r.text : text;
      if (out && out !== text) {
        tm[k] = out;
        stats.neural = (stats.neural || 0) + 1;
        if (r && r.source) stats.lastSource = r.source;
      }
      return out;
    } catch (e) { stats.errors++; return translateText(text, to, opts); }
  }

  function normal(s) {
    return String(s).toLowerCase().replace(/[\u064B-\u0652\u0670\u0640]/g, '')
      .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/[^\w\u0600-\u06FF ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  /* توزيع ترجمة الجملة الكاملة على عدة عقد: نحاول مطابقة ترجمة كل مقطع داخل الجملة */
  function normMap(str) {
    var out = '', map = [];
    for (var i = 0; i < str.length; i++) {
      var ch = str[i];
      if (/[\u064B-\u0652\u0670\u0640]/.test(ch)) continue;
      if (ch === '\u0623' || ch === '\u0625' || ch === '\u0622') ch = '\u0627';
      else if (ch === '\u0649') ch = '\u064A';
      else if (ch === '\u0629') ch = '\u0647';
      var low = ch.toLowerCase();
      if (/[\w\u0600-\u06FF]/.test(low)) { out += low; map.push(i); }
      else if (out.slice(-1) !== ' ') { out += ' '; map.push(i); }
    }
    return { text: out.trim(), map: map };
  }

  function distribute(nodes, sentenceOut, to, opts) {
    if (nodes.length === 1) { write(nodes[0], sentenceOut); return true; }
    var full = normMap(sentenceOut);
    var cursor = 0, cuts = [], ok = true;
    for (var i = 0; i < nodes.length - 1; i++) {
      var segSrc = nodes[i].nodeValue.trim();
      if (!segSrc) { ok = false; break; }
      var segOut = normMap(translateText(segSrc, to, opts)).text;
      if (!segOut) { ok = false; break; }
      var at = full.text.indexOf(segOut, cursor);
      if (at < 0) { ok = false; break; }
      cursor = at + segOut.length;
      var origEnd = full.map[Math.min(cursor, full.map.length - 1)];
      cuts.push(origEnd + 1);
    }
    if (ok && cuts.length === nodes.length - 1) {
      var pieces = [], start = 0;
      for (var c = 0; c < cuts.length; c++) { pieces.push(sentenceOut.slice(start, cuts[c])); start = cuts[c]; }
      pieces.push(sentenceOut.slice(start));
      if (pieces.every(function (x) { return String(x).trim().length > 0; })) {
        for (var n = 0; n < nodes.length; n++) write(nodes[n], pieces[n]);
        return true;
      }
    }
    var done = 0;
    for (var j = 0; j < nodes.length; j++) {
      var src = nodes[j].nodeValue;
      if (!src.trim()) continue;
      var pr = protect(src.trim(), opts.brands);
      var one = unprotect(translateText(pr.text, to, opts), pr.list);
      if (one && one.trim() !== src.trim()) { write(nodes[j], one); done++; }
    }
    if (done === 0) { write(nodes[0], sentenceOut); return false; }
    return true;
  }

  /* «ال» معلّقة في عقدة لوحدها (بسبب التوزيع بين الوسوم) تُلصق بأول كلمة في العقدة التالية */
  function mergeDanglingArticle(nodes) {
    for (var i = 0; i < nodes.length - 1; i++) {
      var v = String(nodes[i].nodeValue || '');
      if (!/(^|\s)\u0627\u0644\s*$/.test(v)) continue;
      var next = String(nodes[i + 1].nodeValue || '');
      if (!/\S/.test(next)) continue;
      var lead = (next.match(/^\s*/) || [''])[0];
      nodes[i + 1].nodeValue = lead + '\u0627\u0644' + next.slice(lead.length);
      nodes[i].nodeValue = v.replace(/(^|\s)\u0627\u0644\s*$/, '$1');
    }
  }

  function write(node, text) {
    if (nodeOriginal.get(node) === undefined) nodeOriginal.set(node, node.nodeValue);
    var lead = (node.nodeValue.match(/^\s*/) || [''])[0];
    var tail = (node.nodeValue.match(/\s*$/) || [''])[0];
    node.nodeValue = lead + String(text).trim() + tail;
    produced[String(text).trim()] = 1;
    stats.translated++;
  }

  /* ---------- المحرك ---------- */
  function translateRun(nodes, opts) {
    var to = opts.to;
    var joined = nodes.map(function (n) { return n.nodeValue; }).join('');
    var core = joined.trim();
    if (!core || onlySymbols(core)) { stats.skipped += nodes.length; return; }
    stats.runs++; stats.nodes += nodes.length;
    var letters = core.replace(/[^A-Za-z\u0600-\u06FF]/g, '');
    var arabic = (core.match(/[\u0600-\u06FF]/g) || []).length;
    var share = letters.length ? arabic / letters.length : 0;
    if ((to === 'ar' && share > 0.6) || (to === 'en' && share < 0.4)) { stats.skipped += nodes.length; return; }
    var prot = protect(core, opts.brands);
    var outRaw = translateText(prot.text, to, opts);
    var out = unprotect(outRaw, prot.list);
    distribute(nodes, out, to, opts);
    mergeDanglingArticle(nodes);
  }

  function collect(root) {
    var arr = restored.get(root);
    if (!arr) { arr = []; restored.set(root, arr); }
    return arr;
  }

  function prep(root, opts) {
    opts = opts || {};
    root = root || g.document && g.document.body;
    if (!root) return null;
    var to = opts.to || 'ar';
    var gHost = hostOf(root);
    var gloss = Object.assign({}, glossary[gHost] || {}, opts.glossary || {});
    var ctx = Object.assign({}, opts, { to: to, glossary: gloss });
    if (g.CoreTerms && g.CoreTerms.lock) {
      Object.keys(gloss).forEach(function (k) {
        if (k && gloss[k]) g.CoreTerms.lock(k, gloss[k], /[\u0600-\u06FF]/.test(k) ? 'ar' : 'en');
      });
    }
    return { root: root, ctx: ctx, groups: buildRuns(root, ctx) };
  }

  function applyGroups(root, groups, ctx, opts) {
    var keep = collect(root);
    groups.forEach(function (nodes) {
      nodes.forEach(function (n) { if (nodeOriginal.get(n) === undefined) keep.push({ node: n, original: n.nodeValue }); });
      translateRun(nodes, ctx);
      nodes.forEach(function (n) { doneNodes.add(n); });
    });
    save();
    if (opts && opts.onDone) opts.onDone(stats);
    return stats;
  }

  function translateDom(root, opts) {
    var p = prep(root, opts || {});
    if (!p) return stats;
    return applyGroups(p.root, p.groups, p.ctx, opts || {});
  }

  /* نفس المسار لكن كل وحدة جملة تمر على النموذج العصبي أولًا، ثم تُخزَّن في ذاكرة الترجمة */
  async function translateDomAsync(root, opts) {
    opts = opts || {};
    var p = prep(root, opts);
    if (!p) return stats;
    var total = p.groups.length;
    for (var i = 0; i < total; i++) {
      var core = p.groups[i].map(function (n) { return n.nodeValue; }).join('').trim();
      if (!core || onlySymbols(core)) continue;
      var prot = protect(core, p.ctx.brands);
      await translateTextAsync(prot.text, p.ctx.to, p.ctx);
      if (opts.onProgress) opts.onProgress((i + 1) / total);
    }
    return applyGroups(p.root, p.groups, p.ctx, opts);
  }

  async function translateHtmlAsync(html, opts) {
    opts = opts || {};
    var win = g.document ? g.document.defaultView : null;
    var Parser = win && win.DOMParser ? win.DOMParser : (g.DOMParser || null);
    if (!Parser) return { html: html, stats: stats };
    var doc = new Parser().parseFromString(String(html), 'text/html');
    await translateDomAsync(doc.body, opts);
    return { html: doc.body.innerHTML, stats: stats };
  }

  function restoreDom(root) {
    root = root || (g.document && g.document.body);
    var arr = root && restored.get(root);
    if (!arr) return 0;
    var n = 0;
    arr.forEach(function (it) { try { it.node.nodeValue = it.original; doneNodes.delete(it.node); n++; } catch (e) {} });
    restored.set(root, []);
    stats.restored += n;
    return n;
  }

  function translateHtml(html, opts) {
    opts = opts || {};
    var win = g.document ? g.document.defaultView : null;
    var Parser = win && win.DOMParser ? win.DOMParser : (g.DOMParser || null);
    if (!Parser) return { html: html, stats: stats };
    var doc = new Parser().parseFromString(String(html), 'text/html');
    translateDom(doc.body, opts);
    return { html: doc.body.innerHTML, stats: stats };
  }

  function observe(root, opts) {
    opts = opts || {};
    if (!g.MutationObserver) return { stop: function () {} };
    var busy = false, timer = null;
    function run() {
      if (busy) return;
      busy = true;
      try { translateDom(root, opts); } finally { setTimeout(function () { busy = false; }, 30); }
    }
    var mo = new g.MutationObserver(function (muts) {
      if (busy) return;
      var worth = false;
      for (var i = 0; i < muts.length; i++) {
        var m = muts[i];
        if (m.type === 'characterData') { if (!produced[m.target.nodeValue]) worth = true; }
        else if (m.addedNodes && m.addedNodes.length) {
          for (var j = 0; j < m.addedNodes.length; j++) { if (m.addedNodes[j].nodeType === 1 || m.addedNodes[j].nodeType === 3) { worth = true; break; } }
        }
      }
      if (!worth) return;
      clearTimeout(timer);
      timer = setTimeout(run, 120);
    });
    mo.observe(root, { childList: true, subtree: true, characterData: true });
    return { stop: function () { clearTimeout(timer); mo.disconnect(); } };
  }

  function setGlossary(host, pairs) {
    glossary[host || 'local'] = pairs || {};
    save();
  }
  function getGlossary(host) { return glossary[host || 'local'] || {}; }
  function clearCache() { tm = {}; produced = {}; save(); }
  function tmSize() { return Object.keys(tm).length; }
  function resetStats() { stats = { runs: 0, nodes: 0, translated: 0, cached: 0, skipped: 0, errors: 0, restored: 0 }; }
  function getStats() { return stats; }

  load();

  g.CoreWeb = {
    version: '2.0.0',
    translateDom: translateDom,
    translateDomAsync: translateDomAsync,
    translateHtml: translateHtml,
    translateHtmlAsync: translateHtmlAsync,
    translateTextAsync: translateTextAsync,
    observe: observe,
    restoreDom: restoreDom,
    setGlossary: setGlossary,
    getGlossary: getGlossary,
    clearCache: clearCache,
    tmSize: tmSize,
    resetStats: resetStats,
    getStats: getStats,
    _internals: { buildRuns: buildRuns, protect: protect, unprotect: unprotect, onlySymbols: onlySymbols, normal: normal }
  };
})(typeof window !== 'undefined' ? window : globalThis);
