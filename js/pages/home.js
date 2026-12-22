// המסך הראשי ("אבא 360"): רק מה שחשוב עכשיו, כל דבר בבאנר נפרד.
// 1. התור הבא + מי מלווה  2. המשימה הבאה  3. תרופות  4. תוצאות בדיקות אחרונות  5. עדכונים אחרונים
// שאר המידע נמצא בתפריט הצד ובמסך "פרטים כלליים".
import { html, useState, useStore, store, fmtDate, fmtTime, fmtDateTime, todayISO, daysBetween, taskDate, HEB_DAYS, toast, errText } from '../lib.js';
import { upcomingTasks, OPEN_STATUSES, bloodTestDue, isNotice, activeNotices } from '../derive.js';
import { TASK_KINDS, icon } from '../schema.js';
import { refLabel, editRecord, personName, openModal, closeModal } from '../components.js';
import { ShoppingList, useShopping, addToShopping } from '../shopping.js';
import { DocChip } from './documents.js';
import { pickEscort } from './calendar.js';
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

// ---------- 1. התור הבא ----------
function NextAppointment() {
  const [t, ...more] = upcomingTasks(APPT_KINDS).slice(0, 3); // התור הקרוב במלואו, ואחריו עוד שניים בשורה קצרה
  if (!t) return html`<section class="hb hb-appt empty-appt"><div class="hb-label">📅 התור הבא</div>
    <p class="hb-big">אין תור קרוב ביומן</p><a class="hb-btn" href="#/calendar">ליומן ←</a></section>`;
  const d = taskDate(t);
  const doc = store.get('documents', t.source_document_id);
  const prep = [...lines(t.prep_instructions), ...lines(t.bring_documents).map(x => 'להביא: ' + x)];
  return html`<section class="hb hb-appt">
    <div class="hb-label">📅 התור הבא <span class="hb-when">${inDays(d)}</span>
      <span class="hb-label-links"><button class="hb-link" onClick=${() => editRecord('tasks', t)}>פרטי התור</button> · <a class="hb-link" href="#/calendar">כל התורים</a></span></div>
    <div class="appt-date"><b>${dayName(d)}, ${fmtDate(d)}</b>${!t.all_day && html`<span class="appt-time">🕘 ${fmtTime(t.start_at)}</span>`}</div>
    <h2 class="appt-title">${icon(TASK_KINDS, t.kind)} ${t.title}</h2>
    ${(t.doctor_id || t.location || t.institution_id) && html`<p class="appt-where">${t.doctor_id ? '👨‍⚕️ ' + refLabel('doctors', t.doctor_id) : ''}${t.doctor_id && (t.location || t.institution_id) ? ' · ' : ''}${t.location || t.institution_id ? '📍 ' + (t.location || refLabel('institutions', t.institution_id)) : ''}</p>`}
    ${prep.length > 0 && html`<details class="appt-req appt-prep"><summary>📝 מה צריך להכין (${prep.length})</summary><ul>${prep.map(x => html`<li>${x}</li>`)}</ul></details>`}
    ${t.doctor_request && html`<details class="appt-req"><summary>🩺 מה הרופא ביקש</summary><p class="pre">${t.doctor_request}</p>${doc && html`<${DocChip} d=${doc} small />`}</details>`}
    <div class=${'appt-escort ' + (t.escort ? '' : 'none')}>
      ${t.escort ? html`<span>🤝 מלווה את אבא: <b>${personName(t.escort)}</b></span>` : html`<span>🤝 עדיין לא נקבע מי מלווה</span>`}
      <button class="hb-btn light" onClick=${() => pickEscort(t)}>${t.escort ? 'שינוי' : 'מי ילווה?'}</button>
    </div>
    ${more.length > 0 && html`<ul class="appt-more">${more.map(x => html`<li key=${x.id}>
      <button type="button" class="am-main" onClick=${() => editRecord('tasks', x)}><b>${icon(TASK_KINDS, x.kind)} ${x.title}</b>
        <span>${dayName(taskDate(x))}, ${fmtDate(taskDate(x))}${x.all_day ? '' : ' · ' + fmtTime(x.start_at)} · ${inDays(taskDate(x))}</span></button>
      <button type="button" class="am-escort" onClick=${() => pickEscort(x)}>🤝 ${x.escort ? personName(x.escort) : 'מי ילווה?'}</button></li>`)}</ul>`}
  </section>`;
}

// ---------- 2. המשימה הבאה ----------
export function nextTasks() {
  const today = todayISO();
  return store.rows('tasks').filter(t => OPEN_STATUSES.includes(t.status) && !isNotice(t) && !(t.start_at && APPT_KINDS.includes(t.kind)))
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
  return html`<section class="hb hb-card hb-task c-green">
    <div class="hb-head"><span class="hb-icon">✅</span><h2>המשימה הבאה</h2>
      <span class="hb-head-acts">${t && store.can('write') && html`<button class="btn small" disabled=${busy} onClick=${done}>✓ בוצע</button>`}
      <a class="btn small primary" href="#/calendar/tasks">כל המשימות${all.length ? ` (${all.length})` : ''}</a></span></div>
    ${t ? html`<div class="task-big" onClick=${() => editRecord('tasks', t)}>
        <b>${t.title}</b>
        <span class=${late ? 'danger-text' : 'muted'}>${d ? (late ? '⚠️ באיחור – היה צריך עד ' : 'עד ') + fmtDate(d) + ` (${inDays(d)})` : 'ללא תאריך יעד'}${t.responsible ? ' · אחראי: ' + store.userName(t.responsible) : ''}</span>
        ${t.doctor_request && html`<small class="muted">${short(t.doctor_request)}</small>`}
      </div>`
    : html`<p class="muted">אין משימות פתוחות 🎉</p>`}
  </section>`;
}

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
        <div class="hero-chips">${full && pending > 0 && html`<a class="hero-pill" href="#/review">✅ ${pending} ממתינים לאישור</a>`}<${PinAdd} /></div></div></div>
    </header>
    <${HonorQuote} />
    ${blood && html`<div class=${'blood-due' + (blood.passed ? '' : ' soon')} role="status"><span>🩸 <b>${blood.passed ? 'עבר חודש מבדיקות הדם האחרונות' : `לקבוע בדיקות דם ל־${fmtDate(blood.target)}`}</b> (${blood.passed ? '' : 'הקודמת: '}${fmtDate(blood.last)})</span>
      ${s.can('write') && html`<button class="btn small primary" onClick=${() => editRecord('tasks', null, { defaults: { title: 'בדיקות דם', kind: 'blood_test', due_date: blood.passed ? null : blood.target } })}>לקבוע</button>`}</div>`}
    <${PinnedNotes} />
    <div class="home-cards"><${NextAppointment} /><${NextTask} /></div>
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
    <${MissingVisitors} />
  </div>`;
}
