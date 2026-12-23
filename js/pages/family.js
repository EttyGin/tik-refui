import { html, useState, useStore, store, sb, fmtDate, toast, errText } from '../lib.js';
import { ROLES, label } from '../schema.js';
import { PageHead, Empty, openModal, closeModal, confirmDialog, Field } from '../components.js';
import { Avatar } from '../people.js';
import { escortStats, canonName, EscortPerson } from '../escorts.js';

const showEscort = p => openModal(`🤝 ${p.name} ליווה את אבא – ${p.dates.length} ${p.dates.length === 1 ? 'פעם' : 'פעמים'}`, html`<${EscortPerson} person=${p} />`, { wide: true });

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

export function Family() {
  const s = useStore();
  const admin = s.can('admin');
  const tasksOf = e => s.rows('tasks').filter(t => ['pending', 'scheduled', 'postponed'].includes(t.status) && t.responsible === e).length;
  const stats = escortStats(s.rows('events'));
  const escortOf = u => stats.find(x => x.name === canonName((u.display_name || '').trim()));
  async function toggle(u) {
    const ok = await confirmDialog(u.active ? 'ביטול גישה' : 'החזרת גישה', u.active ? `לבטל את הגישה של ${u.display_name || u.email}? הגישה תיחסם מיד, וכל המידע שהוסיף יישמר.` : `להחזיר את הגישה ל־${u.display_name || u.email}?`, u.active ? 'ביטול גישה' : 'החזרה', u.active);
    if (!ok) return;
    const { data, error } = await sb.from('allowed_emails').update({ active: !u.active }).eq('email', u.email).select().single();
    if (error) { toast(/מנהל פעיל/.test(error.message) ? 'חייב להישאר לפחות מנהל פעיל אחד' : errText(error), 'err'); return; }
    store.applyRow('allowed_emails', data); toast(data.active ? 'הגישה הוחזרה' : 'הגישה בוטלה');
  }
  async function toggleRemind(u, box) {
    const on = box.checked;
    const { data, error } = await sb.from('allowed_emails').update({ remind_visits: on }).eq('email', u.email).select().single();
    if (error) { toast(errText(error), 'err'); box.checked = !on; return; }
    const name = data.display_name || data.email;
    store.applyRow('allowed_emails', data); toast(on ? `נשמר: ${name} – להציג בקובייה` : `נשמר: ${name} – לא להציג בקובייה`);
  }
  return html`
  <${PageHead} title="בני משפחה והרשאות" sub="רק כתובות Gmail שברשימה יכולות להיכנס. כולם רואים את אותו תיק.">
    ${admin && html`<button class="btn primary" onClick=${() => openModal('הוספת בן משפחה', html`<${UserForm} />`)}>＋ הוספת כתובת מורשית</button>`}
  </${PageHead}>
  ${!admin && html`<div class="note info">רק מנהל מערכת יכול להוסיף או להסיר משתמשים.</div>`}
  <div class="cards">${s.users.map(u => html`<article class=${'card item ' + (u.active ? '' : 'dim')}>
    <div class="card-head"><h3 class="with-av"><${Avatar} email=${u.email} size=${34} /> ${u.display_name || u.email.split('@')[0]} ${u.email === s.me.email ? html`<small class="muted">(אני)</small>` : ''}</h3>
      <span class=${'badge r-' + u.role}>${label(ROLES, u.role).split(' –')[0]}</span></div>
    <p dir="ltr" class="muted ltr">${u.email}</p>
    <small class="muted">${u.active ? 'גישה פעילה' : '⛔ הגישה בוטלה'} · נוסף ${fmtDate(u.created_at)}${u.added_by ? ' ע״י ' + store.userName(u.added_by) : ''}</small>
    <small>משימות פתוחות באחריותו: ${tasksOf(u.email)} · ליווה את אבא: ${escortOf(u) ? html`<button type="button" class="link" onClick=${() => showEscort(escortOf(u))}>${escortOf(u).dates.length} פעמים – מתי?</button>` : '0 פעמים'}</small>
    ${admin && u.active && html`<label class="check"><input type="checkbox" checked=${u.remind_visits !== false} onChange=${e => toggleRemind(u, e.target)} />
      <span>להציג בקובייה "לא ביקרו באתר" אחרי ארבעה ימים בלי כניסה</span></label>`}
    ${admin && html`<div class="form-actions"><button class="btn small" onClick=${() => openModal('עריכת הרשאה', html`<${UserForm} user=${u} />`)}>✎ עריכה</button>
      <button class="btn small" onClick=${() => toggle(u)}>${u.active ? '⛔ ביטול גישה' : '↩ החזרת גישה'}</button>
      <button class="btn small" onClick=${() => inviteText(u)}>✉ הודעת הזמנה</button></div>`}
  </article>`)}</div>
  ${!s.users.length && html`<${Empty}>אין משתמשים</${Empty}>`}
  <section class="card"><h2>מי ליווה את אבא</h2>
    <p class="muted small">לפי שדה "מלווים" באירועים בציר הזמן. כל יום נספר פעם אחת, גם אם היו בו כמה אירועים. שיחות טלפון ותיאורים כלליים כמו "הבן" או "בן משפחה" לא נספרים.</p>
    ${stats.length ? html`<ul class="escort-stats">${stats.map(x => html`<li><details><summary><b>${x.name}</b> – ${x.dates.length} ${x.dates.length === 1 ? 'פעם' : 'פעמים'} <small class="muted">(לחצו לפירוט: תאריכים, מסמכים ותמונות)</small></summary>
      <${EscortPerson} person=${x} /></details></li>`)}</ul>`
      : html`<p class="muted">עדיין לא נרשמו מלווים באירועים.</p>`}
  </section>
  <section class="card"><h2>מה כל הרשאה מאפשרת</h2><ul>${ROLES.map(([k, l]) => html`<li><b>${l.split(' –')[0]}</b> – ${l.split('– ')[1]}</li>`)}</ul>
  <p class="muted small">כל פעולה של כל משתמש נרשמת ביומן הפעולות (מי, מתי, מה שונה). מחיקה מוחלטת אפשרית רק למנהל.</p></section>`;
}
