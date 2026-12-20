/* Core NMT Worker — يشغّل النموذج العصبي خارج الخيط الرئيسي
   الصفحة لا تتجمد أثناء تنزيل ONNX أو أثناء الاستنتاج.
   البروتوكول:
     → {type:'init', pair, cdn}            ← {type:'ready', pair} | {type:'error', pair, message}
     → {type:'progress'} غير مطلوب
     → {type:'translate', id, text, pair}  ← {type:'result', id, text, ms, pair} | {type:'fail', id, message}
     → {type:'status'}                     ← {type:'status', pairs}
   الاستنتاج يُنفَّذ واحدًا بعد الآخر حتى لا تتزاحم الطلبات على نفس الجلسة. */
(function (self) {
  'use strict';

  var MODELS = {
    'en>ar': 'Xenova/opus-mt-en-ar',
    'ar>en': 'Xenova/opus-mt-ar-en'
  };
  var DEFAULT_CDN = 'https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2';

  var lib = null;
  var cdn = DEFAULT_CDN;
  var pipes = {};          // pair -> pipeline
  var loading = {};        // pair -> Promise
  var queue = Promise.resolve();
  var served = 0;

  function post(msg) { self.postMessage(msg); }

  /* مصنع خط الأنابيب: يُستبدل في الاختبارات بمصنع وهمي */
  function factory() {
    if (self.__nmtPipelineFactory) return self.__nmtPipelineFactory;
    return async function (pair, onProgress) {
      if (!lib) {
        var mod = await import(cdn + '/dist/transformers.min.js');
        mod.env.allowLocalModels = false;
        mod.env.useBrowserCache = true;
        if (mod.env.backends && mod.env.backends.onnx && mod.env.backends.onnx.wasm) {
          mod.env.backends.onnx.wasm.numThreads = 1;
        }
        lib = mod;
      }
      return lib.pipeline('translation', MODELS[pair], {
        quantized: true,
        progress_callback: function (p) { if (p) onProgress(p); }
      });
    };
  }

  function ensurePair(pair) {
    if (pipes[pair]) return Promise.resolve(pipes[pair]);
    if (loading[pair]) return loading[pair];
    loading[pair] = Promise.resolve()
      .then(function () { return factory()(pair, function (p) { post({ type: 'progress', pair: pair, p: p }); }); })
      .then(function (pipe) {
        if (!pipe) throw new Error('pipeline unavailable');
        pipes[pair] = pipe;
        delete loading[pair];
        post({ type: 'ready', pair: pair });
        return pipe;
      })
      .catch(function (e) {
        delete loading[pair];
        post({ type: 'error', pair: pair, message: String(e && e.message || e) });
        throw e;
      });
    return loading[pair];
  }

  function run(id, text, pair) {
    queue = queue.then(async function () {
      var t0 = Date.now();
      try {
        var pipe = await ensurePair(pair);
        var out = await pipe(String(text), { max_new_tokens: 512 });
        var s = (out && out[0] && (out[0].translation_text || out[0].generated_text)) || '';
        served++;
        post({
          type: s ? 'result' : 'fail',
          id: id,
          text: s.trim(),
          ms: Date.now() - t0,
          pair: pair,
          message: s ? undefined : 'empty output'
        });
      } catch (e) {
        post({ type: 'fail', id: id, message: String(e && e.message || e) });
      }
    });
    return queue;
  }

  self.onmessage = function (ev) {
    var m = ev && ev.data || {};
    if (m.type === 'init') {
      if (m.cdn) cdn = m.cdn;
      if (!MODELS[m.pair]) { post({ type: 'error', pair: m.pair, message: 'unknown pair' }); return; }
      ensurePair(m.pair).catch(function () {});
      return;
    }
    if (m.type === 'translate') {
      if (!MODELS[m.pair]) { post({ type: 'fail', id: m.id, message: 'unknown pair' }); return; }
      run(m.id, m.text, m.pair);
      return;
    }
    if (m.type === 'status') {
      post({ type: 'status', pairs: Object.keys(pipes), served: served });
    }
  };

  post({ type: 'boot' });
})(typeof self !== 'undefined' ? self : this);
