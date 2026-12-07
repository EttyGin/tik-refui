// חיבור לשרת Supabase של המשפחה.
// המפתח כאן הוא "מפתח ציבורי" (publishable) — מותר שיופיע בקוד הדפדפן.
// ההגנה על המידע נעשית במסד הנתונים עצמו (הרשאות ברמת השורה + רשימת מיילים מורשים).
export const SUPABASE_URL = 'https://xhjnxczsvopduttqlkqm.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_ILpKfu0pgKDCc-BgnryKtA_tYk_wdhF';
export const APP_VERSION = '0.4.2';
export const PATIENT_LABEL = 'אבא';
// רק לבעל המערכת מוצג מסך "פעילות משתמשים" (ההגנה האמיתית: במסד הנתונים, הפונקציה is_owner)
export const OWNER_EMAIL = 'y9744605@gmail.com';
