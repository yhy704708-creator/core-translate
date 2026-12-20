/* Core Docs — ترجمة المستندات والكتب (DOCX / HTML / TXT / MD / CSV / PDF)
 * يحافظ على ترتيب الصفحات والعناوين والجداول والفقرات، ويترجم على دفعات مع ذاكرة ترجمة.
 */
(function (g) {
  'use strict';

  var MAX_CHARS = 1200;   /* حجم الدفعة */

  /* ---------- أدوات ---------- */
  function dec(buf, enc) { return new TextDecoder(enc || 'utf-8').decode(buf); }
  function enc(str) { return new TextEncoder().encode(str); }

  function crc32(bytes) {
    var table = crc32.table;
    if (!table) {
      table = crc32.table = new Uint32Array(256);
      for (var i = 0; i < 256; i++) {
        var c = i;
        for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
        table[i] = c >>> 0;
      }
    }
    var crc = 0xFFFFFFFF;
    for (var j = 0; j < bytes.length; j++) crc = table[(crc ^ bytes[j]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new Error('no DecompressionStream');
    var ds = new DecompressionStream('deflate-raw');
    var stream = new Blob([bytes]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  /* ---------- قراءة ZIP (DOCX) ---------- */
  async function unzip(buf) {
    var u8 = new Uint8Array(buf), dv = new DataView(buf);
    var eocd = -1;
    for (var i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('not a zip');
    var count = dv.getUint16(eocd + 10, true), cdOff = dv.getUint32(eocd + 16, true);
    var files = {}, p = cdOff;
    for (var n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true);
      var csize = dv.getUint32(p + 20, true);
      var nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), cmtLen = dv.getUint16(p + 32, true);
      var lho = dv.getUint32(p + 42, true);
      var name = dec(u8.subarray(p + 46, p + 46 + nameLen));
      var lNameLen = dv.getUint16(lho + 26, true), lExtra = dv.getUint16(lho + 28, true);
      var dataStart = lho + 30 + lNameLen + lExtra;
      var raw = u8.subarray(dataStart, dataStart + csize);
      files[name] = { method: method, raw: raw };
      p += 46 + nameLen + extraLen + cmtLen;
    }
    return {
      names: Object.keys(files),
      read: async function (name) {
        var f = files[name];
        if (!f) return null;
        if (f.method === 0) return f.raw;
        return await inflateRaw(f.raw);
      },
      raw: files
    };
  }

  /* ---------- كتابة ZIP ---------- */
  function zipStore(entries) {
    var chunks = [], central = [], offset = 0;
    entries.forEach(function (e) {
      var nameBytes = enc(e.name), data = e.data;
      var crc = crc32(data);
      var local = new Uint8Array(30 + nameBytes.length);
      var dv = new DataView(local.buffer);
      dv.setUint32(0, 0x04034b50, true); dv.setUint16(4, 20, true); dv.setUint16(6, 0, true);
      dv.setUint16(8, 0, true); dv.setUint16(10, 0, true); dv.setUint16(12, 0, true);
      dv.setUint32(14, crc, true); dv.setUint32(18, data.length, true); dv.setUint32(22, data.length, true);
      dv.setUint16(26, nameBytes.length, true); dv.setUint16(28, 0, true);
      local.set(nameBytes, 30);
      chunks.push(local, data);
      var c = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(c.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
      cv.setUint16(8, 0, true); cv.setUint16(10, 0, true); cv.setUint16(12, 0, true); cv.setUint16(14, 0, true);
      cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      c.set(nameBytes, 46);
      central.push(c);
      offset += local.length + data.length;
    });
    var cdSize = central.reduce(function (a, c) { return a + c.length; }, 0);
    var end = new Uint8Array(22); var ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
    ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
    return new Blob(chunks.concat(central, [end]), { type: 'application/octet-stream' });
  }

  /* ---------- الترجمة على دفعات ---------- */
  function translator(opts) {
    var engine = g.CoreTranslate;
    var cache = opts.cache || (opts.cache = {});
    return function (text) {
      var s = String(text);
      if (!s.trim()) return s;
      if (cache[s]) return cache[s];
      var out;
      try {
        var r = engine.translate(s, { to: opts.to, glossary: opts.glossary, context: opts.context });
        out = (r && r.text) ? r.text : s;
      } catch (e) { out = s; }
      cache[s] = out;
      return out;
    };
  }

  function batcher(blocks, fn, onProgress) {
    /* blocks: [{text, apply}] — نجمع حتى MAX_CHARS ثم نترجم */
    var out = [], i = 0, buf = [], size = 0;
    function flush() {
      if (!buf.length) return;
      buf.forEach(function (b) { out.push(fn(b.text)); });
      buf = []; size = 0;
      if (onProgress) onProgress(Math.min(1, i / blocks.length));
    }
    for (i = 0; i < blocks.length; i++) {
      buf.push(blocks[i]); size += blocks[i].text.length;
      if (size >= MAX_CHARS) flush();
    }
    flush();
    if (onProgress) onProgress(1);
    return out;
  }

  /* ترجمة مسبقة بالنموذج العصبي: تملأ ذاكرة الترجمة المؤقتة، ثم يمر المسار المتزامن عليها */
  async function prefetch(texts, opts, onProgress) {
    var cache = opts.cache || (opts.cache = {});
    var engine = g.CoreTranslate;
    if (!engine || !engine.translateAsync) return 0;
    var list = (texts || []).filter(function (t) { return t && /[A-Za-z\u0600-\u06FF]/.test(t) && !cache[t]; });
    var n = 0;
    for (var i = 0; i < list.length; i++) {
      try {
        var r = await engine.translateAsync(list[i], { to: opts.to, neural: true, glossary: opts.glossary });
        if (r && r.text) { cache[list[i]] = r.text; n++; if (r.source) opts.lastSource = r.source; }
      } catch (e) {}
      if (onProgress) onProgress((i + 1) / list.length);
    }
    opts.neuralCount = (opts.neuralCount || 0) + n;
    return n;
  }

  /* ---------- TXT / MD / CSV ---------- */
  function translateTextFile(text, opts, onProgress) {
    var parts = String(text).split(/\n{2,}/);
    var tr = translator(opts);
    var res = batcher(parts.map(function (p) { return { text: p }; }), function (p) { return tr(p); }, onProgress);
    return res.join('\n\n');
  }

  /* ---------- HTML ---------- */
  function translateHtmlFile(html, opts, onProgress) {
    var Parser = g.DOMParser;
    var doc = new Parser().parseFromString(String(html), 'text/html');
    var web = g.CoreWeb;
    if (web && web.translateDom) {
      web.translateDom(doc.body, { to: opts.to, glossary: opts.glossary, brands: opts.brands });
      if (onProgress) onProgress(1);
      return '<!doctype html>\n' + doc.documentElement.outerHTML;
    }
    return html;
  }

  /* ---------- DOCX ---------- */
  async function translateDocx(buf, opts, onProgress) {
    var zip = await unzip(buf);
    var xmlBytes = await zip.read('word/document.xml');
    if (!xmlBytes) throw new Error('document.xml غير موجود');
    var xml = dec(xmlBytes);
    var tr = translator(opts);

    function translatePara(pXml) {
      var runs = [], rt = /<w:t(\s[^>]*)?>([\s\S]*?)<\/w:t>/g, t;
      while ((t = rt.exec(pXml))) runs.push({ text: t[2], attrs: t[1] || '' });
      if (!runs.length) return pXml;
      var joined = runs.map(function (r) { return r.text; }).join('');
      if (!joined.trim() || !/[A-Za-z\u0600-\u06FF]/.test(joined)) return pXml;
      var outText = tr(joined);
      var idx = 0;
      return pXml.replace(/<w:t(\s[^>]*)?>[\s\S]*?<\/w:t>/g, function (full, attrs) {
        var val = idx === 0 ? escapeXml(outText) : '';
        var a = attrs || '';
        if (idx === 0 && val !== val.trim()) a = a.replace(/\sxml:space="[^"]*"/, '') + ' xml:space="preserve"';
        idx++;
        return '<w:t' + a + '>' + val + '</w:t>';
      });
    }

    var out = '', last = 0, count = 0, total = 0;
    var reAll = /<w:p\b[\s\S]*?<\/w:p>/g, mm;
    while ((mm = reAll.exec(xml))) total++;
    var re = /<w:p\b[\s\S]*?<\/w:p>/g, m;
    while ((m = re.exec(xml))) {
      out += xml.slice(last, m.index) + translatePara(m[0]);
      last = m.index + m[0].length;
      count++;
      if (onProgress) onProgress(count / Math.max(1, total));
    }
    out += xml.slice(last);
    xml = out;

    var entries = [];
    for (var i = 0; i < zip.names.length; i++) {
      var name = zip.names[i];
      var data = name === 'word/document.xml' ? enc(xml) : await zip.read(name);
      entries.push({ name: name, data: data });
    }
    return zipStore(entries);
  }

  function escapeXml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /* ---------- PDF (نصي) ---------- */
  async function loadPdfJs() {
    if (g.pdfjsLib) return g.pdfjsLib;
    var url = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.7.76/build/pdf.min.mjs';
    var mod = await import(/* webpackIgnore: true */ url);
    mod.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.7.76/build/pdf.worker.min.mjs';
    g.pdfjsLib = mod;
    return mod;
  }

  async function extractPdf(buf, onProgress) {
    var pdfjs = await loadPdfJs();
    var doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
    var pages = [];
    for (var p = 1; p <= doc.numPages; p++) {
      var page = await doc.getPage(p);
      var content = await page.getTextContent();
      var text = content.items.map(function (it) { return it.str; }).join(' ').replace(/\s{2,}/g, ' ').trim();
      pages.push({ page: p, text: text, scanned: text.length < 20 });
      if (onProgress) onProgress(p / doc.numPages);
    }
    return pages;
  }

  function renderPdf(pages, opts) {
    var tr = translator(opts);
    var html = ['<!doctype html><html><head><meta charset="utf-8"><title>' + escapeXml(opts.title || 'ترجمة PDF') + '</title></head><body>'];
    for (var i = 0; i < pages.length; i++) {
      var pg = pages[i];
      html.push('<section data-page="' + pg.page + '"><h3>صفحة ' + pg.page + (pg.scanned ? ' — تحتاج OCR' : '') + '</h3>');
      if (pg.text) html.push('<p>' + escapeXml(tr(pg.text)) + '</p>');
      html.push('</section>');
    }
    html.push('</body></html>');
    return { html: html.join('\n'), pages: pages.length, scanned: pages.filter(function (x) { return x.scanned; }).map(function (x) { return x.page; }) };
  }

  async function translatePdf(buf, opts, onProgress) {
    var pages = await extractPdf(buf, onProgress);
    return renderPdf(pages, opts);
  }

  async function translatePdfAsync(buf, opts, onProgress) {
    var pages = await extractPdf(buf, function (f) { if (onProgress) onProgress(f * 0.5); });
    await prefetch(pages.map(function (p) { return p.text; }), opts, function (f) { if (onProgress) onProgress(0.5 + f * 0.3); });
    var r = renderPdf(pages, opts);
    if (onProgress) onProgress(1);
    return r;
  }

  /* ---------- الواجهة ---------- */
  function kindOf(file) {
    var n = (file && file.name || '').toLowerCase();
    if (/\.docx$/.test(n)) return 'docx';
    if (/\.html?$/.test(n)) return 'html';
    if (/\.(txt|md|csv)$/.test(n)) return 'txt';
    if (/\.pdf$/.test(n)) return 'pdf';
    return 'unknown';
  }

  async function translateFile(file, opts, onProgress) {
    opts = opts || {};
    opts.to = opts.to || 'ar';
    var kind = kindOf(file);
    var base = (file.name || 'document').replace(/\.[^.]+$/, '');
    var outName = base + '-ar.' + (kind === 'docx' ? 'docx' : kind === 'pdf' ? 'html' : kind === 'html' ? 'html' : 'txt');
    if (kind === 'docx') {
      var blob = await translateDocx(await file.arrayBuffer(), opts, onProgress);
      return { blob: blob, name: base + '-ar.docx', kind: kind };
    }
    if (kind === 'pdf') {
      var res = await translatePdf(await file.arrayBuffer(), opts, onProgress);
      return { blob: new Blob([res.html], { type: 'text/html;charset=utf-8' }), name: base + '-ar.html', kind: kind, scanned: res.scanned };
    }
    var text = await file.text();
    var out = kind === 'html' ? translateHtmlFile(text, opts, onProgress) : translateTextFile(text, opts, onProgress);
    return { blob: new Blob([out], { type: 'text/plain;charset=utf-8' }), name: outName, kind: kind };
  }

  /* ---------- المسار العصبي ---------- */
  async function translateTextFileAsync(text, opts, onProgress) {
    var parts = String(text).split(/\n{2,}/);
    await prefetch(parts, opts, function (f) { if (onProgress) onProgress(f * 0.85); });
    var out = translateTextFile(text, opts, function (f) { if (onProgress) onProgress(0.85 + f * 0.15); });
    return out;
  }

  async function translateHtmlFileAsync(html, opts, onProgress) {
    var Parser = g.DOMParser;
    var doc = new Parser().parseFromString(String(html), 'text/html');
    var web = g.CoreWeb;
    if (web && web.translateDomAsync) {
      await web.translateDomAsync(doc.body, { to: opts.to, glossary: opts.glossary, brands: opts.brands,
        onProgress: function (f) { if (onProgress) onProgress(f); } });
      return '<!doctype html>\n' + doc.documentElement.outerHTML;
    }
    return translateHtmlFile(html, opts, onProgress);
  }

  async function translateDocxAsync(buf, opts, onProgress) {
    var zip = await unzip(buf);
    var xmlBytes = await zip.read('word/document.xml');
    var xml = xmlBytes ? dec(xmlBytes) : '';
    var texts = [];
    var re = /<w:p[\s>][\s\S]*?<\/w:p>/g, m;
    while ((m = re.exec(xml))) {
      var runs = [], rt = /<w:t(\s[^>]*)?>([\s\S]*?)<\/w:t>/g, t;
      while ((t = rt.exec(m[0]))) runs.push(t[2]);
      var joined = runs.join('');
      if (joined.trim()) texts.push(joined);
    }
    await prefetch(texts, opts, function (f) { if (onProgress) onProgress(f * 0.85); });
    var out = await translateDocx(buf, opts, function (f) { if (onProgress) onProgress(0.85 + f * 0.15); });
    return out;
  }

  async function translateFileAsync(file, opts, onProgress) {
    opts = opts || {};
    opts.to = opts.to || 'ar';
    var kind = kindOf(file);
    var base = (file.name || 'document').replace(/\.[^.]+$/, '');
    if (kind === 'docx') {
      var blob = await translateDocxAsync(await file.arrayBuffer(), opts, onProgress);
      return { blob: blob, name: base + '-ar.docx', kind: kind, source: opts.lastSource };
    }
    if (kind === 'pdf') {
      var res = await translatePdfAsync(await file.arrayBuffer(), opts, onProgress);
      return { blob: new Blob([res.html], { type: 'text/html;charset=utf-8' }), name: base + '-ar.html', kind: kind, scanned: res.scanned, source: opts.lastSource };
    }
    var text = await file.text();
    var out = kind === 'html' ? await translateHtmlFileAsync(text, opts, onProgress) : await translateTextFileAsync(text, opts, onProgress);
    return { blob: new Blob([out], { type: 'text/plain;charset=utf-8' }), name: base + '-ar.' + (kind === 'html' ? 'html' : 'txt'), kind: kind, source: opts.lastSource };
  }

  g.CoreDocs = {
    version: '1.0.0',
    kindOf: kindOf,
    translateFile: translateFile,
    translateFileAsync: translateFileAsync,
    translateTextFileAsync: translateTextFileAsync,
    translateHtmlFileAsync: translateHtmlFileAsync,
    translateDocxAsync: translateDocxAsync,
    translatePdfAsync: translatePdfAsync,
    prefetch: prefetch,
    translateTextFile: translateTextFile,
    translateHtmlFile: translateHtmlFile,
    translateDocx: translateDocx,
    translatePdf: translatePdf,
    unzip: unzip,
    zipStore: zipStore
  };
})(typeof window !== 'undefined' ? window : globalThis);
