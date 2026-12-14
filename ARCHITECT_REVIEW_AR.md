# تقرير مراجعة مشروع knoz-tipp

**تاريخ المراجعة:** 2026-12-14  
**نطاق المراجعة:** بنية المشروع، `package.json` وlockfile، Vite/PWA، قواعد Firestore وStorage، طبقات Firebase/Auth/Firestore/Dexie، وظائف API، الاختبارات، الاعتماديات، ووثائق النشر.  
**وضع المراجعة:** قراءة وتشغيل تحقق فقط. لم تُعدّل ملفات المشروع.

## الحكم التنفيذي

المشروع لا يملك خط بناء صالحًا حاليًا. `npm test` يمر بسبعة اختبارات، لكن `npm run build` يتوقف في TypeScript بأربع أخطاء في `src/StudentExamStudio.tsx`. لذلك لا ينبغي ترقية الإصدار الحالي إلى الإنتاج قبل إصلاح أخطاء النوع وإعادة بناء artifact من commit معروف.

أعلى مخاطر الإنتاج تتعلق بتكامل الاشتراك مع قواعد Firestore/Storage، وقابلية العميل لكتابة نتائج الامتحان والتقدم، وتسريب المحتوى المدفوع عبر `public/pdfs`، وقراءات Firestore غير المحدودة. توجد أيضًا 10 ثغرات في شجرة الاعتماديات وفق `npm audit`: 7 عالية و3 متوسطة، منها ثغرات مباشرة في `firebase` و`vite-plugin-pwa` و`@vite-pwa/assets-generator`.

لا تظهر دلائل على حذف بيانات قائم، لكن بعض الإصلاحات المقترحة تحتاج ترحيلًا تدريجيًا. لا يجب تغيير القواعد أو شكل المستندات مباشرة على مشروع الإنتاج.

## نتائج التحقق القابلة لإعادة الإنتاج

| الفحص | النتيجة |
|---|---|
| `git status --short` | نظيف عند بدء المراجعة |
| `npm run build` | فشل؛ 4 أخطاء TypeScript |
| `npm test` | نجح؛ ملفان، 7 اختبارات |
| `npm audit` | 10 ثغرات: 7 عالية، 3 متوسطة |
| Node / npm | Node `22.23.4`، npm `10.9.9` |
| الاعتماديات المثبتة | 754 إجماليًا، منها 235 إنتاجية و462 تطويرية و111 اختيارية |

## الأولويات

| الأولوية | المشكلة | الأثر |
|---|---|---|
| P0 | البناء يفشل في `StudentExamStudio.tsx` | لا يمكن إنتاج نسخة قابلة للنشر من المصدر الحالي |
| P0 | `endsAt` يُكتب كسلسلة ISO ثم تقارنه القواعد مع `request.time` | قد يفشل التحقق من الاشتراك أو يصبح سلوك الوصول غير متسق |
| P0 | النتائج والدرجات تُرسل من العميل | يستطيع المستخدم إنشاء نتيجة أو درجة مصطنعة |
| P0 | ملفات PDF المدفوعة تحت `public/pdfs` | يمكن الوصول إليها دون Firestore/Storage authorization |
| P1 | Storage لمسار المستخدم يسمح بأي نوع وحجم | تخزين غير منضبط واستهلاك تكلفة ومحتوى غير متوقع |
| P1 | قراءات `users` و`results` و`leaderboard` و`exams` كاملة | زمن وتكلفة تتزايدان خطيًا مع عدد المستندات |
| P1 | 10 ثغرات npm audit، بينها 7 عالية | سطح هجوم ومخاطر سلسلة توريد، وبعض الإصلاحات major |
| P1 | تفعيل الاشتراك يكتب subscription وinvoice على طلبين منفصلين | قد يظهر اشتراك بلا فاتورة أو فاتورة بلا اشتراك عند الفشل الجزئي |
| P2 | تغطية الاختبارات لا تشمل القواعد أو طبقة Firestore أو الواجهة | أخطاء الصلاحيات والعلاقات قد تصل إلى الإنتاج |

## 1. مشاكل البناء والاعتماديات

### فشل البناء الحالي

الأمر `npm run build` يشغّل `tsc -b && vite build`، ويتوقف قبل Vite بسبب:

- السطر 50 في `src/StudentExamStudio.tsx`: تمرير `'student'` إلى دالة تقبل `Difficulty` فقط (`easy | medium | hard`).
- السطران 48 و60: مقارنة مصفوفة `number[]` مع رقم.
- السطر 60: استخدام `number[]` كمفتاح فهرسة.

