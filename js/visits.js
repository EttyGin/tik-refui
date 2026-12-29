// רישום כניסות למערכת: כל פתיחה של האפליקציה (או חזרה אליה אחרי 20 דקות ומעלה) נרשמת פעם אחת.
// את היומן יכול לקרוא רק בעל המערכת (מוגן במסד הנתונים).
import { sb, store } from './lib.js';

const GAP = 20 * 60 * 1000;
export function device() {
  const ua = navigator.userAgent;
  const kind = /iPhone|iPad/.test(ua) ? 'אייפון' : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'טלפון אנדרואיד' : 'טאבלט') : /Windows/.test(ua) ? 'מחשב Windows' : /Mac/.test(ua) ? 'מחשב Mac' : 'מכשיר אחר';
  const app = window.AppPush ? 'אפליקציית אנדרואיד' : matchMedia('(display-mode: standalone)').matches ? 'אפליקציה מותקנת' : 'דפדפן';
  return `${kind} · ${app}`;
}
async function logVisit() {
  if (!store.me || !navigator.onLine || document.visibilityState !== 'visible') return;
  const key = 'lastVisit:' + store.me.email;
  const last = +localStorage.getItem(key) || 0;
  if (Date.now() - last < GAP) return;
  localStorage.setItem(key, Date.now());
  const { error } = await sb.from('login_log').insert({ email: store.me.email, device: device() });
  if (error) { console.warn('login_log', error); localStorage.setItem(key, last); }
}
let started = false;
export function startVisitLog() {
  logVisit();
  if (started) return; started = true;
  document.addEventListener('visibilitychange', logVisit);
}
