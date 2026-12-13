# Changelog

## 2026-12-13 — Account navigation and mandatory PWA update

### Changed

- توحيد سلوك أيقونة الحساب في الشريط العلوي والسفلي، وفتح صفحة الحساب بعد نجاح تسجيل الدخول.
- إصلاح رجوع صفحة الحساب عند حدوث خطأ عرض بحيث يعيد المستخدم فعليًا إلى الرئيسية.
- تحويل PWA من التحديث التلقائي إلى مطالبة تحديث إلزامية عند توفر نسخة جديدة؛ تفعيل العامل المنتظر يتم فقط بعد ضغط المستخدم.
- عدم حذف Cache Storage يدويًا أثناء التحديث؛ يتولى Workbox تنظيف الكاشات القديمة غير المتوافقة.
- إزالة حركات الدخول والانتقال من شاشة الحساب/الدخول وأقسام التنقل، وإرجاع التمرير إلى أعلى الصفحة فور تغيير القسم.

### Verified locally

- `npm run build` ينجح مع TypeScript ويولد عامل خدمة ينتظر رسالة `SKIP_WAITING` بدل التفعيل التلقائي.
- `git diff --check` ينجح.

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
