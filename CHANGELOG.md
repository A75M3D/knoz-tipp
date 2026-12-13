# Changelog

## 2026-12-13 — Production readiness audit

### Fixed and verified locally

- جعل تحميل الكورسات مقيدًا بالسجلات المنشورة مع توافق مؤقت للحقول القديمة.
- فصل خطأ Firestore عن البيانات التجريبية وإضافة إعادة المحاولة والحالة الفارغة حسب المستوى.
- قصر حذف الكاش أثناء التحديث على أسماء Workbox/التطبيق، وعدم حذف localStorage أو IndexedDB.
- منع تكرار إشعار التحديث نفسه، وتقليل انتظار controllerchange إلى حالة وجود عامل منتظر فقط.
- إضافة رؤوس إعادة تحقق لـHTML وService Worker وmanifest وD.html في `vercel.json`.
- إضافة قواعد AI ووثائق المعمارية والنشر والأمان.

### Verified

- `npm run build` وTypeScript.
- بناء PWA وتوليد `sw.js` وmanifest.
- المستودع متزامن مع `origin/main` قبل هذا التغيير.

### Not verified / external

- deployment الفعلي على `knoz-tipp.vercel.app`؛ الربط الحالي لا يثبت أن Vercel يستقبل آخر commit.
- قراءة Firestore الفعلية واختبارات Emulator.
- اختبار متصفح E2E وLighthouse وaccessibility.
- نشر قواعد Firebase أو حماية ImageKit/PDF؛ هذه تحتاج صلاحيات وخطة بيانات.
