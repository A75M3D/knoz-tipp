# Security Notes

## Confirmed from source review

- قواعد `results` تسمح حاليًا للمستخدم المسجل بإرسال score من العميل؛ نزاهة النتائج تحتاج تحققًا في بيئة موثوقة.
- `materials` ورفع Storage وendpoint ImageKit تحتاج مراجعة مبدأ أقل صلاحية وحدود الحجم والنوع وrate limiting.
- ملفات PDF الموجودة تحت `public/pdfs` تُحزم في `dist` ويمكن الوصول إليها مباشرة؛ هذا لا يحقق حماية اشتراك حقيقية.
- نموذج admin في العميل والقواعد يجب أن يتفق على custom claim موثوق بدل الاعتماد على مسارات سرية أو بريد ثابت.
- لا توجد ملفات `.env` أو service-account credentials متتبعة في Git بحسب الفحص، وإعداد Firebase client ليس secret server credential.

## Safe rules

لا تُعدّل Firestore/Storage rules أو تنقل ملفات PDF أو تغيّر نموذج النتائج دون Firebase Emulator/بيئة اختبار وخطة ترحيل. لا تعرض قيم الأسرار في التقارير أو bundles.

## Required follow-up

1. إضافة اختبارات allow/deny للـanonymous/student/subscriber/admin.
2. فرض contentType والحجم لمسارات Storage.
3. حماية endpoint ImageKit بمصادقة Firebase وrate limiting وpolicy محددة.
4. نقل المحتوى المدفوع إلى تنزيلات موقعة قصيرة العمر.
5. نقل تصحيح الامتحان والتحقق من النتيجة إلى بيئة موثوقة.
6. تحديث التبعيات عالية الخطورة تدريجيًا بعد اختبارات التوافق.
