# إعداد حساب المشرف ونشر القواعد

الترتيب مهم: **اضبط الـ claim أولاً ثم انشر القواعد**، وإلا ستفقد صلاحية الإدارة على Firestore و Storage.

## 1) إضافة النطاق في Firebase
Firebase Console > Authentication > Settings > Authorized domains > أضف `a75m3d.github.io`.
بدونه لا تُرسل رسائل التأكيد وإعادة التعيين (الخطأ `auth/unauthorized-continue-uri`).

## 2) منح صلاحية المشرف (custom claim)
استخدم `scripts/set-admin-claim.mjs` (التعليمات داخل الملف). يحتاج ملف Service Account من
Project settings > Service accounts > Generate new private key. هذا الملف سري ولا يُرفع للمستودع.

    node set-admin-claim.mjs admin@your-real-email.com --verify

ثم سجّل الخروج وادخل مجدداً.

## 3) متغير بريد المشرف في النشر (اختياري)
الواجهة تتعرف على المشرف بالـ claim. إن أردت أيضاً مطابقة البريد في الواجهة فقط، أضف المتغير
`VITE_ADMIN_EMAIL` في GitHub: Settings > Secrets and variables > Actions > Variables،
ثم مرّره في خطوة Build داخل `.github/workflows/deploy.yml`:

    env:
      VITE_ADMIN_EMAIL: ${{ vars.VITE_ADMIN_EMAIL }}

الأمان الفعلي مصدره القواعد والـ claim وليس هذا المتغير.

## 4) نشر القواعد
النشر عبر GitHub Pages لا ينشر القواعد. نفّذها بنفسك:

    npm i -g firebase-tools
    firebase login
    firebase deploy --only firestore:rules,storage

## 5) ملاحظات معروفة
- روابط ملفات PDF داخل وثائق `courses` عامة القراءة، فمن يعرف الرابط يفتحه. الحل الكامل يتطلب نقلها
  إلى مجموعة فرعية محمية بالاشتراك (مخطط لمرحلة لاحقة).
- تصحيح الامتحانات وقفل المحاولات ما زالا في الواجهة؛ الحل الآمن يحتاج كوداً على الخادم (Cloud Functions
  على خطة Blaze). حتى ذلك الحين قواعد `attempts` و`results` و`progress` تمنع الكتابة من العميل.
