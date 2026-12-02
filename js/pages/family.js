import { html, useState, useStore, store, sb, fmtDate, toast, errText } from '../lib.js';
import { ROLES, label } from '../schema.js';
import { PageHead, Empty, openModal, closeModal, confirmDialog, Field } from '../components.js';

function UserForm({ user }) {
  const [v, setV] = useState(user ? { ...user } : { email: '', display_name: '', role: 'member', active: true });
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const email = v.email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('כתובת מייל לא תקינה', 'err'); return; }
    setBusy(true);
    const row = { email, display_name: v.display_name || null, role: v.role, active: v.active };
    const { data, error } = user ? await sb.from('allowed_emails').update(row).eq('email', user.email).select().single()
      : await sb.from('allowed_emails').insert(row).select().single();
    setBusy(false);
    if (error) { toast(/duplicate/.test(error.message) ? 'הכתובת כבר ברשימה' : /מנהל פעיל/.test(error.message) ? 'חייב להישאר לפחות מנהל פעיל אחד' : errText(error), 'err'); return; }
    store.applyRow('allowed_emails', data);
    toast(user ? 'ההרשאה עודכנה' : 'הכתובת נוספה לרשימת המורשים');
    closeModal();
    if (!user) inviteText(data);
  }
  return html`<form onSubmit=${submit} class="record-form"><div class="form-grid">
    <${Field} f=${{ k: 'email', label: 'כתובת Gmail', type: 'email', required: true }} value=${v.email} onInput=${x => setV({ ...v, email: x })} />
    <${Field} f=${{ k: 'display_name', label: 'שם לתצוגה (למשל: אהרלה)', type: 'text' }} value=${v.display_name} onInput=${x => setV({ ...v, display_name: x })} />
    <${Field} f=${{ k: 'role', label: 'הרשאה', type: 'select', options: ROLES }} value=${v.role} onInput=${x => setV({ ...v, role: x || 'member' })} />
    <${Field} f=${{ k: 'active', label: 'גישה פעילה', type: 'bool' }} value=${v.active} onInput=${x => setV({ ...v, active: x })} />
  </div>
  <div class="form-actions"><button class="btn primary" disabled=${busy}>${busy ? 'שומר…' : 'שמירה'}</button><button type="button" class="btn" onClick=${closeModal}>ביטול</button></div></form>`;
}

function inviteText(u) {
  const link = location.origin + location.pathname;
  const text = `שלום ${u.display_name || ''},\nהוספתי אותך לתיק הרפואי המשפחתי של אבא.\n\n1. פותחים את הקישור בכרום (במחשב או בטלפון אנדרואיד):\n${link}\n2. לוחצים "כניסה עם חשבון Google" ובוחרים בחשבון ${u.email}\n3. כדי להתקין כאפליקציה: בתפריט של כרום (⋮) בוחרים "התקנת אפליקציה" / "הוספה למסך הבית".`;
  openModal('הודעת הזמנה לשליחה', html`<p>הכתובת נוספה. אפשר להעתיק את ההודעה ולשלוח לבן המשפחה בוואטסאפ או במייל:</p>
    <textarea rows="9" readonly onFocus=${e => e.target.select()}>${text}</textarea>
    <div class="form-actions"><button class="btn primary" onClick=${() => navigator.clipboard.writeText(text).then(() => toast('ההודעה הועתקה'))}>📋 העתקה</button><button class="btn" onClick=${closeModal}>סגירה</button></div>`);
}

// ספירת ליווי לפי שדה "מלווים" באירועים: כל יום נספר פעם אחת לכל מלווה.
// לא נספרים: שיחות טלפוניות, ותיאורים כלליים ("הבן", "בן משפחה") שאי אפשר לשייך לאדם מסוים.
const GENERIC = /^(הבן|הבנים|בן משפחה|בני משפחה|נכד|נכדה|הבת)$/;
const ALIASES = { 'אהרון': 'אהרלה', 'דוד': 'דודי' };
function escortStats(events) {
  const map = new Map();
  for (const e of events) {
    if (!e.escorts || /טלפוני/.test(e.escorts) || !e.event_date) continue;
    for (let part of e.escorts.split(/[+,;/]| ו(?=[א-ת])/)) {
      let name = part.replace(/\(.*?\)/g, '').trim();
      name = ALIASES[name] || name;
      if (!name || GENERIC.test(name) || name.length > 20) continue;
      if (!map.has(name)) map.set(name, new Set());
      map.get(name).add(e.event_date);
    }
  }
  return [...map.entries()].map(([name, d]) => ({ name, dates: [...d].sort() }))
    .sort((a, b) => b.dates.length - a.dates.length);
}

