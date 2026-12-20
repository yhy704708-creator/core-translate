/* Core Translate — الطبقة الصوتية الحية (المرحلة الرابعة)
   ---------------------------------------------------------
   مبدأ التصميم: التعرف على الصوت منفصل تمامًا عن محرك الترجمة.
   - CoreLive.session()  : يستقبل نصًا متغيرًا ويعيد ترجمة بثلاث حالات
                           partial / revised / final مع قياس الأزمنة.
   - CoreLive.listen()   : محوّل Speech Recognition (Web Speech API) يوصل
                           النص المتغير إلى الجلسة. لا يترجم شيئًا بنفسه.
   لا تُترجم الكلمة فور وصولها كأنها نهائية: كل نص جارٍ يُعاد تفسيره
   كوحدة واحدة كلما ظهر سياق جديد، والقطعة تُثبّت فقط عند اكتمال معناها.
*/
(function (global) {
  'use strict';

  var VERSION = '4.0.0';

  var CFG = {
    finalizeAfterMs: 900,     /* سكون بعد نهاية جملة → تثبيت */
    maxSegmentChars: 260,     /* قطعة أطول من كذا تُثبّت تلقائيًا */
    minChars: 1
  };

  function now() {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  }

  function words(s) {
    return String(s == null ? '' : s).trim().split(/\s+/).filter(Boolean);
  }

  function isPrefixWords(a, b) {
    if (a.length > b.length) return false;
    for (var i = 0; i < a.length; i++) { if (a[i] !== b[i]) return false; }
    return true;
  }

  function endsSentence(s) {
    return /[.!?؟…]["'”’)\]]?\s*$/.test(String(s || '').trim());
  }

  function normSpace(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  }

  /* ---------------------------------------------------------------- session */
  function session(opts) {
    opts = opts || {};
    var to = opts.to || 'ar';
    var from = opts.from || (to === 'ar' ? 'en' : 'ar');
    var cfg = { finalizeAfterMs: opts.finalizeAfterMs != null ? opts.finalizeAfterMs : CFG.finalizeAfterMs,
                maxSegmentChars: opts.maxSegmentChars || CFG.maxSegmentChars };

    var translateFn = opts.translate || function (src) {
      if (typeof global.CoreTranslate === 'undefined') return { text: src };
      return global.CoreTranslate.translate(src, { to: to });
    };

    var closed = [];      /* القطع المثبتة */
    var open = null;      /* القطعة الجارية */
    var timer = null;
    var listening = { change: [], metrics: [] };
    var m = {
      startedAt: null, firstPartialMs: null, lastRevisionMs: null,
      finalizeMs: null, revisions: 0, segments: 0, chars: 0
    };

    function emit(ev, payload) {
      (listening[ev] || []).forEach(function (f) { try { f(payload); } catch (e) {} });
    }

    function tr(src) {
      try {
        var r = translateFn(src);
        if (r && typeof r === 'object') return normSpace(r.text);
        return normSpace(r);
      } catch (e) { return ''; }
    }

    function stopTimer() { if (timer) { clearTimeout(timer); timer = null; } }

    function scheduleFinalize() {
      stopTimer();
      if (!cfg.finalizeAfterMs) return;
      timer = setTimeout(function () { timer = null; finalize('silence'); }, cfg.finalizeAfterMs);
      if (timer && timer.unref) timer.unref();
    }

    /* الحالة تُحسب من مقارنة الترجمة الجديدة بالسابقة:
       - النص الجديد يبدأ بكلمات الترجمة السابقة → partial (إضافة فقط)
       - غير ذلك → revised (تغيّر معنى ما ظهر) */
    function classify(prevT, nextT) {
      if (!prevT) return 'partial';
      if (prevT === nextT) return 'partial';
      if (isPrefixWords(words(prevT), words(nextT))) return 'partial';
      return 'revised';
    }

    function phraseReason(src) {
      /* هل اكتملت عبارة معروفة في آخر النص؟ (looking → looking forward to) */
      try {
        if (typeof global.CoreTerms !== 'undefined' && global.CoreTerms.lookup) {
          var tail = words(src).slice(-5).join(' ');
          var hit = global.CoreTerms.lookup(tail, to);
          if (hit) return 'phrase:' + hit.term;
        }
      } catch (e) {}
      return null;
    }

    function update(text, o) {
      o = o || {};
      var src = normSpace(text);
      if (!src) return state();
      if (m.startedAt === null) m.startedAt = now();

      if (!open) {
        open = { id: closed.length + 1, source: '', translation: '', prevTranslation: '',
                 state: 'partial', reason: 'new', revisions: 0, tFirst: null, tLast: null,
                 issues: [] };
      }
      var t = now();
      var prevT = open.translation;
      var nextT = tr(src);
      open.source = src;
      open.prevTranslation = prevT;
      open.translation = nextT;
      open.state = classify(prevT, nextT);
      open.reason = open.state === 'revised' ? (phraseReason(src) || 'context') : 'append';
      if (open.state === 'revised') { open.revisions++; m.revisions++; }
      if (nextT && open.tFirst === null) { open.tFirst = t - m.startedAt; m.firstPartialMs = open.tFirst; }
      open.tLast = t - m.startedAt;
      if (open.state === 'revised') m.lastRevisionMs = open.tLast;
      m.chars = src.length;

      if (o.final) { finalize('asr-final'); }
      else if (endsSentence(src) || src.length >= cfg.maxSegmentChars) { scheduleFinalize(); }
      else { stopTimer(); }

      emit('change', state());
      return state();
    }

    function finalize(why) {
      stopTimer();
      if (!open || !open.translation) return state();
      open.state = 'final';
      open.reason = why || 'final';
      open.issues = verify(open.source, open.translation);
      m.finalizeMs = open.tLast;
      m.segments = closed.push(open);
      open = null;
      emit('metrics', m);
      emit('change', state());
      return state();
    }

    /* تصحيح من وحدة التعرف على الصوت لقطعة أُغلقت بالفعل:
       يُسمح بتعديلها لأن المصدر تغيّر، وتُعلَّم revised لا partial. */
    function correct(id, text) {
      var seg = null;
      for (var i = 0; i < closed.length; i++) if (closed[i].id === id) seg = closed[i];
      if (!seg) return state();
      var src = normSpace(text);
      var nextT = tr(src);
      if (nextT !== seg.translation) {
        seg.prevTranslation = seg.translation;
        seg.translation = nextT;
        seg.source = src;
        seg.state = 'revised';
        seg.reason = 'asr-correction';
        seg.revisions++;
        m.revisions++;
        m.lastRevisionMs = now() - m.startedAt;
        seg.issues = verify(seg.source, seg.translation);
      }
      emit('change', state());
      return state();
    }

    /* فحص ألا يضيع نفي أو رقم */
    function verify(src, out) {
      var issues = [];
      try {
        if (typeof global.CoreTranslate !== 'undefined' && global.CoreTranslate.verifyTranslation) {
          var p = global.CoreTranslate.verifyTranslation(src, out, to);
          (p || []).forEach(function (x) { issues.push(x); });
        }
      } catch (e) {}
      var nums = String(src).match(/\d+(?:[.,]\d+)?/g) || [];
      nums.forEach(function (n) { if (String(out).indexOf(n) < 0) issues.push('رقم ضائع: ' + n); });
      return issues;
    }

    function state() {
      return {
        from: from, to: to,
        open: open ? cloneSeg(open) : null,
        segments: closed.map(cloneSeg),
        metrics: {
          firstPartialMs: m.firstPartialMs,
          lastRevisionMs: m.lastRevisionMs,
          finalizeMs: m.finalizeMs,
          revisions: m.revisions,
          segments: m.segments,
          chars: m.chars
        }
      };
    }

    function cloneSeg(s) {
      return { id: s.id, source: s.source, translation: s.translation, state: s.state,
               reason: s.reason, revisions: s.revisions, issues: s.issues.slice(),
               tFirst: s.tFirst, tLast: s.tLast };
    }

    function flush() { return finalize('flush'); }

    function transcript() {
      var all = closed.map(function (s) { return s.translation; });
      if (open && open.translation) all.push(open.translation);
      return all.filter(Boolean).join(' ');
    }

    function on(ev, fn) { (listening[ev] = listening[ev] || []).push(fn); return sessionApi; }

    function reset() {
      stopTimer();
      closed = []; open = null;
      m = { startedAt: null, firstPartialMs: null, lastRevisionMs: null,
            finalizeMs: null, revisions: 0, segments: 0, chars: 0 };
      emit('change', state());
      return sessionApi;
    }

    var sessionApi = {
      update: update, finalize: flush, flush: flush, correct: correct,
      state: state, transcript: transcript, reset: reset, on: on,
      to: to, from: from
    };
    return sessionApi;
  }

  /* ------------------------------------------------------------------- ASR */
  function asrSupported() {
    return !!(global.SpeechRecognition || global.webkitSpeechRecognition);
  }

  function listen(opts) {
    opts = opts || {};
    var SR = global.SpeechRecognition || global.webkitSpeechRecognition;
    if (!SR) return { ok: false, reason: 'no-asr', session: opts.session || null };
    var sess = opts.session || session(opts);
    var rec = new SR();
    rec.lang = opts.lang || (sess.from === 'en' ? 'en-US' : 'ar-SA');
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    var carry = '';       /* ما ثبت من الجملة الحالية */
    var active = false;

    rec.onresult = function (e) {
      var interim = '', fin = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        var r = e.results[i];
        if (r.isFinal) fin += r[0].transcript;
        else interim += r[0].transcript;
      }
      if (fin) {
        sess.update((carry ? carry + ' ' : '') + fin, { final: true });
        carry = '';
      }
      if (interim) sess.update((carry ? carry + ' ' : '') + interim, {});
    };
    rec.onerror = function (e) { if (opts.onError) opts.onError(e); };
    rec.onend = function () {
      if (active) { try { rec.start(); } catch (e) {} }   /* مستمر */
      else if (opts.onEnd) opts.onEnd();
    };

    function start() { active = true; try { rec.start(); } catch (e) {} return api; }
    function stop() { active = false; try { rec.stop(); } catch (e) {} sess.flush(); return api; }

    var api = { ok: true, session: sess, start: start, stop: stop, recognition: rec };
    return api;
  }

  global.CoreLive = {
    version: VERSION,
    session: session,
    listen: listen,
    asrSupported: asrSupported,
    config: CFG
  };
})(typeof window !== 'undefined' ? window : globalThis);
