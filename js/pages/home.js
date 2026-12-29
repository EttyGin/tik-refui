// המסך הראשי ("אבא 360"): רק מה שחשוב עכשיו, כל דבר בבאנר נפרד.
// 1. שלושת התורים הקרובים + מי מלווה  2. מידע חשוב  3. ריבועים (תרופות, קניות, בדיקות, עדכונים, גלריה, אזור אישי)  4. מי לא נכנס
// שאר המידע נמצא בתפריט הצד ובמסך "פרטים כלליים".
import { html, useState, useStore, store, fmtDate, fmtTime, fmtDateTime, todayISO, daysBetween, taskDate, HEB_DAYS, HEB_MONTHS } from '../lib.js';
import { upcomingTasks, OPEN_STATUSES, bloodTestDue, isNotice, activeNotices } from '../derive.js';
import { TASK_KINDS, icon } from '../schema.js';
import { refLabel, editRecord, personName, openModal, closeModal } from '../components.js';
import { ShoppingList, useShopping, addToShopping } from '../shopping.js';
import { DocChip, apptDocs, uploadForAppt } from './documents.js';
import { pickEscort, apptArrived } from './calendar.js';
import { useRecentActivity, describeAudit } from './dashboard.js';
import { TESTS, testHistory } from './lookup.js';
import { HonorQuote, MissingVisitors } from '../family-corner.js';
import { PinnedNotes, PinAdd } from '../notes.js';
import { Gallery, galleryPhotos, useNewPhotos } from '../gallery.js';

