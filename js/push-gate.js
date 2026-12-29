// בקשת אישור להתראות ולהחרגה מחיסכון בסוללה. מופיעה בכל כניסה מחדש, עד שהכול מאושר.
// בדפדפן רגיל היא מוצגת רק כשהתראות הדפדפן מוגדרות (webReady); עד אז אפשר לאשר מהאזור האישי.
import { html, useState, useEffect } from './lib.js';
import { usePush, inApp, webReady, can, callApp, askApp, askWeb, enableWeb, checkDevice } from './push.js';

const BACK = 5 * 60e3; // חזרה אחרי חמש דקות ומעלה נחשבת כניסה חדשה
const ASKED = 'notifAsked';
// מה חסר במכשיר הזה: 'notif' | 'battery' | null
export function missing(p) {
  if (!p.ready) return null;
  if (inApp() ? p.notif === 'denied' : ['default', 'denied'].includes(p.notif)) return 'notif';
  return inApp() && p.battery === false ? 'battery' : null;
}
// הטלפון כבר לא יציג את חלון האישור, וצריך להגיע להגדרות
const blocked = p => inApp() ? p.notif === 'denied' && !!localStorage.getItem(ASKED) : p.notif === 'denied';
const ask = async () => {
  if (inApp()) { localStorage.setItem(ASKED, '1'); await askApp(); return; }
  await askWeb(); if (webReady()) enableWeb();
};
export function WebHelp() {
  const phone = /Android/.test(navigator.userAgent);
  return html`<ol class="gate-steps">${phone
    ? html`<li>לוחצים על הסמל שמשמאל לכתובת האתר, למעלה.</li><li>נכנסים ל"הרשאות" ואז ל"התראות".</li><li>מפעילים, וחוזרים לכאן.</li>`
    : html`<li>לוחצים על הסמל שליד כתובת האתר, למעלה.</li><li>ליד "התראות" בוחרים "אישור".</li><li>מרעננים את הדף.</li>`}</ol>`;
}
const AppHelp = () => html`<ol class="gate-steps"><li>פותחים את הגדרות הטלפון, ואז "אפליקציות".</li><li>בוחרים באפליקציה של אבא 360.</li><li>נכנסים ל"התראות" ומפעילים.</li></ol>`;

// הכפתורים וההסבר, לפי מה שחסר. משמש גם את החלון בכניסה וגם את האזור האישי
export function PushFix() {
  const p = usePush(); const need = missing(p);
  if (need === 'battery') return html`<p>כדי שההודעות יגיעו גם כשהאפליקציה סגורה, צריך לבטל עבורה את החיסכון בסוללה.</p>
    ${can('askBatteryExempt') && html`<button type="button" class="btn primary" onClick=${() => callApp('askBatteryExempt')}>ביטול החיסכון בסוללה</button>`}
    ${can('openBatterySettings') && html`<button type="button" class="btn" onClick=${() => callApp('openBatterySettings')}>פתיחת הגדרות הסוללה</button>`}`;
  if (need !== 'notif') return null;
  if (!blocked(p)) return html`<p>${inApp() || webReady() ? "כדי לדעת מיד כשכותבים בצ'אט המשפחתי, צריך לאשר התראות במכשיר הזה." : 'כדי לקבל תזכורות על תורים ומשימות כשהאתר פתוח, צריך לאשר התראות במכשיר הזה.'}</p>
    <button type="button" class="btn primary" onClick=${ask}>אישור התראות</button>`;
  return html`<p>ההתראות חסומות בהגדרות ${inApp() ? 'הטלפון' : 'הדפדפן'}, ולכן צריך להפעיל אותן שם.</p>
    ${inApp() && can('openNotificationSettings') ? html`<button type="button" class="btn primary" onClick=${() => callApp('openNotificationSettings')}>פתיחת ההגדרות בטלפון</button>` : inApp() ? html`<${AppHelp} />` : html`<${WebHelp} />`}`;
}

export function PushGate() {
  const p = usePush(); const [closed, setClosed] = useState(false);
  useEffect(() => {
    let left = 0;
    const f = () => { if (document.visibilityState !== 'visible') { left = Date.now(); return; } if (left && Date.now() - left > BACK) { setClosed(false); checkDevice(); } };
    document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f);
  }, []);
  const need = missing(p);
  if (!need || closed || !(inApp() || webReady())) return null;
  return html`<div class="gate-back"><section class="gate" role="dialog" aria-modal="true" aria-label=${need === 'battery' ? 'חיסכון בסוללה' : 'אישור התראות'}>
    <h2>${need === 'battery' ? '🔋 עוד צעד אחד' : '🔔 התראות מאבא 360'}</h2>
    <${PushFix} />
    <button type="button" class="link gate-later" onClick=${() => setClosed(true)}>לא עכשיו</button></section></div>`;
}
