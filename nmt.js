/* Core NMT — طبقة الترجمة العصبية الحقيقية (Marian/OPUS-MT عبر ONNX + transformers.js)
   - تحميل عند الطلب، مع تخزين مؤقت في المتصفح.
   - نموذج لكل اتجاه على حدة.
   - إن فشل التحميل أو لم يتوفر WebGPU/WASM، يرجع المحرك للقواميس تلقائياً. */
(function (g) {
  'use strict';
  var MODELS = {
    'en>ar': 'Xenova/opus-mt-en-ar',
    'ar>en': 'Xenova/opus-mt-ar-en'
  };
  var CDN = 'https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2';
  var state = {
    enabled: false,
    lib: null,
    pipes: {},
    status: {},   // pair -> idle | loading | ready | error
    error: {},
    stats: { calls: 0, ms: 0, fallbacks: 0, worker: 0 },
    worker: null,          // العامل الخلفي
    workerUrl: 'nmt-worker.js',
    workerDead: false,
    useWorker: true,       // النموذج يعمل خارج الخيط الرئيسي افتراضيًا
    pending: {},           // id -> {resolve, reject, timer}
    seq: 0
  };

  function setStatus(pair, s, err) {
    state.status[pair] = s;
    if (err) state.error[pair] = String(err && err.message || err);
  }

  async function loadLib() {
    if (state.lib) return state.lib;
    var mod = await import(CDN + '/dist/transformers.min.js');
    mod.env.allowLocalModels = false;
    mod.env.useBrowserCache = true;
    if (mod.env.backends && mod.env.backends.onnx && mod.env.backends.onnx.wasm) {
      mod.env.backends.onnx.wasm.numThreads = 1;
    }
    state.lib = mod;
    return mod;
  }

  async function loadPair(pair, onProgress) {
    if (state.pipes[pair]) return state.pipes[pair];
    if (state.status[pair] === 'loading') {
      while (state.status[pair] === 'loading') await new Promise(function (r) { setTimeout(r, 250); });
      return state.pipes[pair] || null;
    }
    setStatus(pair, 'loading');
    try {
      var mod = await loadLib();
      var pipe = await mod.pipeline('translation', MODELS[pair], {
        quantized: true,
        progress_callback: function (p) { if (onProgress && p) onProgress(p); }
      });
      state.pipes[pair] = pipe;
      setStatus(pair, 'ready');
      return pipe;
    } catch (e) {
      setStatus(pair, 'error', e);
      return null;
    }
  }

  /* ---------- العامل الخلفي: النموذج خارج الخيط الرئيسي ---------- */
  function workerSupported() {
    return state.useWorker && !state.workerDead && typeof Worker !== 'undefined';
  }

  function getWorker(onProgress) {
    if (state.worker) return state.worker;
    var w = new Worker(state.workerUrl);
    w.onmessage = function (ev) {
      var m = ev && ev.data || {};
      if (m.type === 'progress') {
        if (state.progressCb) state.progressCb(m.p);
        return;
      }
      if (m.type === 'ready') { setStatus(m.pair, 'ready'); return; }
      if (m.type === 'error') { setStatus(m.pair, 'error', m.message); return; }
      var job = m.id != null ? state.pending[m.id] : null;
      if (!job) return;
      delete state.pending[m.id];
      if (job.timer) clearTimeout(job.timer);
      if (m.type === 'result' && m.text) {
        state.stats.calls++;
        state.stats.worker++;
        state.stats.ms += m.ms || 0;
        job.resolve({ text: m.text, ms: Math.round(m.ms || 0), pair: m.pair, model: MODELS[m.pair], via: 'worker' });
      } else {
        job.resolve(null);
      }
    };
    w.onerror = function () {
      /* العامل مات: ننهي كل الطلبات ونرجع للمسار داخل الصفحة */
      state.workerDead = true;
      state.worker = null;
      Object.keys(state.pending).forEach(function (id) {
        var job = state.pending[id];
        delete state.pending[id];
        if (job.timer) clearTimeout(job.timer);
        job.resolve(null);
      });
    };
    state.worker = w;
    return w;
  }

  function translateInWorker(text, pair, onProgress, timeoutMs) {
    return new Promise(function (resolve) {
      var w;
      try { w = getWorker(); } catch (e) { state.workerDead = true; resolve(null); return; }
      var id = ++state.seq;
      state.progressCb = onProgress || null;
      var timer = setTimeout(function () {
        if (!state.pending[id]) return;
        delete state.pending[id];
        state.workerDead = true;
        resolve(null);
      }, timeoutMs || 180000);
      state.pending[id] = { resolve: resolve, timer: timer };
      try {
        w.postMessage({ type: 'translate', id: id, text: String(text), pair: pair });
      } catch (e) {
        clearTimeout(timer);
        delete state.pending[id];
        state.workerDead = true;
        resolve(null);
      }
    });
  }

  async function translate(text, to, onProgress) {
    var pair = to === 'ar' ? 'en>ar' : 'ar>en';
    if (workerSupported()) {
      var wr = await translateInWorker(text, pair, onProgress);
      if (wr) return wr;
      state.stats.fallbacks++;
    }
    var pipe = await loadPair(pair, onProgress);
    if (!pipe) { state.stats.fallbacks++; return null; }
    var t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    try {
      var out = await pipe(String(text), { max_new_tokens: 512 });
      var ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
      state.stats.calls++;
      state.stats.ms += ms;
      var s = (out && out[0] && (out[0].translation_text || out[0].generated_text)) || '';
      return s ? { text: s.trim(), ms: Math.round(ms), pair: pair, model: MODELS[pair] } : null;
    } catch (e) {
      state.stats.fallbacks++;
      setStatus(pair, 'error', e);
      return null;
    }
  }

  g.CoreNMT = {
    version: '1.1.0',
    models: MODELS,
    enable: function (on) { state.enabled = !!on; return state.enabled; },
    isEnabled: function () { return state.enabled; },
    isReady: function (pair) { return !pair ? Object.keys(state.pipes).length > 0 : state.status[pair] === 'ready'; },
    preload: loadPair,
    translate: translate,
    useWorker: function (on) { state.useWorker = !!on; return state.useWorker; },
    isWorkerAlive: function () { return !!state.worker && !state.workerDead; },
    workerUrl: function (u) { if (u) { state.workerUrl = u; state.worker = null; state.workerDead = false; } return state.workerUrl; },
    status: function () { return { enabled: state.enabled, status: state.status, error: state.error, stats: state.stats, models: MODELS, worker: workerSupported(), workerAlive: !!state.worker && !state.workerDead }; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
