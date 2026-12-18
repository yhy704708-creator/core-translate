/* العصبونة — طبقة اختيار مدرّبة (شبكة صغيرة + موديل لغوي ثنائي) */
(function (root) {
  'use strict';
  var S = { w: null, b: 0, bigrams: null, lambda: 0.55, ready: false };

  function sigmoid(z) { return 1 / (1 + Math.exp(-z)); }
  function logp(p) { return Math.log(Math.max(p, 1e-7)); }

  function load(url) {
    if (S.ready) return Promise.resolve(S);
    return fetch(url).then(function (r) { return r.json(); }).then(function (d) {
      S.w = d.w; S.b = d.b; S.lambda = d.lambda || 0.55;
      S.bigrams = new Map();
      var total = 0, k;
      for (k in d.bigrams) { if (Object.prototype.hasOwnProperty.call(d.bigrams, k)) total += d.bigrams[k]; }
      S.total = total || 1;
      for (k in d.bigrams) { if (Object.prototype.hasOwnProperty.call(d.bigrams, k)) S.bigrams.set(k, d.bigrams[k] / S.total); }
      S.ready = true;
      return S;
    });
  }

  function features(cand, ctx, rank) {
    var words = String(cand).trim().split(/\s+/);
    var overlap = 0;
    if (ctx && ctx.prev) {
      var prev = ctx.prev.toLowerCase();
      var c0 = words[0].toLowerCase();
      if (S.bigrams && (S.bigrams.has(prev + ' ' + c0) || S.bigrams.has(c0 + ' ' + prev))) overlap = 1;
    }
    return [
      1 / rank,
      ctx && ctx.levelPrior ? ctx.levelPrior : 0.5,
      Math.min(3, Math.log(1 + words.length)) / 2,
      overlap,
      /^[A-Z]/.test(String(cand)) ? 1 : 0,
      1 / (rank * rank)
    ];
  }

  function score(cand, ctx, rank) {
    if (!S.ready) return 0;
    var f = features(cand, ctx, rank || 1), z = S.b;
    for (var i = 0; i < f.length; i++) z += S.w[i] * f[i];
    var p = sigmoid(z);
    if (S.bigrams && ctx && ctx.prev) {
      var prev = ctx.prev.toLowerCase(), c0 = String(cand).trim().split(/\s+/)[0].toLowerCase();
      p = p * (1 - S.lambda) + S.lambda * (S.bigrams.get(prev + ' ' + c0) || 0) * 200;
    }
    return p;
  }

  function choose(cands, ctx) {
    if (!cands || !cands.length) return null;
    if (cands.length === 1 || !S.ready) return { pick: cands[0], p: 1, all: cands.map(function (c) { return { c: c, p: 1 / cands.length }; }) };
    var best = cands[0], bestP = -1, all = [];
    for (var i = 0; i < cands.length; i++) {
      var p = score(cands[i], ctx, i + 1);
      all.push({ c: cands[i], p: Math.max(0, Math.min(1, p)) });
      if (p > bestP) { bestP = p; best = cands[i]; }
    }
    return { pick: best, p: Math.max(0, Math.min(1, bestP)), all: all };
  }

  root.Neuron = { version: '0.1', load: load, choose: choose, score: score, state: S };
})(typeof window !== 'undefined' ? window : globalThis);