export function Family() {
  const s = useStore();
  const admin = s.can('admin');
  const tasksOf = e => s.rows('tasks').filter(t => ['pending', 'scheduled', 'postponed'].includes(t.status) && t.responsible === e).length;
  const stats = escortStats(s.rows('events'));
  const escorts = u => { const n = (u.display_name || '').trim(); const r = stats.find(x => x.name === (ALIASES[n] || n)); return r ? r.dates.length : 0; };
  async function toggle(u) {
    const ok = await confirmDialog(u.active ? 'ביטול גישה' : 'החזרת גישה', u.active ? `לבטל את הגישה של ${u.display_name || u.email}? הגישה תיחסם מיד, וכל המידע שהוסיף יישמר.` : `להחזיר את הגישה ל־${u.display_name || u.email}?`, u.active ? 'ביטול גישה' : 'החזרה', u.active);
    if (!ok) return;
    const { data, error } = await sb.from('allowed_emails').update({ active: !u.active }).eq('email', u.email).select().single();
    if (error) { toast(/מנהל פעיל/.test(error.message) ? 'חייב להישאר לפחות מנהל פעיל אחד' : errText(error), 'err'); return; }
    store.applyRow('allowed_emails', data); toast(data.active ? 'הגישה הוחזרה' : 'הגישה בוטלה');
  }
  return html`
  <${PageHead} title="בני משפחה והרשאות" sub="רק כתובות Gmail שברשימה יכולות להיכנס. כולם רואים את אותו תיק.">
    ${admin && html`<button class="btn primary" onClick=${() => openModal('הוספת בן משפחה', html`<${UserForm} />`)}>＋ הוספת כתובת מורשית</button>`}
  </${PageHead}>
  ${!admin && html`<div class="note info">רק מנהל מערכת יכול להוסיף או להסיר משתמשים.</div>`}
  <div class="cards">${s.users.map(u => html`<article class=${'card item ' + (u.active ? '' : 'dim')}>
    <div class="card-head"><h3>${u.display_name || u.email.split('@')[0]} ${u.email === s.me.email ? html`<small class="muted">(אני)</small>` : ''}</h3>
      <span class=${'badge r-' + u.role}>${label(ROLES, u.role).split(' –')[0]}</span></div>
    <p dir="ltr" class="muted ltr">${u.email}</p>
    <small class="muted">${u.active ? 'גישה פעילה' : '⛔ הגישה בוטלה'} · נוסף ${fmtDate(u.created_at)}${u.added_by ? ' ע״י ' + store.userName(u.added_by) : ''}</small>
    <small>משימות פתוחות באחריותו: ${tasksOf(u.email)} · ליווה את אבא: ${escorts(u)} פעמים</small>
    ${admin && html`<div class="form-actions"><button class="btn small" onClick=${() => openModal('עריכת הרשאה', html`<${UserForm} user=${u} />`)}>✎ עריכה</button>
      <button class="btn small" onClick=${() => toggle(u)}>${u.active ? '⛔ ביטול גישה' : '↩ החזרת גישה'}</button>
      <button class="btn small" onClick=${() => inviteText(u)}>✉ הודעת הזמנה</button></div>`}
  </article>`)}</div>
  ${!s.users.length && html`<${Empty}>אין משתמשים</${Empty}>`}
  <section class="card"><h2>מי ליווה את אבא</h2>
    <p class="muted small">לפי שדה "מלווים" באירועים בציר הזמן. כל יום נספר פעם אחת, גם אם היו בו כמה אירועים. שיחות טלפון ותיאורים כלליים כמו "הבן" או "בן משפחה" לא נספרים.</p>
    ${stats.length ? html`<ul class="escort-stats">${stats.map(x => html`<li><details><summary><b>${x.name}</b> – ${x.dates.length} ${x.dates.length === 1 ? 'פעם' : 'פעמים'}</summary>
      <small class="muted">${x.dates.map(d => fmtDate(d)).join(' · ')}</small></details></li>`)}</ul>`
      : html`<p class="muted">עדיין לא נרשמו מלווים באירועים.</p>`}
  </section>
  <section class="card"><h2>מה כל הרשאה מאפשרת</h2><ul>${ROLES.map(([k, l]) => html`<li><b>${l.split(' –')[0]}</b> – ${l.split('– ')[1]}</li>`)}</ul>
  <p class="muted small">כל פעולה של כל משתמש נרשמת ביומן הפעולות (מי, מתי, מה שונה). מחיקה מוחלטת אפשרית רק למנהל.</p></section>`;
}
