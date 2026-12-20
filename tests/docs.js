/* اختبار خط المستندات: TXT / HTML / DOCX حقيقي (zip) مع الحفاظ على الترتيب */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const dir = path.join(__dirname, '..');

const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://example.com', runScripts: 'outside-only' });
const w = dom.window;
['Blob', 'Response', 'DecompressionStream', 'CompressionStream', 'TextDecoder', 'TextEncoder'].forEach((k) => { if (global[k]) w[k] = global[k]; });
w.fetch = (u) => Promise.resolve({
  headers: { get: () => null },
  text: () => Promise.resolve(fs.readFileSync(path.join(dir, u), 'utf8')),
  json: () => Promise.resolve(JSON.parse(fs.readFileSync(path.join(dir, u), 'utf8')))
});
for (const f of ['neuron.js', 'core-translate.js', 'web-translate.js', 'docs.js']) w.eval(fs.readFileSync(path.join(dir, f), 'utf8'));

const CT = w.CoreTranslate, CW = w.CoreWeb, CD = w.CoreDocs;
const AR = /[\u0600-\u06FF]/;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' | ' + x : '')); } };

function makeFile(name, text) {
  const b = Buffer.from(text, 'utf8');
  return { name, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length), text: async () => text, size: b.length };
}
function makeDocx(paragraphs) {
  const body = paragraphs.map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`).join('');
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`;
  return Buffer.from(new Uint8Array(0)); // placeholder, built async below
}
async function buildDocx(paragraphs) {
  const body = paragraphs.map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`).join('');
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`;
  const blob = CD.zipStore([
    { name: 'word/document.xml', data: new w.TextEncoder().encode(xml) },
    { name: '[Content_Types].xml', data: new w.TextEncoder().encode('<?xml version="1.0"?><Types/>') }
  ]);
  return Buffer.from(await blob.arrayBuffer());
}

(async () => {
  await CT.loadDict('en>ar', 'en-ar-dict.txt');
  await CT.loadExtra('en>ar', 'en-ar-tech.txt');
  await CT.loadExtra('en>ar', 'en-core.txt');
  await CT.loadPhrases('en>ar', 'en-ar-phrases.txt');

  /* TXT */
  const txt = 'The students study in the universities.\n\nThe government announced a new plan yesterday.\n\nMachine learning is changing the user interface.';
  let progress = 0;
  const txtOut = await CD.translateTextFile(txt, { to: 'ar' }, (p) => { progress = p; });
  ok('txt translated', AR.test(txtOut), txtOut.slice(0, 80));
  ok('txt paragraph order kept', txtOut.split(/\n{2,}/).length === 3, String(txtOut.split(/\n{2,}/).length));
  ok('txt progress reached 1', progress === 1, String(progress));

  /* HTML */
  const html = '<article><h2>Overview</h2><p>Read the <a href="/guide">full guide</a> before you start.</p><table><tr><td>First item</td></tr></table></article>';
  const htmlOut = await CD.translateHtmlFile(html, { to: 'ar' });
  ok('html structure kept', /<article>/.test(htmlOut) && /<h2>/.test(htmlOut) && /<table>/.test(htmlOut) && /href="\/guide"/.test(htmlOut));
  ok('html text translated', AR.test(htmlOut.replace(/<[^>]+>/g, ' ')), htmlOut.slice(0, 100));

  /* DOCX */
  const docxBuf = await buildDocx([
    'The students study in the universities.',
    'The government announced a new plan yesterday.',
    'Machine learning is changing the user interface.'
  ]);
  const docxBlob = await CD.translateDocx(docxBuf.buffer.slice(docxBuf.byteOffset, docxBuf.byteOffset + docxBuf.length), { to: 'ar' });
  const outBuf = Buffer.from(await docxBlob.arrayBuffer());
  const zip = await CD.unzip(outBuf.buffer.slice(outBuf.byteOffset, outBuf.byteOffset + outBuf.length));
  const outXml = new w.TextDecoder().decode(await zip.read('word/document.xml'));
  ok('docx valid zip with both entries', zip.names.length === 2, zip.names.join(','));
  ok('docx paragraphs kept', (outXml.match(/<w:p>/g) || []).length === 3, String((outXml.match(/<w:p>/g) || []).length));
  ok('docx text translated', AR.test(outXml) && !/The students study/.test(outXml), outXml.slice(0, 160));
  ok('docx content types kept', !!zip.names.find((n) => n === '[Content_Types].xml'));

  /* نوع الملف */
  ok('kind detection', CD.kindOf({ name: 'a.docx' }) === 'docx' && CD.kindOf({ name: 'a.pdf' }) === 'pdf' && CD.kindOf({ name: 'a.txt' }) === 'txt');

  /* translateFile عبر الواجهة */
  const f = makeFile('book.txt', txt);
  const res = await CD.translateFile(f, { to: 'ar' }, () => {});
  ok('translateFile txt name', res.name === 'book-ar.txt', res.name);
  ok('translateFile blob is arabic', AR.test(await res.blob.text()));

  console.log(`DOCS ${pass}/${pass + fail} (${Math.round(pass / (pass + fail) * 100)}%)`);
  process.exit(fail ? 1 : 0);
})();
