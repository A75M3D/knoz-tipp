# Deployment Runbook

## Local verification

```bash
npm ci
npm run build
npx tsc --noEmit
```

افحص `git status` قبل commit، ولا ترفع ملفات `.env` أو credentials.

## GitHub Pages

`.github/workflows/deploy.yml` يبني من `main` ثم ينشر إلى GitHub Pages باستخدام `GITHUB_ACTIONS=true`. رابط Pages الحالي هو:

`https://a75m3d.github.io/knoz-tipp/`

## Vercel

Vercel هو الإنتاج المقصود. يجب ضبط أسرار Gemini وOpenRouter في Vercel Project Settings → Environment Variables، وعدم وضعها في الواجهة أو Firestore أو Git. Gemini هو المزود الأساسي؛ يُستدعى OpenRouter كاحتياط عند تعذر Gemini بسبب عطل مؤقت/حد معدل/استجابة غير صالحة، ويُستخدم مباشرة فقط إذا لم يكن مفتاح Gemini مضبوطاً.

لإضافة مفاتيح OpenRouter، يمكن استخدام `OPENROUTER_API_KEY` كخانة 0، مع الخانات المرقمة `OPENROUTER_API_KEY_1` إلى `OPENROUTER_API_KEY_32`. تُعامل الخانات المضبوطة كلها كمجموعة واحدة، وتُعيّن كل هوية مستخدم إلى ترتيب ثابت للمفاتيح عبر rendezvous hashing؛ وعند إضافة خانة جديدة ينتقل أقل عدد ممكن من المستخدمين. إذا وُجدت عدة خانات نشطة فسيجري توزيع المستخدمين بينها، مع تجربة المفتاح التالي عند رفض المفتاح المعين أو بلوغ حده أو حدوث عطل مؤقت. مفتاح Gemini (`GEMINI_API_KEY`) منفصل عن مجموعة OpenRouter ويظل المزود الأساسي؛ OpenRouter احتياط عند تعذر Gemini مؤقتاً أو إنتاج مخرجات غير صالحة، ويُستخدم مباشرة فقط إذا لم يكن مفتاح Gemini مضبوطاً. اضبط `OPENROUTER_MODEL` لتغيير النموذج؛ القيمة الافتراضية الموثقة حالياً `google/gemini-3.5-flash`. يرسل النظام النص المستخرج من PDF إلى OpenRouter فقط عند استخدام مسار الاحتياط، وليس ملف PDF نفسه. مهلة كل مزود `AI_PROVIDER_TIMEOUT_MS`، والحد الإجمالي لمحاولات مفاتيح OpenRouter `OPENROUTER_CHAIN_TIMEOUT_MS`. مسار API مضبوط على 180 ثانية كحد أقصى وفق Vercel. بعد تعديل الأسرار في Vercel، أعد نشر الـdeployment للتحقق من الإعداد.

يجب التحقق من لوحة Vercel من:

- المستودع `A75M3D/knoz-tipp`.
- الفرع الإنتاجي `main`.
- Root Directory جذر المستودع.
- Build Command: `npm run build`.
- Output Directory: `dist`.
- deployment يحمل آخر SHA من `main` وحالته Ready.

وجود commit ناجح في GitHub Pages لا يثبت أن Vercel نشره. لا توجد في المستودع الحالي خطوة Vercel داخل GitHub Actions؛ أي إصلاح لهذا الربط يحتاج Vercel Dashboard أو أسرار `VERCEL_TOKEN` و`VERCEL_ORG_ID` و`VERCEL_PROJECT_ID` بإذن صريح.

## Production verification

بعد النشر افحص HTML وasset hashes و`/sw.js` و`/manifest.webmanifest` من رابط deployment الفريد، ثم افحص alias الإنتاج. قارن النتائج مع build المحلي، وتحقق من وجود `__knoozUpdateAvailable` و`__knoozPwaRegistration` في bundle.

## Rollback

أوقف الترويج للـdeployment الحالي من Vercel وأعد آخر deployment معروف Ready. لا تعكس قواعد Firebase أو بيانات الإنتاج تلقائيًا؛ تلك عملية منفصلة مع backup وموافقة.