السبب المباشر هو عدم اتساق نموذج الإجابة بين `GeneratedExamQuestion.correct` كمصفوفة وبين منطق/استدعاء أقدم يتعامل معها كرقم. الإصلاح الآمن هو توحيد النوع في طبقة `aiExam`، ثم تعديل الاستدعاءات والاختبارات مع الحفاظ على شكل البيانات المخزنة في `localStorage` أو كتابة مهاجر قراءة يدعم الشكلين القديم والجديد.

### الاعتماديات

الإصدارات الفعلية المثبتة أعلى من بعض ranges في `package.json` بسبب lockfile، مثل `firebase@12.19.0` و`vite@6.4.6`. لا ينبغي استخدام `npm audit fix --force` على الإنتاج؛ التقرير يذكر أن الحل المقترح لـ`firebase` هو `13.5.0`، ولـ`vite-plugin-pwa` هو `2.0.0`، وكلاهما تغيير major محتمل.

النتائج المباشرة أو المؤثرة:

- `firebase` ونسخ Firestore التابعة له: تحذير عالي، مع مسار إصلاح major.
- `@grpc/grpc-js`: تحذير عالٍ عبر Firestore، ويتضمن advisory متعلقًا بمصادقة الشهادات في إصدارات قديمة.
- `vite-plugin-pwa` و`@vite-pwa/assets-generator`: تحذير عالٍ، ويمس `sharp` وlibvips/libheif/librsvg.
- `glob` و`minimatch` و`workbox-build`: تحذيرات متوسطة في أدوات البناء.

خطة التحديث: إنشاء فرع ترقية، تثبيت ranges صريحة بدل `@vite-pwa/assets-generator: latest`، تشغيل build/test، فحص bundle، ثم اختبار تسجيل الدخول وFirestore وPWA على preview. تُرفع الترقيات في دفعات صغيرة مع rollback إلى artifact السابق.

## 2. الصلاحيات وسلامة البيانات

### اشتراكات غير متوافقة بين التخزين والقواعد

`src/lib/firestore.ts:22` يكتب `startsAt` و`endsAt` كسلاسل `toISOString()`. في `firestore.rules:23` و`storage.rules:15` تتم مقارنة `endsAt` مع `request.time`، وهو Timestamp في قواعد Firebase. هذا يخلط نوعين مختلفين. يجب اعتماد `Timestamp` في المستندات والقواعد، أو اعتماد تحقق صريح من نوع موحد داخل بيئة موثوقة. لا تغيّر المستندات القديمة جماعيًا قبل جرد الأنواع وتوفير fallback مرحلي.

### العميل يكتب حقولًا حساسة

- `firestore.rules:27-30`: مالك `/users/{uid}` يستطيع update كامل مستنده. هذا يتيح له تغيير `blocked` و`progress` و`academicLevel` وحقول الملف التي يعتمد عليها العرض. لا يمنحه admin لأن admin claim مستقل، لكنه يفسد سلامة بيانات الإدارة.
- `firestore.rules:72-74`: الطالب يستطيع إنشاء/تحديث `/progress` مع `userId` الخاص به، لكن لا توجد قيود على النطاق أو الحقول أو الانتقال الأحادي للتقدم.
- `firestore.rules:115-117` و`src/lib/firestore.ts:55`: الطالب ينشئ نتيجة بأي `score` وأي `examId`. يستطيع إرسال 100 أو إنشاء نتائج متكررة.
- `firestore.rules:79-88`: الطالب يستطيع تعديل محاولة غير submitted، مع عدم تقييد الحقول أو ملكية الامتحان أو انتهاء الزمن. يلزم schema validation وقفل حالة موثوق.
- `firestore.rules:58-65`: طلب الاشتراك يثبت `userId` أو `studentId` عند الإنشاء فقط، ولا يفرض نوع الحقول أو الحد الأقصى للنص أو المبلغ أو الحالة.

الإصلاح الآمن هو إبقاء القراءة متاحة حسب الحاجة، ونقل الكتابة الحساسة إلى Cloud Function/API موثوق يتحقق من هوية Firebase وبيانات الامتحان والاشتراك، ثم كتابة النتيجة عبر Admin SDK. يمكن إبقاء `results` القديمة للقراءة، وإضافة `verified: true` أو مجموعة جديدة للنتائج الموثقة بدل تعديل السجلات القديمة.

### مواد ومحتوى مدفوع

