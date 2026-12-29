import { html, render, useState, useEffect, sb, store, useStore, useRoute, Toasts, toast, errText, fmtDateTime } from './lib.js';
import { ModalHost, showConflict, closeModal } from './components.js';
import { PATIENT_LABEL, APP_VERSION, OWNER_EMAIL } from './config.js';
import { Dashboard } from './pages/dashboard.js';
import { Status } from './pages/status.js';
import { Timeline } from './pages/timeline.js';
import { Treatments } from './pages/treatments.js';
import { Medications } from './pages/medications.js';
import { Doctors } from './pages/doctors.js';
import { Documents } from './pages/documents.js';
import { Calendar } from './pages/calendar.js';
import { Album } from './pages/album.js';
import { DailyLog } from './pages/dailylog.js';
import { Family } from './pages/family.js';
import { History } from './pages/history.js';
import { Settings } from './pages/settings.js';
import { About } from './pages/about.js';
import { Lookup } from './pages/lookup.js';
import { startReminders } from './reminders.js';
import { startVisitLog } from './visits.js';
import { Activity } from './pages/activity.js';
import { Home } from './pages/home.js';
import { Details } from './pages/details.js';
import { Chat, startChat, useUnread } from './pages/chat.js';
import { startShopping } from './shopping.js';
import { AiOpinions, startAi } from './ai.js';
import { startPeople, goOffline, PresencePill, Avatar } from './people.js';
import { startNotes } from './notes.js';
import { startGallery } from './gallery.js';
import { startPush, stopPush } from './push.js';
import { Me } from './pages/me.js';
import { Review, pendingItems } from './pages/review.js';
import { Devices } from './pages/devices.js';
import { PushGate } from './push-gate.js';

const NAV = [
  ['dashboard', 'מסך ראשי', '🏠', Home],
  ['details', 'פרטים כלליים', '📋', Details],
  ['chat', "צ'אט משפחתי", '💬', Chat],
  ['me', 'אזור אישי', '🙂', Me],
  ['overview', 'לוח בקרה מלא', '📊', Dashboard],
  ['review', 'ממתין לאישור', '✅', Review],
  ['lookup', 'בירור פרטים', '🔎', Lookup],
  ['status', 'מצב רפואי נוכחי', '🩺', Status],
  ['timeline', 'ציר זמן', '📜', Timeline],
  ['treatments', 'טיפולים', '💉', Treatments],
  ['medications', 'תרופות ותופעות לוואי', '💊', Medications],
  ['doctors', 'רופאים ואנשי קשר', '👨‍⚕️', Doctors],
  ['documents', 'מסמכים', '📁', Documents],
  ['ai', 'חוות דעת AI', '🧠', AiOpinions],
  ['album', 'אלבום וכתבים', '🖼️', Album],
  ['calendar', 'יומן ומשימות', '📅', Calendar],
  ['dailylog', 'יומן מצב', '📝', DailyLog],
  ['family', 'בני משפחה', '👨‍👩‍👦', Family],
  ['history', 'היסטוריה ושחזור', '🕓', History],
  ['activity', 'פעילות משתמשים', '📊', Activity],
  ['devices', 'התראות ומכשירים', '🔔', Devices],
  ['about', 'מדריך למשפחה', 'ℹ️', About],
  ['settings', 'גיבוי, ייצוא והגדרות', '⚙️', Settings],
];
const LIMITED = ['dashboard', 'chat', 'me', 'doctors', 'calendar'];

const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);

// גרסה חדשה הותקנה ברקע — מציגים פס "לחצו לרענון"
let updateReady = false;
const updateListeners = new Set();
function markUpdateReady() { updateReady = true; updateListeners.forEach(f => f()); }
async function refreshApp() {
  try { const reg = 'serviceWorker' in navigator && await navigator.serviceWorker.getRegistration(); if (reg) await reg.update(); } catch { }
  location.reload();
}
function UpdateBar() {
  const [, tick] = useState(0);
  useEffect(() => { const l = () => tick(x => x + 1); updateListeners.add(l); return () => updateListeners.delete(l); }, []);
  if (!updateReady) return null;
  return html`<button class="update-bar" onClick=${refreshApp}>✨ יש גרסה חדשה של האפליקציה — לחצו כאן לרענון</button>`;
}

