// המסך הראשי ("אבא 360"): רק מה שחשוב עכשיו, כל דבר בבאנר נפרד.
// 1. התור הבא + מי מלווה  2. המשימה הבאה  3. תרופות  4. תוצאות בדיקות אחרונות  5. עדכונים אחרונים
// שאר המידע נמצא בתפריט הצד ובמסך "פרטים כלליים".
import { html, useState, useStore, store, fmtDate, fmtTime, fmtDateTime, todayISO, daysBetween, taskDate, HEB_DAYS, toast, errText } from '../lib.js';
import { upcomingTasks, OPEN_STATUSES } from '../derive.js';
import { TASK_KINDS, icon } from '../schema.js';
import { refLabel, editRecord, personName } from '../components.js';
import { DocChip } from './documents.js';
import { pickEscort } from './calendar.js';
import { useRecentActivity, describeAudit } from './dashboard.js';
import { TESTS, testHistory } from './lookup.js';

export const APPT_KINDS = ['doctor_appt', 'treatment', 'blood_test', 'pet_ct', 'ct', 'followup', 'private'];
const inDays = d => { const n = daysBetween(todayISO(), d); return n === 0 ? 'היום' : n === 1 ? 'מחר' : n === 2 ? 'מחרתיים' : n > 0 ? `בעוד ${n} ימים` : n === -1 ? 'אתמול' : `לפני ${-n} ימים`; };
const dayName = d => 'יום ' + HEB_DAYS[new Date(d + 'T12:00:00').getDay()];
const short = (s, n = 110) => { s = (s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s; };
const lines = s => (s || '').split(/\n+/).map(x => x.trim()).filter(Boolean);

// ---------- 1. התור הבא ----------
function NextAppointment() {
  const t = upcomingTasks(APPT_KINDS)[0];
  if (!t) return html`<section class="hb hb-appt empty-appt"><div class="hb-label">📅 התור הבא</div>
    <p class="hb-big">אין תור קרוב ביומן</p><a class="hb-btn" href="#/calendar">ליומן ←</a></section>`;
  const d = taskDate(t);
  const doc = store.get('documents', t.source_document_id);
  const prep = [...lines(t.prep_instructions), ...lines(t.bring_documents).map(x => 'להביא: ' + x)];
  return html`<section class="hb hb-appt">
    <div class="hb-label">📅 התור הבא <span class="hb-when">${inDays(d)}</span></div>
    <div class="appt-date"><b>${dayName(d)}, ${fmtDate(d)}</b>${!t.all_day && html`<span class="appt-time">🕘 ${fmtTime(t.start_at)}</span>`}</div>
    <h2 class="appt-title">${icon(TASK_KINDS, t.kind)} ${t.title}</h2>
    ${(t.doctor_id || t.location || t.institution_id) && html`<p class="appt-where">${t.doctor_id ? '👨‍⚕️ ' + refLabel('doctors', t.doctor_id) : ''}${t.doctor_id && (t.location || t.institution_id) ? ' · ' : ''}${t.location || t.institution_id ? '📍 ' + (t.location || refLabel('institutions', t.institution_id)) : ''}</p>`}
    ${prep.length > 0 && html`<div class="appt-prep"><b>מה צריך להכין:</b><ul>${prep.map(x => html`<li>${x}</li>`)}</ul></div>`}
    ${t.doctor_request && html`<details class="appt-req"><summary>🩺 מה הרופא ביקש</summary><p class="pre">${t.doctor_request}</p>${doc && html`<${DocChip} d=${doc} small />`}</details>`}
    <div class=${'appt-escort ' + (t.escort ? '' : 'none')}>
      ${t.escort ? html`<span>🤝 מלווה את אבא: <b>${personName(t.escort)}</b></span>` : html`<span>🤝 עדיין לא נקבע מי מלווה</span>`}
      <button class="hb-btn light" onClick=${() => pickEscort(t)}>${t.escort ? 'שינוי' : 'מי ילווה?'}</button>
    </div>
    <div class="hb-actions"><button class="hb-link" onClick=${() => editRecord('tasks', t)}>כל פרטי התור</button><a class="hb-link" href="#/calendar">כל התורים ←</a></div>
  </section>`;
}

// ---------- 2. המשימה הבאה ----------
export function nextTasks() {
  const today = todayISO();
  return store.rows('tasks').filter(t => OPEN_STATUSES.includes(t.status) && !(t.start_at && APPT_KINDS.includes(t.kind)))
    .sort((a, b) => {
      const da = taskDate(a), db = taskDate(b);
      const ra = !da ? 2 : da < today ? 0 : 1, rb = !db ? 2 : db < today ? 0 : 1;
      return ra - rb || (da || '').localeCompare(db || '') || (a.created_at || '').localeCompare(b.created_at || '');
    });
}
function NextTask() {
  const all = nextTasks();
  const t = all[0];
  const [busy, setBusy] = useState(false);
  async function done() {
    setBusy(true);
    try { await store.save('tasks', { status: 'done', done_at: new Date().toISOString() }, t); toast('המשימה סומנה כבוצעה ✓'); }
    catch (e) { toast(errText(e), 'err'); }
    setBusy(false);
  }
  const d = t && taskDate(t);
  const late = d && d < todayISO();
  return html`<section class="hb hb-card c-green">
    <div class="hb-head"><span class="hb-icon">✅</span><h2>המשימה הבאה</h2></div>
    ${t ? html`<div class="task-big" onClick=${() => editRecord('tasks', t)}>
        <b>${t.title}</b>
        <span class=${late ? 'danger-text' : 'muted'}>${d ? (late ? '⚠️ באיחור – היה צריך עד ' : 'עד ') + fmtDate(d) + ` (${inDays(d)})` : 'ללא תאריך יעד'}${t.responsible ? ' · אחראי: ' + store.userName(t.responsible) : ''}</span>
        ${t.doctor_request && html`<small class="muted">${short(t.doctor_request)}</small>`}
      </div>
      <div class="hb-actions">
        ${store.can('write') && html`<button class="btn" disabled=${busy} onClick=${done}>✓ בוצע</button>`}
        <a class="btn primary" href="#/calendar/tasks">כל המשימות (${all.length})</a>
      </div>`
    : html`<p class="muted">אין משימות פתוחות 🎉</p><a class="btn" href="#/calendar/tasks">כל המשימות</a>`}
  </section>`;
}

// ---------- 3. תרופות ----------
function Meds() {
  const meds = store.rows('medications');
  const now = meds.filter(m => m.status !== 'stopped').sort((a, b) => (a.status === 'planned') - (b.status === 'planned') || a.name.localeCompare(b.name, 'he'));
  const past = meds.filter(m => m.status === 'stopped').sort((a, b) => (b.end_date || '').localeCompare(a.end_date || ''));
  const Row = ({ m, stopped }) => html`<li onClick=${() => editRecord('medications', m)}>
    <b>${m.name}</b>${m.status === 'planned' ? html`<span class="badge">מתוכננת</span>` : ''}
    <span>${stopped ? [m.start_date && 'מ־' + fmtDate(m.start_date), m.end_date && 'עד ' + fmtDate(m.end_date)].filter(Boolean).join(' ') : [m.dose, m.frequency].filter(Boolean).join(' · ') || '—'}</span></li>`;
  return html`<section class="hb hb-card c-blue">
    <div class="hb-head"><span class="hb-icon">💊</span><h2>תרופות</h2><a class="hb-more" href="#/medications">הכול ←</a></div>
    <h3 class="hb-sub">לוקח עכשיו (${now.length})</h3>
    ${now.length ? html`<ul class="med-list">${now.map(m => html`<${Row} m=${m} />`)}</ul>` : html`<p class="muted">לא רשומות תרופות פעילות</p>`}
    ${past.length > 0 && html`<details class="fold"><summary>לקח בעבר (${past.length})</summary><ul class="med-list past">${past.map(m => html`<${Row} m=${m} stopped />`)}</ul></details>`}
  </section>`;
}

// ---------- 4. תוצאות בדיקות אחרונות ----------
function Results() {
  const today = todayISO();
  const rows = TESTS.filter(t => !['onc', 'er'].includes(t.key)).map(t => {
    const g = testHistory(t).find(g => g.date <= today);
    if (!g) return null;
    const e = g.events[0];
    const text = e ? (e.conclusions || e.summary || e.title) : (g.docs[0] && g.docs[0].title);
    return { t, g, e, text };
  }).filter(Boolean).sort((a, b) => b.g.date.localeCompare(a.g.date));
  return html`<section class="hb hb-card c-purple">
    <div class="hb-head"><span class="hb-icon">🧪</span><h2>תוצאות בדיקות אחרונות</h2><a class="hb-more" href="#/lookup">בירור ←</a></div>
    ${rows.length ? html`<ul class="res-list">${rows.map(r => html`<li onClick=${() => { location.hash = r.e ? '#/timeline/' + r.e.id : '#/lookup/' + encodeURIComponent(r.t.label); }}>
      <div class="res-top"><b>${r.t.label}</b><span>${fmtDate(r.g.date)}</span></div>
      <small>${short(r.text, 120)}</small></li>`)}</ul>` : html`<p class="muted">אין עדיין תוצאות בדיקות</p>`}
  </section>`;
}

// ---------- 5. עדכונים אחרונים ----------
function Updates() {
  const all = useRecentActivity(20).filter(a => a.table_name !== 'family_chat');
  const [more, setMore] = useState(false);
  const list = more ? all : all.slice(0, 3);
  return html`<section class="hb hb-card c-yellow">
    <div class="hb-head"><span class="hb-icon">🔔</span><h2>עדכונים אחרונים</h2><a class="hb-more" href="#/history">היסטוריה ←</a></div>
    ${all.length ? html`<ul class="upd-list">${list.map(a => html`<li><b>${describeAudit(a)}</b><small>${store.userName(a.actor) || 'העוזר הממוחשב'} · ${fmtDateTime(a.at)}</small></li>`)}</ul>
      ${all.length > 3 && html`<button class="btn small" onClick=${() => setMore(!more)}>${more ? 'הצג פחות' : `הצג עוד (${all.length - 3})`}</button>`}`
    : html`<p class="muted">אין עדכונים להצגה</p>`}
  </section>`;
}

export function Home() {
  const s = useStore();
  const pending = ['events', 'treatment_cycles', 'medications'].reduce((n, t) => n + s.rows(t).filter(r => r.verification && r.verification !== 'verified').length, 0);
  const full = s.can('read');
  return html`<div class="home">
    <header class="hero">
      <div class="hero-brand"><span class="hero-photo"><img src="images/aba.jpg" alt="אבא" width="96" height="96" /><i>💙</i></span><div><h1>אבא <span>360</span></h1><p>התיק הרפואי המלא של אבא במקום אחד</p></div></div>
      <p class="hero-hello">שלום ${s.me.display_name || ''} · ${new Date().toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      ${full && pending > 0 && html`<a class="hero-pill" href="#/review">✅ ${pending} פריטים ממתינים לאישור</a>`}
    </header>
    <${NextAppointment} />
    <${NextTask} />
    ${full && html`<${Meds} />`}
    ${full && html`<${Results} />`}
    ${full && html`<${Updates} />`}
    <a class="hb hb-details" href="#/details"><span>📋</span><b>פרטים כלליים</b><small>אבחנה, טיפולים, רופאים, היסטוריה ומרשמים</small><i>←</i></a>
  </div>`;
}
