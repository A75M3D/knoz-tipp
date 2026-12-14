# Architecture

## Runtime

KNOZ TIPP تطبيق React 18 مكتوب بـTypeScript ويُبنى بواسطة Vite وTailwind CSS. نقطة الدخول هي `src/main.tsx`، وتحتوي `src/App.tsx` على التنقل الداخلي وحالات الصفحة الرئيسية والكورسات والتعلم والاختبارات والحساب والإدارة.

## Data flow

- Firebase Authentication يدير الحسابات عند توفر إعدادات Firebase.
- Firestore يوفّر الكورسات والطلاب والاشتراكات والامتحانات والنتائج ولوحة المتصدرين.
- Dexie فوق IndexedDB يحفظ التقدم المحلي.
- localStorage يحفظ بعض تفضيلات المستخدم ونتائج الاختبارات المحلية.
- Vercel Function في `api/imagekit-auth.ts` يصدر اعتماد رفع ImageKit.
- `vite-plugin-pwa` يولّد `dist/sw.js` وmanifest وWorkbox precache.

## Course loading

`getCourses()` يقرأ فقط السجلات المنشورة (`published`، مع توافق مؤقت مع `isPublished`) ثم يحوّل `videos` و`pdfs` إلى نموذج `Subject`. أخطاء القراءة تظهر للمستخدم مع زر إعادة المحاولة، ولا تُستبدل ببيانات تجريبية صامتة.

## Deployment modes

- Vercel: `base=/`، build command `npm run build`، output `dist`.
- GitHub Pages: Workflow يمرر `GITHUB_ACTIONS=true` فيصبح `base=/knoz-tipp/` لمطابقة اسم المستودع وعنوان Pages.

يجب عدم خلط artifact الخاص بـGitHub Pages مع deployment الخاص بـVercel.

## Known boundaries

التنقل الحالي state-only وليس router كاملًا. إحصاءات النتائج ولوحة المتصدرين تقرأ مجموعات Firestore كاملة، لذلك تحتاج pagination/aggregation عند نمو البيانات. تغييرات قواعد Firebase تحتاج اختبارًا وصلاحية منفصلين.