function Login({ err }) {
  const [busy, setBusy] = useState(false);
  const google = async () => {
    setBusy(true);
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } });
    if (error) { toast('הכניסה נכשלה: ' + errText(error), 'err'); setBusy(false); }
  };
  return html`<div class="login">
    <div class="login-card">
      <img src="icons/icon.svg" alt="" width="72" height="72" />
      <h1>התיק הרפואי של ${PATIENT_LABEL}</h1>
      <p class="muted">מערכת משפחתית סגורה. הכניסה אפשרית רק לחשבונות Google שהמנהל אישר.</p>
      ${err && html`<div class="note err">${err}</div>`}
      <button class="btn google" onClick=${google} disabled=${busy}>
        <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
        ${busy ? 'מעביר לגוגל…' : 'כניסה עם חשבון Google'}
      </button>
      <p class="muted small">גרסה ${APP_VERSION}</p>
    </div></div>`;
}

function NoAccess({ email }) {
  return html`<div class="login"><div class="login-card">
    <h1>אין הרשאת גישה</h1>
    <p>החשבון <b dir="ltr">${email}</b> אינו ברשימת המשתמשים המורשים.</p>
    <p class="muted">יש לבקש ממנהל המערכת להוסיף את כתובת ה־Gmail הזו במסך "בני משפחה", ואז להיכנס שוב.</p>
    <button class="btn" onClick=${() => sb.auth.signOut()}>יציאה וכניסה עם חשבון אחר</button>
  </div></div>`;
}

// היסטוריית ניווט בתוך האפליקציה – לכפתור החץ "חזרה"
const navStack = [location.hash || '#/dashboard'];
addEventListener('hashchange', () => {
  const h = location.hash || '#/dashboard';
  if (navStack.length > 1 && navStack[navStack.length - 2] === h) navStack.pop();
  else if (navStack[navStack.length - 1] !== h) navStack.push(h);
});
function goBack() {
  if (navStack.length > 1) history.back();
  else location.hash = '#/dashboard';
}

function Shell() {
  const s = useStore();
  const route = useRoute();
  const [menu, setMenu] = useState(false);
  const allowed = (s.can('read') ? NAV : NAV.filter(n => LIMITED.includes(n[0])))
    .filter(n => n[0] !== 'activity' || (s.me && s.me.email === OWNER_EMAIL)) // רק לבעל המערכת
    .filter(n => n[0] !== 'devices' || s.can('admin'));
  const cur = allowed.find(n => n[0] === route[0]) || allowed[0];
  const Page = cur[3];
  const pendingCount = s.can('read') ? pendingItems().length : 0;
  const unread = useUnread();
  useEffect(() => { setMenu(false); closeModal(); document.title = `${cur[1]} · התיק הרפואי של ${PATIENT_LABEL}`; }, [route.join('/')]);
  useEffect(() => { if (s.conflicts.length) { const c = s.conflicts.shift(); showConflict(c); } }, [s.conflicts.length]);
  return html`<div class=${'shell ' + (menu ? 'menu-open' : '') + ' page-' + cur[0]}>
    <aside class="side" aria-label="תפריט ראשי">
      <div class="brand"><span class="brand-heart">💙</span><div><b>אבא 360</b><small>התיק הרפואי של ${PATIENT_LABEL}</small></div><button class="icon-btn side-x" onClick=${() => setMenu(false)} aria-label="סגירת התפריט">✕</button></div>
      <nav>${allowed.map(([k, l, i]) => html`<a href=${'#/' + k} class=${k === cur[0] ? 'active' : ''}><span class="ni">${i}</span>${l}${k === 'review' && pendingCount > 0 ? html`<span class="nav-count">${pendingCount}</span>` : ''}${k === 'chat' && unread > 0 ? html`<span class="nav-count">${unread}</span>` : ''}</a>`)}</nav>
      <div class="side-foot">
        <a class="me" href="#/me" aria-label="האזור האישי שלי"><${Avatar} email=${s.me.email} size=${38} /><span><b>${s.me.display_name || s.me.email.split('@')[0]}</b><small dir="ltr">${s.me.email}</small></span></a>
        <button class="link small" onClick=${async () => { await Promise.all([stopPush(), goOffline()]); await store.clearLocal(); await sb.auth.signOut(); location.reload(); }}>יציאה</button>
      </div>
    </aside>
    <div class="scrim" onClick=${() => setMenu(false)}></div>
    <div class="main">
      <div class="topbar">
        <button class="icon-btn menu-btn" onClick=${() => setMenu(!menu)} aria-label="תפריט – פרטים כלליים וכל המסכים">☰</button>
        ${(cur[0] !== 'dashboard' || route[1]) && html`<button class="back-btn" onClick=${goBack} aria-label="חזרה למסך הקודם" title="חזרה למסך הקודם">➜</button>`}
        <a class="top-brand" href="#/dashboard" aria-label="למסך הראשי">💙 <b>אבא <span>360</span></b></a>
        ${cur[0] !== 'dashboard' && html`<b class="top-title">${cur[1]}</b>`}
        <span class=${'sync ' + (s.online ? 'on' : 'off')} title=${s.lastSync ? 'סנכרון אחרון: ' + fmtDateTime(s.lastSync) : ''}>
          ${s.online ? (s.queue.length ? `⏳ ${s.queue.length} ממתינים` : html`✓<span class="sync-l"> מסונכרן</span>`) : '○ ללא חיבור'}
        </span>
        <${PresencePill} />
        <a class="chat-top" href="#/chat" aria-label=${"צ'אט משפחתי" + (unread ? ` – ${unread} הודעות חדשות` : '')}>💬<span class="chat-top-l">צ'אט</span>${unread > 0 && html`<i class="unread">${unread}</i>`}</a>
        <button class="icon-btn refresh-btn" onClick=${refreshApp} title="רענון — טעינת הגרסה והנתונים העדכניים" aria-label="רענון">🔄</button>
      </div>
      <${UpdateBar} />
      <main class="content"><${Page} route=${route} /></main>
    </div>
    <${PushGate} />
  </div>`;
}

