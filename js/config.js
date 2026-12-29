// חיבור לשרת Supabase של המשפחה.
// המפתח כאן הוא "מפתח ציבורי" (publishable) — מותר שיופיע בקוד הדפדפן.
// ההגנה על המידע נעשית במסד הנתונים עצמו (הרשאות ברמת השורה + רשימת מיילים מורשים).
export const SUPABASE_URL = 'https://xhjnxczsvopduttqlkqm.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_ILpKfu0pgKDCc-BgnryKtA_tYk_wdhF';
export const APP_VERSION = '0.10.0';
export const PATIENT_LABEL = 'אבא';
// רק לבעל המערכת מוצג מסך "פעילות משתמשים" (ההגנה האמיתית: במסד הנתונים, הפונקציה is_owner)
export const OWNER_EMAIL = 'y9744605@gmail.com';
// התראות בדפדפן רגיל (Firebase Web Push). הערכים האלה ציבוריים ומותר שיופיעו כאן; מפתח השירות הסודי נשמר רק בשרת.
// למלא מ-Firebase Console: הגדרות הפרויקט ← אפליקציית Web, ו-Cloud Messaging ← Web Push certificates. כל עוד null – כבוי.
export const FIREBASE_WEB = null; // { apiKey, projectId: 'aba360-9368f', messagingSenderId, appId }
export const FIREBASE_VAPID = '';
