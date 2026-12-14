# Knooz Tibb

منصة تعليمية عربية لطلاب الطب مبنية على Vite + React + TypeScript + Tailwind CSS.

## التقنية

- React + TypeScript + Vite
- Tailwind CSS بنسبة بصرية يغلب عليها الأبيض مع تركوازي طبي كهوية أساسية
- Lucide React
- Firebase Authentication / Firestore / Storage
- Dexie.js فوق IndexedDB للتقدم المحلي والعمل دون اتصال
- vite-plugin-pwa للتثبيت وتشغيل التطبيق offline

## التشغيل

```bash
npm install
npm run dev
npm run build
```

## الوثائق الهندسية

قواعد التطوير الدائمة موجودة في [AI_DEVELOPMENT_RULES.md](./AI_DEVELOPMENT_RULES.md)، مع [ARCHITECTURE.md](./ARCHITECTURE.md) للمعمارية، و[DEPLOYMENT.md](./DEPLOYMENT.md) للنشر والتحقق، و[SECURITY.md](./SECURITY.md) للمخاطر الأمنية، و[CHANGELOG.md](./CHANGELOG.md) لسجل التغييرات.

## تسجيل الدخول

واجهة الدخول والإنشاء موجودة داخل التطبيق. عند توفر Firebase تستخدم Firebase Authentication، وعند عدم توفره يعمل وضع تجريبي محلي لتجربة التدفق.

## لوحة الإدارة السرية

لا يوجد رابط للوحة الإدارة داخل الواجهة العامة. للوصول في بيئة الإدارة افتح:

```text
#/admin-portal-secret-9x
```

افتح بوابة الإدارة من:

```text
https://a75m3d.github.io/knoz-tipp/D.html
```

ثم سجّل بحساب مشرف. لا يظهر رابط الإدارة في الواجهة العامة. في Firebase يجب وضع custom claim باسم `admin: true` للحساب الإداري، وقواعد `firestore.rules` تمنع أي كتابة إدارية بدون هذا claim.

تتضمن البيانات التجريبية محاضرات وملخصات PDF حقيقية داخل `public/pdfs`. تظهر هذه الملفات للطالب المشترك فقط، بينما يمكن للطالب غير المشترك مشاهدة الفيديوهات.

## الامتحانات

منشئ الامتحانات يدعم:

- أسئلة اختيار واحد باستخدام radio.
- أسئلة اختيارات متعددة باستخدام checkbox.
- تحديد الإجابات الصحيحة من لوحة الإدارة.
- تصحيح تلقائي.
- النجاح من 70% فأعلى.
- محاولتان فاشلتان ثم قفل إعادة الاختبار لمدة 5 ساعات.
- حفظ نتيجة الطالب والتقدم كرقم عادي في Firestore عند تفعيل Firebase.

## Firebase
#Eng.Ahmed_Abdoelkreem👻

انسخ `.env.example` إلى `.env.local` وأضف قيم Firebase عند جاهزية المشروع. التطبيق يعمل بالبيانات التجريبية إذا لم توجد القيم.