`SECURITY.md` يذكر أن ملفات `public/pdfs` تدخل `dist`. أي ملف في `public` قابل للتنزيل مباشرة، لذلك لا تحقق روابط PDF هذه حماية اشتراك حقيقية حتى لو كانت واجهة React تخفيها عن غير المشترك. انقل المحتوى المدفوع إلى Storage protected أو origin خاص، ثم أصدر روابط قصيرة العمر بعد تحقق خادمي. اترك الملفات القديمة أثناء فترة انتقال، وجرد الروابط قبل إزالة أي نسخة حتى لا تنكسر بيانات أو مراجع قديمة.

### Storage

`storage.rules:32-34` يسمح للمستخدم بالقراءة والكتابة في كل `/users/{uid}/{allPaths=**}` بلا حجم أو content type أو امتداد. حتى لو كان مسار الرفع الحالي يستخدم ImageKit، القاعدة تظل فتحة مستقبلية لمسارات الحساب. أضف قيودًا محددة لمسار الصور، وامنع الكتابة المباشرة أو اجعلها admin/function فقط للمسارات غير الضرورية.

مسارا الدورات يفرضان الحجم والنوع، لكن `request.resource` لا يُستخدم في القراءة، كما لا توجد قيود امتداد أو فحص فعلي للمحتوى. أضف اختبارات allow/deny للحجم والنوع والمسار.

### ImageKit

`api/imagekit-auth.ts` يصدر اعتماد رفع لأي طلب GET، دون Firebase Bearer verification أو rate limiting أو ربط المستخدم بمجلد محدد من الخادم. العميل يختار `folder`، لكن التوقيع لا يربط ذلك الحقل بالاعتماد. النتيجة هي endpoint عام قابل للاستنزاف حتى مع انتهاء صلاحية كل token بعد 10 دقائق. يلزم التحقق من هوية المستخدم، rate limit، وربط folder/حجم/نوع بمستخدم ثابت أو توقيع سياسة كاملة من الخادم.

### XSS في توليد الفاتورة

`src/lib/subscription.ts:42` يركب `innerHTML` بقيم `studentName` و`studentId` و`invoiceNumber` و`logoUrl` وحقول مالية دون escaping. بعض هذه القيم مصدرها بيانات Firestore أو إدخال إداري. استخدم DOM APIs/React أو escape مركزي لكل قيمة قبل إدخالها في HTML. هذه مشكلة منفصلة عن أن PDF يتم توليده محليًا.

## 3. مشاكل العلاقات ونموذج البيانات

المشروع يستخدم مجموعات منفصلة: `users`, `subscriptions`, `invoices`, `courses`, `exams`, `results`, `attempts`, `progress`, `leaderboard`, و`subscriptionRequests`. العلاقة الأساسية هي UID الطالب، لكن الالتزام غير موحد:

- الاشتراك يستخدم document ID يساوي UID، بينما الفاتورة تستخدم invoice number كـID وتكرر `userId` داخل البيانات.
- `results` تربط `userId` و`examId` دون تحقق من وجود الطالب أو الامتحان أو ملكية الامتحان.
- `progress` يسمح بمعرّفات عشوائية بدل `/users/{uid}/progress/{courseId}` أو schema يفرض `courseId` و`userId`.
- `courses` تحتوي توافقًا بين `published` و`isPublished`، و`courses` تقرأ الحقلين عبر استعلامين. هذا يزيد التعقيد واحتمال اختلاف السجلات.
- `getAdminInvoices` يحول حالة `active` إلى `paid` بدل نموذج حالة موحد. هذا قد يخلط حالة الاشتراك بحالة الفاتورة.
- `activateStudentSubscription` يكتب اشتراكًا وفاتورة منفصلين دون batch/transaction، ويولّد رقم الفاتورة عبر وقت عشوائي من أربعة أرقام؛ يمكن حدوث تصادم.

خطة الإصلاح هي اعتماد schema موثق وإصدارات حقول، ثم كتابة `schemaVersion` في السجلات الجديدة. استخدم Firestore batch للكتابات التي يجب أن تظهر معًا، واحتفظ بالحقول القديمة أثناء dual-read ثم نفّذ backfill بعد snapshot وقياس اكتماله.

## 4. الأداء والتكلفة

### قراءات كاملة أو N+1

