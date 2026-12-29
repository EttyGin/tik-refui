// התראות על הודעות בצ'אט. באפליקציית האנדרואיד: window.AppPush.getToken() + האירוע "apppush".
// בדפדפן רגיל: Firebase Web Push (פעיל רק כשהוגדרו FIREBASE_WEB ו-FIREBASE_VAPID ב-config.js).
// השליחה עצמה נעשית רק בשרת (פונקציה chat-push).
import { useState, useEffect, store, sb } from './lib.js';
import { device } from './visits.js';
import { FIREBASE_WEB, FIREBASE_VAPID } from './config.js';

const KEY = 'pushToken';
// status: off | on | error. notif: granted | denied | default | unsupported | unknown. battery: true = האפליקציה מוחרגת מחיסכון בסוללה, null = לא ידוע
const st = { status: 'off', allowed: null, notif: 'unknown', battery: null, ready: false, listeners: new Set() };
export const _pushDebug = { st, emit: () => st.listeners.forEach(f => f()) };
let early = null, started = false, saving = null;
const set = s => { st.status = s; st.listeners.forEach(f => f()); reportSoon(); };
export const inApp = () => !!(window.AppPush && window.AppPush.getToken);
export const webReady = () => !!(FIREBASE_WEB && FIREBASE_VAPID && 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window);
export function usePush() {
  const [, setN] = useState(0);
  useEffect(() => { const f = () => setN(n => n + 1); st.listeners.add(f); return () => st.listeners.delete(f); }, []);
  return st;
}
// באפליקציה: האם ההתראות מאושרות בטלפון (null = גרסת אפליקציה בלי בדיקה כזו)
export async function checkApp() {
  if (!inApp()) return;
  try { if (window.AppPush.enabled) { const v = await window.AppPush.enabled(); st.allowed = v === true || v === 'true'; } } catch (e) { console.warn('AppPush', e); }
  st.notif = st.allowed === true ? 'granted' : st.allowed === false ? 'denied' : 'unknown';
  if (can('batteryExempt')) try { const v = await window.AppPush.batteryExempt(); st.battery = v === true || v === 'true'; } catch (e) { console.warn('AppPush', e); }
  try { const t = await window.AppPush.getToken(); if (t) register(t, 'android'); } catch (e) { console.warn('AppPush', e); }
  st.ready = true; st.listeners.forEach(f => f()); reportSoon();
}
// האם גרסת האפליקציה המותקנת יודעת לבצע פעולה מסוימת (batteryExempt, askBatteryExempt, openNotificationSettings, openBatterySettings)
export const can = fn => !!(window.AppPush && typeof window.AppPush[fn] === 'function');
export async function callApp(fn) {
  try { await window.AppPush[fn](); } catch (e) { console.warn('AppPush', e); }
  [1500, 5000, 12000].forEach(ms => setTimeout(checkApp, ms));
}
function checkWeb() {
  st.notif = 'Notification' in window ? Notification.permission : 'unsupported';
  st.ready = true; st.listeners.forEach(f => f()); reportSoon();
}
export const checkDevice = () => inApp() ? checkApp() : checkWeb();

// ---------- דיווח מצב המכשיר (device_status): כל אחד כותב רק על עצמו, רק מנהל רואה את כולם ----------
let repTimer = null, lastRep = '';
function reportSoon() { clearTimeout(repTimer); repTimer = setTimeout(report, 2000); }
async function report() {
  if (!started || !store.me || !st.ready || !navigator.onLine) return;
  let id = localStorage.getItem('deviceId');
  if (!id) { id = crypto.randomUUID(); localStorage.setItem('deviceId', id); }
  const row = { email: store.me.email, device_id: id, platform: inApp() ? 'app' : 'web', device: device().slice(0, 120), notif: st.notif, battery_ok: st.battery, push_registered: st.status === 'on' };
  const key = JSON.stringify(row); if (key === lastRep) return;
  lastRep = key;
  const { error } = await sb.from('device_status').upsert(row);
  if (error) { lastRep = ''; console.warn('device_status', error); }
}
export async function askApp() {
  try { await window.AppPush.askPermission(); } catch (e) { console.warn('AppPush', e); }
  [1500, 5000, 12000].forEach(ms => setTimeout(checkApp, ms));
}

async function register(token, platform) {
  if (!token || typeof token !== 'string' || !store.me) return;
  const id = store.me.email + '|' + token;
  if (saving === id) return; // כבר נשמר בהפעלה הזו
  saving = id;
  const old = localStorage.getItem(KEY);
  const { error } = await sb.rpc('register_push_token', { p_token: token, p_platform: platform, p_old: old && old !== token ? old : null });
  if (error) { console.warn('push', error); saving = null; set('error'); return; }
  localStorage.setItem(KEY, token); set('on');
}
addEventListener('apppush', e => { const t = e.detail && e.detail.token; if (!t) return; if (started) register(t, 'android'); else early = t; });

export async function askWeb() { // חייב להיקרא מתוך לחיצה של המשתמש (דרישת הדפדפן)
  try { await Notification.requestPermission(); } catch (e) { console.warn(e); }
  checkWeb();
}
export async function enableWeb(ask = false) {
  if (!webReady()) return;
  if (Notification.permission === 'default' && ask) await askWeb();
  if (Notification.permission !== 'granted') return;
  try {
    const base = 'https://www.gstatic.com/firebasejs/10.14.1/';
    const [{ initializeApp, getApps }, { getMessaging, getToken }] = await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-messaging.js')]);
    const app = getApps()[0] || initializeApp(FIREBASE_WEB);
    const reg = await navigator.serviceWorker.ready;
    await register(await getToken(getMessaging(app), { vapidKey: FIREBASE_VAPID, serviceWorkerRegistration: reg }), 'web');
  } catch (e) { console.warn('web push', e); set('error'); }
}
export async function startPush() {
  if (started || !store.me) return;
  started = true;
  if (early) register(early, 'android');
  if (inApp()) { // הטוקן ריק עד שהוא מוכן: בודקים כמה פעמים, בנוסף לאירוע apppush ובכל חזרה לאפליקציה
    checkApp(); [3000, 10000, 30000].forEach(ms => setTimeout(checkApp, ms));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkApp(); });
    return;
  }
  checkWeb();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkWeb(); });
  enableWeb();
  // האישור מתבקש בכל כניסה (push-gate.js); ברגע שניתן, המכשיר נרשם
  try { const p = await navigator.permissions.query({ name: 'notifications' }); p.onchange = () => { checkWeb(); enableWeb(); }; } catch { }
}
export async function stopPush() { // ביציאה: המכשיר לא יקבל עוד התראות של המשתמש הזה
  const t = localStorage.getItem(KEY); if (!t) return;
  const { error } = await sb.rpc('unregister_push_token', { p_token: t }).then(r => r, e => ({ error: e }));
  if (!error) localStorage.removeItem(KEY);
  const id = localStorage.getItem('deviceId');
  if (id && store.me) await sb.from('device_status').update({ push_registered: false }).match({ email: store.me.email, device_id: id }).then(() => { }, () => { });
}
