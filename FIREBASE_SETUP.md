# إعداد قاعدة البيانات الدائمة (Firebase Setup Guide)

لضمان عمل تطبيق **Pullman Zamzam Makkah HSE** على **قاعدة بيانات ثابتة ودائمة** بحيث تظهر جميع الأوامر والمهام والتقارير والموظفين فورياً من أي جهاز جديد (دون البدء من الصفر):

## 1. إنشاء مشروع Firebase دائم خاص بكم
1. افتح [Firebase Console](https://console.firebase.google.com/) وأنشئ مشروعاً جديداً (مثلاً: `pullman-zamzam-makkah-hse`).
2. من القائمة الجانبية:
   - فعّل **Firestore Database** (أنشئ قاعدة البيانات `(default)` في وضع Production).
   - فعّل **Storage** لحفظ صور البلاغات والمهام والتواقيع بشكل دائم وخفيف.
   - (اختياري لتسجيل الدخول بـ Google) فعّل **Authentication → Google**.
3. من **Project Settings → Your Apps → Add Web App** انسخ القيم التالية وضعها في ملف `.env` (أو إعدادات البيئة في منصة الاستضافة):

```env
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
```

> عند ضبط `VITE_FIREBASE_PROJECT_ID` و `VITE_FIREBASE_API_KEY`، يتحول التطبيق تلقائياً إلى قاعدة البيانات الدائمة الخاصة بكم بدلاً من إعدادات `firebase-applet-config.json` المؤقتة.

## 2. نشر قواعد Firestore و Storage
لتفعيل المجموعات المستقلة (`/users`, `/tasks`, `/reports`, `/notifications`, `/shift_attendances`, `/supervisor_daily_reports`, `/system/settings`) ورفع الصور إلى Storage:

- **عبر سطر الأوامر (Firebase CLI):**
  ```bash
  npx firebase-tools login
  npx firebase-tools use <YOUR_PROJECT_ID>
  npx firebase-tools deploy --only firestore:rules,storage
  ```
- **أو يدوياً من لوحة Firebase Console:**
  - انسخ محتوى `firestore.rules` إلى **Firestore Database → Rules → Publish**.
  - انسخ محتوى `storage.rules` إلى **Storage → Rules → Publish**.

## 3. بنية المجموعات في قاعدة البيانات الدائمة
| المجموعة (Collection) | الوظيفة |
| :--- | :--- |
| `/users/{userId}` | حسابات الموظفين والأدوار الستة جميعها |
| `/tasks/{taskId}` | التوجيهات القيادية والأوامر والمهام الميدانية |
| `/reports/{reportId}` | البلاغات والتقارير وجولات التفتيش |
| `/notifications/{notifId}` | الإشعارات والتنبيهات |
| `/shift_attendances/{recordId}` | كشوف تحضير الورديات |
| `/supervisor_daily_reports/{reportId}` | التقارير اليومية المرفوعة لمدير السلامة |
| `/medical_cases/{caseId}` | سجل الحالات الإسعافية والطبية واعتماد المدير المناوب |
| `/system/settings` | قائمة الأدوار وسجل الحسابات المحذوفة (`deletedUserIds`) |
| `Storage: hse_media/**` | صور البلاغات والمهام وتواقيع المدير المناوب (روابط دائمة خفيفة) |