export const APPT_KINDS = ['doctor_appt', 'treatment', 'blood_test', 'pet_ct', 'ct', 'followup', 'private'];
const inDays = d => { const n = daysBetween(todayISO(), d); return n === 0 ? 'היום' : n === 1 ? 'מחר' : n === 2 ? 'מחרתיים' : n > 0 ? `בעוד ${n} ימים` : n === -1 ? 'אתמול' : `לפני ${-n} ימים`; };
const dayName = d => 'יום ' + HEB_DAYS[new Date(d + 'T12:00:00').getDay()];
const short = (s, n = 110) => { s = (s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s; };
const lines = s => (s || '').split(/\n+/).map(x => x.trim()).filter(Boolean);

// ---------- 1. התורים הקרובים: שלושה כרטיסים, הקרוב ביותר גדול ובולט ----------
// כל סוג תור מקבל גוון משלו, כדי שיהיה קל להבחין
const KIND_HUE = { doctor_appt: 212, private: 212, treatment: 268, blood_test: 350, pet_ct: 186, ct: 186, followup: 28 };
function ApptCard({ t, first }) {
  const d = taskDate(t); const day = new Date(d + 'T12:00:00');
  const doc = store.get('documents', t.source_document_id);
  const prep = [...lines(t.prep_instructions), ...lines(t.bring_documents).map(x => 'להביא: ' + x)];
  const doctor = t.doctor_id && refLabel('doctors', t.doctor_id);
  const place = t.location || (t.institution_id && refLabel('institutions', t.institution_id));
  return html`<article class=${'ap' + (first ? ' first' : '')} style=${'--h:' + (KIND_HUE[t.kind] || 212)}>
    <button type="button" class="ap-main" title="לפרטי התור" onClick=${() => editRecord('tasks', t)}>
      <span class="ap-top"><span class="ap-date"><small>${HEB_MONTHS[day.getMonth()]}</small><b>${day.getDate()}</b></span>
        <span class="ap-when"><b>${inDays(d)}</b><small>${dayName(d)}</small><small class="ap-time">${t.all_day ? 'שעה לא ידועה' : fmtTime(t.start_at)}</small></span>
        <i class="ap-kind" aria-hidden="true">${icon(TASK_KINDS, t.kind)}</i></span>
      <b class="ap-title">${t.title}</b>
      ${doctor && !t.title.includes(doctor) && html`<span class="ap-line">${doctor}</span>`}
      ${place && html`<span class="ap-line">📍 ${place}</span>`}</button>
    ${prep.length > 0 && html`<details class="ap-more"><summary>מה צריך להכין</summary><ul>${prep.map(x => html`<li>${x}</li>`)}</ul></details>`}
    ${first && t.doctor_request && html`<details class="ap-more"><summary>מה הרופא ביקש</summary><p class="pre">${t.doctor_request}</p>${doc && html`<${DocChip} d=${doc} small />`}</details>`}
    ${store.can('write') && apptArrived(t) && html`<button type="button" class="btn small" onClick=${() => uploadForAppt(t)}>📎 העלאת מסמכים מהתור</button>`}
    <button type="button" class=${'ap-escort' + (t.escort ? '' : ' none')} onClick=${() => pickEscort(t)}>
      ${t.escort ? html`<span><small>מלווה</small> <b>${personName(t.escort)}</b></span><u>שינוי</u>` : html`<b>מי ילווה?</b><u>לבחירה</u>`}</button>
  </article>`;
}
// תורים מהשבוע האחרון: כאן מעלים את מה שקיבלנו מהרופא, בלי לעבור למסך המסמכים
function RecentAppts({ shown }) {
  if (!store.can('write')) return null;
  const list = store.rows('tasks').filter(t => APPT_KINDS.includes(t.kind) && apptArrived(t) && daysBetween(taskDate(t), todayISO()) <= 7 && !shown.includes(t))
    .sort((a, b) => b.start_at.localeCompare(a.start_at)).slice(0, 2);
  return list.map(t => { const docs = apptDocs(t); return html`<div class="ap-past" key=${t.id}>
    <button type="button" class="ap-past-t" title="לפרטי התור" onClick=${() => editRecord('tasks', t)}><small>${inDays(taskDate(t))}</small><b>${t.title}</b></button>
    <button type="button" class=${'btn small' + (docs.length ? '' : ' primary')} onClick=${() => uploadForAppt(t)}>${docs.length ? '＋ עוד מסמך' : '📎 העלאת מסמכים מהתור'}</button>
    ${docs.length > 0 && html`<div class="doc-chips">${docs.map(d => html`<${DocChip} key=${d.id} d=${d} small />`)}</div>`}</div>`; });
}
function Appointments() {
  const list = upcomingTasks(APPT_KINDS).slice(0, 3);
  const open = openTasks().length;
  return html`<section class="appts" aria-label="התורים הקרובים">
    <div class="appts-head"><h2>📅 התורים הקרובים</h2><a href="#/calendar">כל התורים</a>${open > 0 && html`<a href="#/calendar/tasks">משימות (${open})</a>`}</div>
    ${list.length ? html`<div class=${'appts-grid n' + list.length}>${list.map((t, i) => html`<${ApptCard} key=${t.id} t=${t} first=${i === 0} />`)}</div>`
      : html`<p class="appts-none">אין תור קרוב ביומן</p>`}
    <${RecentAppts} shown=${list} />
  </section>`;
}
const openTasks = () => store.rows('tasks').filter(t => OPEN_STATUSES.includes(t.status) && !isNotice(t) && !(t.start_at && APPT_KINDS.includes(t.kind)));

// ---------- מידע חשוב: אזהרות והנחיות שצריך לזכור, ולא משימות ----------
function NoticeView({ id }) {
  useStore();
  const t = store.get('tasks', id); if (!t) return null;
  const doc = store.get('documents', t.source_document_id);
  return html`<div class="sheet"><p class="pre notice-text">${t.doctor_request || t.notes || t.title}</p>
    ${doc && html`<${DocChip} d=${doc} small />`}
    ${t.due_date && html`<p class="muted small">בתוקף עד ${fmtDate(t.due_date)}</p>`}
    ${store.can('write') && html`<div class="form-actions"><button class="btn" onClick=${() => editRecord('tasks', t)}>✎ עריכה</button></div>`}</div>`;
}
const Notices = () => activeNotices().map(t => html`<button type="button" key=${t.id} class="notice-box" onClick=${() => openModal('⚠️ ' + t.title, html`<${NoticeView} id=${t.id} />`)}>
  <span class="nb-ic" aria-hidden="true">⚠️</span><span class="nb-t"><small>חשוב לדעת</small><b>${t.title}</b></span><span class="nb-go">לפרטים ←</span></button>`);

// ---------- 3. ריבועים: תרופות / רשימת קניות / בדיקות / עדכונים / פרטים כלליים ----------
// כל ריבוע פותח חלון עם התוכן המלא – כך המסך הראשי נשאר קליל.
const medsNow = () => store.rows('medications').filter(m => m.status !== 'stopped').sort((a, b) => (a.status === 'planned') - (b.status === 'planned') || a.name.localeCompare(b.name, 'he'));
const medsPast = () => store.rows('medications').filter(m => m.status === 'stopped').sort((a, b) => (b.end_date || '').localeCompare(a.end_date || ''));

function MedsBody() {
  useStore(); const shop = useShopping();
  const now = medsNow(), past = medsPast();
  const inCart = m => shop.some(r => r.status === 'needed' && r.medication_id === m.id);
  const Row = ({ m, stopped }) => html`<li class="med-card">
    <div class="med-top"><b onClick=${() => editRecord('medications', m)}>${m.name}</b>${m.status === 'planned' ? html`<span class="badge">מתוכננת</span>` : ''}
      ${!stopped && store.can('write') && html`<button class=${'shop-btn' + (inCart(m) ? ' on' : '')} disabled=${inCart(m)} onClick=${() => addToShopping(m.name, m.id)}>${inCart(m) ? '🛒 ברשימה' : '🛒 נגמר'}</button>`}</div>
    ${stopped
      ? html`<span class="muted">${[m.start_date && 'מ־' + fmtDate(m.start_date), m.end_date && 'עד ' + fmtDate(m.end_date)].filter(Boolean).join(' ') || 'הופסקה'}</span>`
      : html`<dl class="med-dl">
          ${m.dose && html`<dt>מינון</dt><dd>${m.dose}</dd>`}
          ${m.frequency && html`<dt>מתי</dt><dd>${m.frequency}</dd>`}
          ${m.route && html`<dt>איך</dt><dd>${m.route}</dd>`}
          ${m.purpose && html`<dt>למה</dt><dd>${m.purpose}</dd>`}
          ${!m.dose && !m.frequency && html`<dd class="muted">לא רשום מינון – אפשר ללחוץ על השם ולהשלים</dd>`}
        </dl>`}
    ${m.dose_changes && html`<details class="fold"><summary>שינויים במינון</summary><p class="pre small">${m.dose_changes}</p></details>`}
  </li>`;
  return html`<div class="sheet">
    <h3 class="sheet-sub">💊 לוקח עכשיו (${now.length})</h3>
    ${now.length ? html`<ul class="med-cards">${now.map(m => html`<${Row} m=${m} />`)}</ul>` : html`<p class="muted">לא רשומות תרופות פעילות</p>`}
    <h3 class="sheet-sub past">🗂️ לקח בעבר (${past.length})</h3>
    ${past.length ? html`<details class="fold"><summary>הצגת התרופות שהופסקו</summary><ul class="med-cards past">${past.map(m => html`<${Row} m=${m} stopped />`)}</ul></details>` : html`<p class="muted">אין תרופות שהופסקו</p>`}
    <div class="form-actions"><a class="btn" href="#/medications" onClick=${closeModal}>למסך התרופות המלא ←</a></div>
  </div>`;
}

const latestResults = () => {
  const today = todayISO();
  return TESTS.filter(t => !['onc', 'er'].includes(t.key)).map(t => {
    const g = testHistory(t).find(g => g.date <= today);
    if (!g) return null;
    const e = g.events[0];
    return { t, g, e, text: e ? (e.conclusions || e.summary || e.title) : (g.docs[0] && g.docs[0].title) };
  }).filter(Boolean).sort((a, b) => b.g.date.localeCompare(a.g.date));
};
function ResultsBody() {
  useStore();
  const rows = latestResults();
  return html`<div class="sheet">${rows.length ? html`<ul class="res-list">${rows.map(r => html`<li onClick=${() => { closeModal(); location.hash = r.e ? '#/timeline/' + r.e.id : '#/lookup/' + encodeURIComponent(r.t.label); }}>
      <div class="res-top"><b>${r.t.label}</b><span>${fmtDate(r.g.date)}</span></div>
      <small>${short(r.text, 160)}</small></li>`)}</ul>` : html`<p class="muted">אין עדיין תוצאות בדיקות</p>`}
    <div class="form-actions"><a class="btn" href="#/lookup" onClick=${closeModal}>בירור בדיקות ←</a></div></div>`;
}

function UpdatesBody() {
  const all = useRecentActivity(30).filter(a => !['family_chat', 'med_shopping'].includes(a.table_name));
  const [more, setMore] = useState(false);
  const list = more ? all : all.slice(0, 3);
  return html`<div class="sheet">${all.length ? html`<ul class="upd-list">${list.map(a => html`<li><b>${describeAudit(a)}</b><small>${store.userName(a.actor) || 'העוזר הממוחשב'} · ${fmtDateTime(a.at)}</small></li>`)}</ul>
      ${all.length > 3 && html`<button class="btn small" onClick=${() => setMore(!more)}>${more ? 'הצג פחות' : `הצג עוד (${all.length - 3})`}</button>`}`
    : html`<p class="muted">אין עדכונים להצגה</p>`}
    <div class="form-actions"><a class="btn" href="#/history" onClick=${closeModal}>כל ההיסטוריה ←</a></div></div>`;
}

const Tile = ({ icon: ic, title, sub, color, onClick, href, badge, i }) => {
  const inner = html`<span class="tile-ic">${ic}</span><b>${title}</b><small>${sub}</small>${badge ? html`<i class="tile-badge">${badge}</i>` : ''}`;
  return href ? html`<a class=${'tile ' + color} style=${'--i:' + i} href=${href}>${inner}</a>`
    : html`<button type="button" class=${'tile ' + color} style=${'--i:' + i} onClick=${onClick}>${inner}</button>`;
};

export function Home() {
  const s = useStore();
  const shop = useShopping();
  const newPhotos = useNewPhotos();
  const pending = ['events', 'treatment_cycles', 'medications'].reduce((n, t) => n + s.rows(t).filter(r => r.verification && r.verification !== 'verified').length, 0);
  const full = s.can('read');
  const nowN = medsNow().length;
  const need = shop.filter(r => r.status === 'needed');
  const res = full ? latestResults() : [];
  const upd = useRecentActivity(1);
  const blood = full && bloodTestDue();
  return html`<div class="home">
    <header class="hero">
      <div class="hero-brand"><span class="hero-photo"><img src="/images/aba.jpg" alt="אבא" width="96" height="96" onError=${e => { e.currentTarget.style.display = 'none'; e.currentTarget.parentElement.classList.add('no-img'); }} /><i>💙</i></span><div><h1>אבא <span>360</span></h1><p class="hero-hello">שלום ${s.me.display_name || ''} · ${new Date().toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <div class="hero-chips">${full && pending > 0 && html`<a class="hero-pill" href="#/review">${pending} ממתינים לאישור</a>`}<${PinAdd} /></div></div></div>
      <${PinnedNotes} />
    </header>
    <${MissingVisitors} />
    <${HonorQuote} />
    ${blood && html`<div class=${'blood-due' + (blood.passed ? '' : ' soon')} role="status"><span>🩸 <b>${blood.passed ? 'עבר חודש מבדיקות הדם האחרונות' : `לקבוע בדיקות דם ל־${fmtDate(blood.target)}`}</b> (${blood.passed ? '' : 'הקודמת: '}${fmtDate(blood.last)})</span>
      ${s.can('write') && html`<button class="btn small primary" onClick=${() => editRecord('tasks', null, { defaults: { title: 'בדיקות דם', kind: 'blood_test', due_date: blood.passed ? null : blood.target } })}>לקבוע</button>`}</div>`}
    <${Appointments} />
    <${Notices} />
    <nav class="tiles" aria-label="נושאים">
      ${full && html`<${Tile} i=${0} icon="💊" title="תרופות" color="t-blue" sub=${`${nowN} לוקח עכשיו`} onClick=${() => openModal('💊 תרופות', html`<${MedsBody} />`, { wide: true })} />`}
      <${Tile} i=${1} icon="🛒" title="רשימת קניות" color="t-green" sub=${need.length ? `${need.length} תרופות נגמרו` : 'הכול במלאי'} badge=${need.length || 0}
        onClick=${() => openModal('🛒 רשימת קניות – תרופות שנגמרו', html`<${ShoppingList} />`, { wide: true })} />
      ${full && html`<${Tile} i=${2} icon="🧪" title="בדיקות" color="t-purple" sub=${res[0] ? `${res[0].t.label} · ${fmtDate(res[0].g.date)}` : 'תוצאות אחרונות'} onClick=${() => openModal('🧪 תוצאות בדיקות אחרונות', html`<${ResultsBody} />`, { wide: true })} />`}
      ${full && html`<${Tile} i=${3} icon="🔔" title="עדכונים" color="t-yellow" sub=${upd[0] ? fmtDateTime(upd[0].at) : 'מה חדש בתיק'} onClick=${() => openModal('🔔 עדכונים אחרונים', html`<${UpdatesBody} />`, { wide: true })} />`}
      ${full && html`<${Tile} i=${4} icon="🖼️" title="גלריה" color="t-coral" sub=${newPhotos ? (newPhotos === 1 ? 'תמונה חדשה' : `${newPhotos} תמונות חדשות`) : `${galleryPhotos().length} תמונות`} badge=${newPhotos} onClick=${() => openModal('🖼️ גלריה', html`<${Gallery} />`, { wide: true })} />`}
      <${Tile} i=${5} icon="🙂" title="אזור אישי" color="t-teal" sub="תמונה, פתק והתראות" href="#/me" />
    </nav>
  </div>`;
}
