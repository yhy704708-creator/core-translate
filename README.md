# Core Translate — حزمة الموقع الكاملة

## التشغيل
افتح index.html مباشرة، أو ارفع المجلد على Cloudflare Pages كما هو.

الملفات:
- index.html — الموقع (تبويبات: البداية، التجربة، التوثيق، API، English)
- core-translate.js — النواة (كشف لغة، تحميل قاموس، ترجمة، بدائل)
- ar-en-dict.txt — القاموس: 53,452 كلمة عربية، كل واحدة مع أعلى 3 ترجمات
- ar-en-examples.txt — 120,000 مثال سياقي (قبل|كلمة|بعد|ترجمة)

## صيغة القاموس
كلمة|c1;c2;c3

## الاستخدام
```
<script src="core-translate.js"></script>
<script>
await CoreTranslate.loadDict('ar>en','ar-en-dict.txt');
const r = CoreTranslate.translate('أنا ذاهب إلى البيت',{to:'en'});
console.log(r.text, r.stats.coverage);
</script>
```

## ملاحظة
الترجمة حاليًا قاموسية (كلمة بكلمة) مع بدائل ونسبة تغطية. الطبقة العصبية للسياق لسه محتاجة تدريب أطول.
