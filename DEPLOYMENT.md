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

Vercel هو الإنتاج المقصود. أضف متغيرات Firebase التالية في Vercel Project Settings → Environment Variables لكل من بيئات `Production` و`Preview` عند الحاجة:

```text
VITE_FIREBASE_API_KEY
VITE_FIREBASE_AUTH_DOMAIN
VITE_FIREBASE_PROJECT_ID
VITE_FIREBASE_STORAGE_BUCKET
VITE_FIREBASE_MESSAGING_SENDER_ID
VITE_FIREBASE_APP_ID
VITE_FIREBASE_MEASUREMENT_ID
```

هذه قيم إعدادات عميل Firebase وستُضمّن في حزمة المتصفح أثناء البناء، لذلك لا تُعامل كأسرار حقيقية؛ الحماية الفعلية تكون عبر Firebase Authentication وFirestore/Storage Rules. أما المتغيرات التالية فتبقى server-only ولا يجوز أن تبدأ بـ`VITE_`: `GEMINI_API_KEY` و`FIREBASE_PROJECT_ID` و`FIREBASE_CLIENT_EMAIL` و`FIREBASE_PRIVATE_KEY`. يجب ضبطها أيضاً في Vercel Project Settings → Environment Variables، وعدم وضعها في الواجهة أو Firestore أو Git. Gemini هو مزود الذكاء الاصطناعي الوحيد المستخدم لاستخلاص النص وتحليله وتوليد أسئلة الاختبار؛ عند تعذره يعرض النظام رسالة خطأ ولا ينتقل إلى مزود آخر. استخدم `GEMINI_MODEL` لتحديد نموذج Gemini اختيارياً، و`AI_PROVIDER_TIMEOUT_MS` لضبط مهلة الطلب.

لا يُرسل ملف PDF نفسه إلى Gemini؛ يرسل الخادم النص المستخرج فقط لتوليد الأسئلة. مسار API مضبوط على 180 ثانية كحد أقصى وفق Vercel. بعد تعديل الأسرار في Vercel، أعد نشر الـdeployment للتحقق من الإعداد.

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
