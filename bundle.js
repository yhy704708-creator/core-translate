/* يبني حزمة نموذج واحدة لكل اتجاه بصيغة .coremodel (ملف واحد، ليست ZIP) */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const OUT = path.join(__dirname, 'packs');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const MAGIC = 'COREMODEL1';
let n = 0;
for (const id of fs.readdirSync(OUT)) {
  const dir = path.join(OUT, id);
  if (!fs.existsSync(path.join(dir, 'manifest.json'))) continue;
  const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const files = [];
  let off = 0;
  const parts = [];
  for (const f of m.files) {
    const body = fs.readFileSync(path.join(dir, f.name));
    files.push({ name: f.name, kind: f.kind, priority: f.priority, offset: off, length: body.length });
    parts.push(body); off += body.length;
  }
  const head = Buffer.from(JSON.stringify({
    format: MAGIC, id: m.id, from: m.from, to: m.to, title: m.title, version: m.version,
    runner: m.runner, runner_min: m.runner_min, license: m.license || '', source: m.source || '',
    files, totals: m.totals
  }), 'utf8');
  const meta = Buffer.alloc(4); meta.writeUInt32LE(head.length, 0);
  const body = Buffer.concat([Buffer.from(MAGIC + '\n', 'utf8'), meta, head, ...parts]);
  fs.writeFileSync(path.join(dir, 'model.coremodel'), body);
  m.bundle = { name: 'model.coremodel', bytes: body.length, mb: +(body.length / 1048576).toFixed(2), sha256: sha(body) };
  m.model_mb = +(m.totals.bytes / 1048576).toFixed(2);
  m.model_mb_compressed = +(m.totals.brotli / 1048576).toFixed(2);
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(m, null, 2));
  n++;
}
console.log('bundles', n);