- `getStudents()` يقرأ مجموعة `users` كاملة.
- `StudentManager.tsx:7` ينفذ طلب اشتراك مستقلًا لكل طالب بعد قراءة الطلاب، أي N+1.
- `getPublishedExams()` يقرأ `exams` كاملة ثم يفلتر `published` في العميل، وقد يتعارض ذلك مع القواعد لأن الاستعلام غير مقيد بفلتر النشر.
- `getLevelLeaders()` يقرأ `leaderboard` كاملة ثم يحتفظ بأفضل مستوى في العميل.
- `getResultStats()` يقرأ `results` كاملة ويحسب المتوسط وأعلى نتيجة وعدد الطلاب في المتصفح.
- `getAdminCourses()` يقرأ `courses` كاملة دون limit أو pagination.

الإصلاح هو إضافة `where`, `orderBy`, `limit` وcursor pagination حسب الشاشة، مع فهارس Firestore المطلوبة. للإحصاءات، حدّث aggregate documents عبر Cloud Function أو job موثوق بدل إعادة قراءة النتائج. للطلاب، خزّن ملخص الاشتراك مع قائمة الإدارة أو استخدم endpoint يجلب بيانات مجمعة؛ لا تستبدل ذلك بعشرات الطلبات المتوازية.

### العميل وPWA

`App.tsx` يحمل الكورسات والقادة معًا عند كل `coursesRetry`. بيانات `localStorage` للدرجات والتقدم غير محدودة الحجم عمليًا، ونتائج الامتحانات الخاصة كاملة داخل localStorage. يجب وضع حد للحجم، معالجة quota errors، وربط المفاتيح بـUID حتى لا تختلط بيانات مستخدمين على الجهاز.

`vite.config.ts` يستخدم `navigateFallback: 'index.html'` مع PWA. يجب اختبار deep links في Vercel وGitHub Pages لأن `base` يختلف، والتأكد من أن SW لا يعيد API أو محتوى مدفوعًا مخزنًا. عناوين no-cache للـSW وindex مناسبة لتحديث سريع، لكنها تزيد الطلبات؛ بعد استقرار الإصدار يمكن استخدام سياسة cache مضبوطة مع revisioned assets.

## 5. الاختبارات الناقصة

الحالي سبعة اختبارات فقط: أربعة لتطبيع مفتاح Firebase Admin وثلاثة للتحقق السطحي من مدخلات توليد الامتحان. لا توجد اختبارات للآتي:

- Firestore/Storage rules عبر Firebase Emulator لكل anonymous/student/subscriber/admin.
- نوع `endsAt` وسلوك الاشتراك عند انتهاء الزمن أو النوع الخاطئ.
- منع الطالب من تغيير `blocked`, `score`, `userId`, `status` أو حقول غير مسموحة.
- استعلام الكورسات والامتحانات المنشورة مع مستند غير منشور في المجموعة.
- batch/transaction لتفعيل الاشتراك والفاتورة والتعامل مع الفشل الجزئي.
- `getCourses`, `getPublishedExams`, `saveExamResult`, `getResultStats` وpagination.
- تسجيل الدخول، البريد غير المؤكد، الحظر، custom claim، وتحديث token.
- `StudentExamStudio`، خصوصًا shape الإجابات، migration من localStorage القديم، حد المحاولات، وملفات PDF الكبيرة/الممسوحة.
- ImageKit auth: method، identity، rate limit، policy، وحجم/نوع الملف.
- XSS في الفاتورة وescape للحقول.
- smoke test للـVercel وGitHub Pages وPWA update.

## خطة إصلاح آمنة لا تكسر بيانات الإنتاج

### المرحلة 0: تثبيت خط الأساس

1. تجميد نشر المصدر الحالي مع الاحتفاظ بآخر deployment ناجح ونسخة Firestore/Storage metadata.
2. إصلاح أخطاء TypeScript في فرع مستقل، مع اختبار قراءة سجلات localStorage القديمة والجديدة.
3. إضافة CI يمنع merge عند فشل `npm ci`, `tsc --noEmit`, `npm run build`, `npm test`.

### المرحلة 1: اختبارات القواعد والبيانات

1. تشغيل Firebase Emulator بقواعد نسخة من الإنتاج.
2. إضافة اختبارات مصفوفة صلاحيات قبل أي تعديل قواعد.
3. جرد `endsAt` في subscriptions وتحديد نسبة السجلات التي هي Timestamp أو string.
4. إضافة schema validators واختبارات fixtures للـusers/subscriptions/invoices/exams/results.
5. أخذ export/snapshot قبل أي backfill أو نشر قواعد جديدة.

### المرحلة 2: حماية الكتابة الحساسة

