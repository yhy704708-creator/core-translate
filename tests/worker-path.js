/* اختبار مسار العامل الخلفي: النموذج العصبي خارج الخيط الرئيسي
   يشغّل nmt-worker.js الحقيقي داخل سياق vm بمصنع خط أنابيب وهمي،
   ويتحقق من البروتوكول، وترتيب الطلبات، والرجوع الآمن عند موت العامل. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra !== undefined ? ' | ' + extra : '')); }
};
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const root = path.join(__dirname, '..');
const workerSrc = fs.readFileSync(path.join(root, 'nmt-worker.js'), 'utf8');

/* ---------- عامل وهمي يشغّل الملف الحقيقي ---------- */
function makeWorker(opts) {
  opts = opts || {};
  const sent = [];
  const listeners = [];
  const sandbox = {
    self: null,
    console,
    setTimeout,
    clearTimeout,
    Promise,
    Date,
    String,
    Object,
    Error,
    JSON
  };
  sandbox.self = {
    postMessage: (m) => { sent.push(m); listeners.forEach(fn => fn({ data: m })); },
    onmessage: null,
    __nmtPipelineFactory: opts.factory || (async (pair, onProgress) => {
      onProgress({ status: 'download', progress: 40 });
      onProgress({ status: 'download', progress: 100 });
      return async (text) => [{ translation_text: 'مترجم:' + text }];
    })
  };
  vm.createContext(sandbox);
  vm.runInContext(workerSrc, sandbox, { filename: 'nmt-worker.js' });
  return {
    sent,
    sandbox,
    onmessage: (m) => sandbox.self.onmessage({ data: m }),
    subscribe: (fn) => listeners.push(fn),
    kill() { sandbox.self.onmessage = null; }
  };
}

/* ---------- جسر Worker للصفحة ---------- */
class FakeWorker {
  constructor(url) {
    this.url = url;
    this.inner = makeWorker(FakeWorker.opts);
    this.onmessage = null;
    this.onerror = null;
    this.dead = false;
    this.inner.subscribe((ev) => { if (this.onmessage) this.onmessage(ev); });
  }
  postMessage(m) {
    if (this.dead) throw new Error('worker is gone');
    setTimeout(() => this.inner.onmessage(m), 1);
  }
  terminate() { this.dead = true; }
}
FakeWorker.opts = {};

(async () => {
  /* ---------- 1) بروتوكول العامل وحده ---------- */
  const w = makeWorker();
  const seen = [];
  w.subscribe((ev) => seen.push(ev.data));
  w.onmessage({ type: 'init', pair: 'en>ar' });
  await sleep(30);
  ok('worker boots', w.sent.some(m => m.type === 'boot'), JSON.stringify(w.sent.map(m => m.type)));
  ok('worker reports ready after init', seen.some(m => m.type === 'ready' && m.pair === 'en>ar'));
  ok('worker streams progress', seen.filter(m => m.type === 'progress').length >= 2);

  w.onmessage({ type: 'translate', id: 7, text: 'hello', pair: 'en>ar' });
  await sleep(40);
  const res = seen.find(m => m.type === 'result' && m.id === 7);
  ok('worker returns translation for the id', !!res && res.text === 'مترجم:hello', JSON.stringify(res));
  ok('worker reports timing', !!res && typeof res.ms === 'number');

  w.onmessage({ type: 'translate', id: 8, text: 'x', pair: 'zz>yy' });
  await sleep(10);
  ok('worker rejects an unknown pair', seen.some(m => m.type === 'fail' && m.id === 8));

  /* ترتيب: ثلاثة طلبات متتالية تصل بنفس الترتيب */
  const order = [];
  const w2 = makeWorker({ factory: async (pair, onProgress) => {
    return async (text) => { await sleep(text === 'a' ? 40 : 5); return [{ translation_text: 'T:' + text }]; };
  } });
  w2.subscribe((ev) => { if (ev.data.type === 'result') order.push(ev.data.text); });
  w2.onmessage({ type: 'init', pair: 'en>ar' });
  await sleep(20);
  w2.onmessage({ type: 'translate', id: 1, text: 'a', pair: 'en>ar' });
  w2.onmessage({ type: 'translate', id: 2, text: 'b', pair: 'en>ar' });
  await sleep(120);
  ok('requests are serialized in order', order.join(',') === 'T:a,T:b', order.join(','));

  /* ---------- 2) الصفحة تستخدم العامل ---------- */
  global.Worker = FakeWorker;
  FakeWorker.opts = {};
  delete globalThis.CoreNMT;
  const pageSandbox = { window: {}, Worker: FakeWorker, performance: { now: () => Date.now() }, setTimeout, clearTimeout, Promise, console, Date, String, Object, Error, JSON, Number, Math };
  pageSandbox.globalThis = pageSandbox;
  pageSandbox.window = pageSandbox;
  vm.createContext(pageSandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'nmt.js'), 'utf8'), pageSandbox, { filename: 'nmt.js' });
  const NMT = pageSandbox.CoreNMT;
  ok('nmt.js exposes the worker controls', typeof NMT.useWorker === 'function' && typeof NMT.isWorkerAlive === 'function');

  const out = await NMT.translate('Hello world', 'ar');
  ok('translate goes through the worker', !!out && out.via === 'worker' && out.text === 'مترجم:Hello world', JSON.stringify(out));
  ok('worker call counted separately', NMT.status().stats.worker === 1 && NMT.status().stats.calls === 1, JSON.stringify(NMT.status().stats));
  ok('worker alive after a call', NMT.isWorkerAlive() === true);

  /* العامل ميت: ترجمة ترجع null من العامل ثم تُسقط للمسار داخل الصفحة (يفشل التحميل هنا) */
  const before = NMT.status().stats.fallbacks;
  NMT.workerUrl('nmt-worker.js');
  const out2 = await NMT.translate('again', 'ar');
  ok('second call still served by the worker', !!out2 && out2.via === 'worker', JSON.stringify(out2));

  /* تعطيل العامل يدويًا */
  NMT.useWorker(false);
  ok('worker can be switched off', NMT.status().worker === false);
  const out3 = await NMT.translate('no worker', 'ar');
  ok('without the worker it falls back to the page path', out3 === null && NMT.status().stats.fallbacks > before, JSON.stringify({ out3, f: NMT.status().stats.fallbacks }));

  /* موت العامل أثناء الطلب: الوعد يُحل بـ null ولا يتعلّق */
  NMT.useWorker(true);
  FakeWorker.opts = { factory: async () => { await sleep(500); return async (t) => [{ translation_text: 'x' }]; } };
  NMT.workerUrl('nmt-worker.js');
  const p = NMT.translate('slow', 'ar');
  await sleep(20);
  const aliveWorker = NMT.status().workerAlive;
  ok('a pending worker call is tracked', aliveWorker === true);
  /* نقتل كل العاملات الحية */
  NMT.useWorker(false);
  const settled = await Promise.race([p.then(() => 'settled'), sleep(2000).then(() => 'hung')]);
  ok('a slow call settles instead of hanging', settled === 'settled', settled);

  console.log(`WORKER ${pass}/${pass + fail} (${Math.round(pass / (pass + fail) * 100)}%)`);
  process.exit(fail ? 1 : 0);
})();