function App() {
  const [state, setState] = useState({ phase: 'loading' });
  useEffect(() => {
    let alive = true;
    let currentEmail = null;
    async function onSession(session) {
      const em = session ? session.user.email : null;
      if (em && em === currentEmail) return; // כבר מחובר — אירוע כפול
      currentEmail = em;
      if (!session) { setState({ phase: 'login', err: new URLSearchParams(location.search).get('error_description') }); return; }
      try {
        const { data, error } = await sb.rpc('whoami');
        if (error) throw error;
        if (!data.role) { setState({ phase: 'noaccess', email: session.user.email }); return; }
        store.me = data;
        await store.loadAll();
        store.subscribe();
        startReminders();
        startVisitLog();
        startChat();
        startShopping();
        startAi();
        startPeople();
        startNotes();
        startGallery();
        startPush();
        if (alive) setState({ phase: 'app' });
      } catch (e) {
        // בלי אינטרנט: פתיחה מהעותק השמור במכשיר
        const cachedMe = JSON.parse(localStorage.getItem('me') || 'null');
        if (cachedMe && cachedMe.email === session.user.email) {
          store.me = cachedMe; await store.loadAll().catch(() => { }); store.subscribe();
          if (alive) setState({ phase: 'app' });
        } else setState({ phase: 'login', err: 'שגיאה בטעינה: ' + errText(e) });
        return;
      }
      localStorage.setItem('me', JSON.stringify(store.me));
    }
    sb.auth.getSession().then(({ data }) => onSession(data.session));
    const { data: sub } = sb.auth.onAuthStateChange((ev, session) => {
      if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') {
        if (ev === 'SIGNED_OUT') { localStorage.removeItem('me'); location.hash = ''; }
        onSession(session);
      }
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);
  let body;
  if (state.phase === 'loading') body = html`<div class="boot">טוען את התיק הרפואי…</div>`;
  else if (state.phase === 'login') body = html`<${Login} err=${state.err} />`;
  else if (state.phase === 'noaccess') body = html`<${NoAccess} email=${state.email} />`;
  else body = html`<${Shell} />`;
  return html`${body}<${ModalHost} /><${Toasts} />`;
}

export { Shell, NAV, markUpdateReady };

window.__booted = true; // כל קבצי האפליקציה נטענו
if (!window.__MR_TEST__) {
  render(html`<${App} />`, document.getElementById('app'));
  if ('serviceWorker' in navigator && !isLocal) {
    const hadController = !!navigator.serviceWorker.controller; // בהתקנה ראשונה אין "גרסה חדשה"
    navigator.serviceWorker.register('sw.js').then(reg => {
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) markUpdateReady(); });
      // בדיקת עדכונים: כל 15 דקות, וגם בכל פעם שחוזרים לאפליקציה
      setInterval(() => reg.update().catch(() => { }), 15 * 60 * 1000);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => { }); });
    }).catch(() => { });
  }
}