1. إطلاق endpoint موثوق لتصحيح النتائج وتفعيل الاشتراك.
2. كتابة الحقول الموثوقة فقط، مع منع client score وclient status.
3. دعم القراءة من النموذج القديم والجديد بالتوازي.
4. استخدام batch للـsubscription/invoice، وID حتمي أو transaction-safe للفواتير.
5. تسجيل audit event لكل تفعيل أو تصحيح أو تغيير صلاحية.

### المرحلة 3: حماية الملفات والاشتراكات

1. نقل PDF المدفوع إلى Storage protected أو origin خاص مع روابط signed قصيرة العمر.
2. إبقاء `public/pdfs` في فترة انتقال، ورصد الروابط القديمة، ثم إزالة الملفات بعد التأكد من عدم استخدامها.
3. تقييد Storage بالمسار والنوع والحجم.
4. حماية ImageKit auth بالمصادقة وrate limiting وfolder policy.
5. توحيد timestamps إلى Firestore `Timestamp` أو عقد زمني واحد، ثم backfill idempotent مع report للنتائج.

### المرحلة 4: الأداء

1. إضافة pagination وlimits لكل قائمة إدارية.
2. إضافة فهارس Firestore المطلوبة بعد اختبار emulator.
3. نقل aggregate statistics إلى مستندات ملخصة محدثة موثوقًا.
4. إزالة N+1 في StudentManager.
5. قياس عدد القراءات وزمن الصفحة قبل/بعد عبر staging وFirebase usage.

### المرحلة 5: الاعتماديات والنشر

1. ترقية Firebase وPWA في فرعين منفصلين، مع مراجعة تغييرات major.
2. استبدال `latest` بإصدار مثبت في `package.json` وlockfile.
3. تشغيل audit وbuild/test وpreview، ثم فحص bundle وPWA وAPI.
4. نشر canary أو preview أولًا، ثم ترقية Vercel بعد smoke tests.
5. الاحتفاظ بخطة rollback للتطبيق. لا تُعكس قواعد أو migrations تلقائيًا عند rollback للتطبيق.

## معايير قبول قبل الإنتاج

- `npm ci`, `npm run build`, و`npm test` تمر دون أخطاء.
- كل مسار Firestore/Storage له اختبارات allow/deny موثقة.
- لا يستطيع الطالب إنشاء نتيجة موثقة أو تغيير اشتراك أو رفع ملف غير مسموح.
- لا توجد ملفات مدفوعة قابلة للتنزيل من `public` أو روابط ثابتة عامة.
- الاشتراك والفاتورة يظهران معًا أو لا يظهر أي منهما عند الفشل.
- قوائم الإدارة لا تنفذ قراءة كاملة بلا سبب موثق، ولا يوجد N+1.
- نتائج `npm audit` موثقة مع خطة لكل advisory غير قابل للترقية الفورية.
- اختبارات smoke تعمل على Vercel preview وGitHub Pages، مع التحقق من `base`, `sw.js`, manifest وdeep links.
- snapshot/backup قابل للاستعادة في بيئة staging قبل تنفيذ أي backfill على الإنتاج.

## الملفات التي تحتوي على أعلى نقاط المراجعة

- `src/StudentExamStudio.tsx:37,48,60`: فشل البناء وعدم اتساق نوع الإجابة.
- `src/lib/firestore.ts:18,22,28,30-61`: قراءات كاملة، N+1 من المستهلك، وكتابات غير ذرية/غير موثوقة.
- `src/lib/auth.ts:60-69`: كتابة ملف المستخدم من العميل.
- `src/lib/subscription.ts:42`: تركيب HTML غير مهرب.
- `api/imagekit-auth.ts:3-10`: endpoint رفع عام بلا تحقق هوية أو rate limiting.
- `firestore.rules:27-30,72-88,115-117`: حقول قابلة للتلاعب من العميل.
- `firestore.rules:19-24` و`storage.rules:11-16`: مقارنة ISO string مع `request.time`.
- `storage.rules:32-34`: مسار مستخدم بلا حدود نوع/حجم.
- `vite.config.ts:21`: PWA fallback والسياسات التي تحتاج smoke test في بيئتي النشر.

## خلاصة القرار

الإصدار الحالي **غير جاهز للنشر** بسبب فشل البناء ومخاطر سلامة النتائج والمحتوى المدفوع. الترتيب الآمن هو: إصلاح البناء، اختبار القواعد على Emulator، توحيد timestamps، نقل الكتابات الحساسة إلى بيئة موثوقة، حماية الملفات، ثم تحسين الأداء وترقية الاعتماديات مع rollback وbackup لكل مرحلة.
