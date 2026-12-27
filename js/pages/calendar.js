import { html, useState, useStore, store, fmtDate, fmtTime, fmtDateTime, taskWhen, toISODate, todayISO, taskDate, HEB_DAYS, HEB_MONTHS, parseDate, matches, toast, errText, downloadBlob } from '../lib.js';
import { TASK_KINDS, TASK_STATUS, label, icon } from '../schema.js';
import { PageHead, AddBtn, editRecord, Empty, Search, refLabel, showConflict, openModal, closeModal, personName, familyNames } from '../components.js';
import { ConflictError } from '../lib.js';
import { OPEN_STATUSES, isNotice } from '../derive.js';
import { DocChip, apptDocs, uploadForAppt } from './documents.js';

// המסמכים שמהם נובעת המשימה: המסמך שסומן במפורש, ואם אין — המסמכים של האירוע שממנו היא נובעת
function taskDocs(t) {
  const out = [];
  const src = t.source_document_id && store.get('documents', t.source_document_id);
  if (src && !src.deleted_at) out.push(src);
  else if (t.related_event_id) store.rows('documents').filter(d => d.event_id === t.related_event_id).forEach(d => out.push(d));
  return out;
}

// תור שהגיע זמנו: אפשר להעלות ממנו מסמכים
export const apptArrived = t => NEEDS_ESCORT.includes(t.kind) && t.status !== 'cancelled' && !!t.start_at && taskDate(t) <= todayISO();
const addAt = date => editRecord('tasks', null, { defaults: { start_at: date ? new Date(date + 'T09:00').toISOString() : null, status: date ? 'scheduled' : 'pending' } });

async function setStatus(t, status) {
  try { await store.save('tasks', { status, done_at: status === 'done' ? new Date().toISOString() : null }, t); toast('הסטטוס עודכן: ' + label(TASK_STATUS, status)); }
  catch (e) { e instanceof ConflictError ? showConflict(e) : toast(errText(e), 'err'); }
}

// סוגי משימות שבהם אבא יוצא מהבית וצריך מלווה
const NEEDS_ESCORT = ['doctor_appt', 'treatment', 'blood_test', 'pet_ct', 'ct', 'followup', 'private', 'schedule'];

function EscortForm({ t }) {
  const [v, setV] = useState(personName(t.escort));
  const names = familyNames();
  const [other, setOther] = useState(!!v && !names.includes(v));
  const save = async val => {
    try { await store.save('tasks', { escort: (val || '').trim() || null }, t); closeModal(); toast(val ? `${val} ילווה את אבא` : 'המלווה הוסר'); }
    catch (e) { e instanceof ConflictError ? showConflict(e) : toast(errText(e), 'err'); }
  };
  return html`<p class="muted small">${t.title}${t.start_at ? ' · ' + taskWhen(t) : ''}</p>
    <div class="chips-btns">${names.map(n => html`<button type="button" class=${'btn small' + (n === v && !other ? ' primary' : '')} onClick=${() => save(n)}>${n}</button>`)}
      <button type="button" class=${'btn small' + (other ? ' primary' : '')} onClick=${() => { setOther(true); if (names.includes(v)) setV(''); }}>אחר</button></div>
    ${other && html`<label class="field"><span>שם המלווה</span><input type="text" value=${v} onInput=${e => setV(e.target.value)} placeholder="למשל: נהג, מטפל…" ref=${el => el && !el.dataset.f && (el.dataset.f = 1, el.focus())} /></label>`}
    <div class="form-actions">${other && html`<button class="btn primary" onClick=${() => save(v)}>שמירה</button>`}
      ${t.escort && html`<button class="btn" onClick=${() => save('')}>הסרת המלווה</button>`}
      <button class="btn" onClick=${closeModal}>ביטול</button></div>`;
}
export const pickEscort = t => openModal('🤝 מי ילווה את אבא?', html`<${EscortForm} t=${t} />`);

function TaskCard({ t, showDate = true }) {
  const late = OPEN_STATUSES.includes(t.status) && !isNotice(t) && taskDate(t) && taskDate(t) < todayISO();
  const docs = taskDocs(t);
  const mine = apptDocs(t);
  return html`<li class=${'task st-' + t.status + (late ? ' late' : '')}>
    <span class="ri-icon">${icon(TASK_KINDS, t.kind)}</span>
    <div class="ri-main" onClick=${() => editRecord('tasks', t)}>
      <b>${t.title}</b>
      <small>${[showDate && (t.start_at ? taskWhen(t) : t.due_date ? (isNotice(t) ? 'בתוקף עד ' : 'יעד: ') + fmtDate(t.due_date) : 'ללא מועד'), !showDate && t.start_at && (t.all_day ? 'שעה לא ידועה' : fmtTime(t.start_at)), label(TASK_KINDS, t.kind), t.location, refLabel('doctors', t.doctor_id) || refLabel('institutions', t.institution_id)].filter(Boolean).join(' · ')}</small>
      ${NEEDS_ESCORT.includes(t.kind) && html`<div class=${'escort-line' + (t.escort ? '' : ' empty')}>🤝 מלווה: ${t.escort ? html`<b>${personName(t.escort)}</b>` : html`<span>עדיין לא נקבע</span>`}
        ${store.can('write') && t.status !== 'done' && t.status !== 'cancelled' && html`<button type="button" class="link small" onClick=${e => { e.stopPropagation(); pickEscort(t); }}>${t.escort ? 'שינוי' : 'מי ילווה? לחצו לבחירה'}</button>`}</div>`}
      <small>${t.responsible && html`<span class="who">👤 אחראי: ${store.userName(t.responsible)}</span>`} ${t.escort && !NEEDS_ESCORT.includes(t.kind) && html`<span class="who">🤝 מלווה: ${personName(t.escort)}</span>`}
        ${t.needs_prep && html`<span class="badge v-uncertain">נדרשת הכנה</span>`} ${late && html`<span class="badge v-conflicting">באיחור</span>`}</small>
      ${t.doctor_request && html`<div class="task-request"><b>🩺 הרופא ביקש:</b>${'\n'}${t.doctor_request}</div>`}
      ${docs.length > 0 && html`<div class="task-docs"><span class="muted small">📄 לפי המסמך:</span> ${docs.map(d => html`<${DocChip} d=${d} small />`)}</div>`}
      ${mine.length > 0 && html`<div class="task-docs"><span class="muted small">📎 מהתור:</span> ${mine.map(d => html`<${DocChip} key=${d.id} d=${d} small />`)}</div>`}
      ${store.can('write') && apptArrived(t) && html`<div class="task-docs"><button type="button" class="btn small" onClick=${e => { e.stopPropagation(); uploadForAppt(t); }}>📎 העלאת מסמכים מהתור</button></div>`}
    </div>
    ${store.can('write') && html`<select class=${'status-sel st-' + t.status} value=${t.status} onChange=${e => setStatus(t, e.target.value)} aria-label="סטטוס">${TASK_STATUS.map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select>`}
    ${!store.can('write') && html`<span class="badge">${label(TASK_STATUS, t.status)}</span>`}
  </li>`;
}

function icsExport(tasks) {
  const esc = s => String(s || '').replace(/[\\,;]/g, m => '\\' + m).replace(/\n/g, '\\n');
  const stamp = d => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//family-medical-record//HE', 'CALSCALE:GREGORIAN'];
  tasks.filter(t => t.start_at).forEach(t => {
    lines.push('BEGIN:VEVENT', `UID:${t.id}@medical-record`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(t.start_at)}`, `DTEND:${stamp(new Date(new Date(t.start_at).getTime() + 3600e3))}`,
      `SUMMARY:${esc(t.title)}`, `LOCATION:${esc(t.location || refLabel('institutions', t.institution_id))}`,
      `DESCRIPTION:${esc([t.prep_instructions && 'הכנה: ' + t.prep_instructions, t.bring_documents && 'להביא: ' + t.bring_documents, t.escort && 'מלווה: ' + personName(t.escort)].filter(Boolean).join('\n'))}`);
    (t.remind_days || []).forEach(d => lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(t.title)}`, `TRIGGER:-P${d}D${d === 0 ? 'T2H' : ''}`.replace('-P0DT2H', '-PT2H'), 'END:VALARM'));
    lines.push('END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  downloadBlob(new Blob([lines.join('\r\n')], { type: 'text/calendar' }), 'יומן-רפואי.ics');
}

export function Calendar({ route }) {
  const s = useStore();
  const [view, setView] = useState(route[1] === 'tasks' ? 'tasks' : 'agenda');
  const [cursor, setCursor] = useState(todayISO());
  const [who, setWho] = useState('');
  const [q, setQ] = useState('');
  const [showDone, setShowDone] = useState(false);
  const all = s.rows('tasks').filter(t => (!who || t.responsible === who || t.escort === who) && matches({ ...t, _d: refLabel('doctors', t.doctor_id) }, q));
  const onDay = iso => all.filter(t => taskDate(t) === iso).sort((a, b) => (a.start_at || '').localeCompare(b.start_at || ''));
  const cur = parseDate(cursor);
  const shift = n => { const d = new Date(cur); if (view === 'month') d.setMonth(d.getMonth() + n, 1); else d.setDate(d.getDate() + n * (view === 'week' ? 7 : 1)); setCursor(toISODate(d)); };
  const today = todayISO();

  let body;
  if (view === 'agenda') {
    const upcoming = all.filter(t => !isNotice(t) && taskDate(t) && taskDate(t) >= today && (showDone || OPEN_STATUSES.includes(t.status))).sort((a, b) => taskDate(a).localeCompare(taskDate(b)) || (a.start_at || '').localeCompare(b.start_at || ''));
    const byDay = {}; upcoming.forEach(t => (byDay[taskDate(t)] = byDay[taskDate(t)] || []).push(t));
    body = Object.keys(byDay).length ? Object.entries(byDay).map(([d, list]) => html`<section class="day-group"><h3 class=${d === today ? 'today' : ''}>${d === today ? 'היום · ' : ''}יום ${HEB_DAYS[parseDate(d).getDay()]}, ${fmtDate(d)}</h3><ul class="tasks">${list.map(t => html`<${TaskCard} t=${t} showDate=${false} />`)}</ul></section>`)
      : html`<${Empty}>אין פעילויות מתוכננות מהיום והלאה</${Empty}>`;
  } else if (view === 'tasks') {
    const shown = all.filter(t => showDone || OPEN_STATUSES.includes(t.status));
    const open = shown.filter(t => !isNotice(t)), notices = shown.filter(isNotice);
    const late = open.filter(t => OPEN_STATUSES.includes(t.status) && taskDate(t) && taskDate(t) < today);
    const noDate = open.filter(t => !t.start_at && !late.includes(t));
    const sched = open.filter(t => t.start_at && !late.includes(t)).sort((a, b) => a.start_at.localeCompare(b.start_at));
    body = html`
      ${notices.length > 0 && html`<h3 class="sub">⚠️ מידע חשוב (${notices.length})</h3><ul class="tasks">${notices.map(t => html`<${TaskCard} t=${t} />`)}</ul>`}
      ${late.length > 0 && html`<h3 class="sub danger-text">באיחור / עבר המועד (${late.length})</h3><ul class="tasks">${late.map(t => html`<${TaskCard} t=${t} />`)}</ul>`}
      <h3 class="sub">צריך לקבוע / לבצע — עדיין בלי מועד (${noDate.length})</h3>${noDate.length ? html`<ul class="tasks">${noDate.map(t => html`<${TaskCard} t=${t} />`)}</ul>` : html`<p class="muted">אין</p>`}
      <h3 class="sub">מתוזמנות (${sched.length})</h3>${sched.length ? html`<ul class="tasks">${sched.map(t => html`<${TaskCard} t=${t} />`)}</ul>` : html`<p class="muted">אין</p>`}`;
  } else if (view === 'month') {
    const first = new Date(cur.getFullYear(), cur.getMonth(), 1);
    const start = new Date(first); start.setDate(1 - first.getDay());
    const cells = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
    body = html`<div class="month">${HEB_DAYS.map(d => html`<div class="mh">${d}</div>`)}
      ${cells.map(d => { const iso = toISODate(d); const list = onDay(iso); return html`<div class=${'mc' + (d.getMonth() !== cur.getMonth() ? ' out' : '') + (iso === today ? ' today' : '')} onClick=${() => { setCursor(iso); setView('day'); }}>
        <span class="mn">${d.getDate()}</span>${list.slice(0, 3).map(t => html`<span class=${'mt st-' + t.status} title=${t.title}>${icon(TASK_KINDS, t.kind)} ${t.start_at && !t.all_day ? fmtTime(t.start_at) + ' ' : ''}${t.title}</span>`)}${list.length > 3 && html`<span class="more">+${list.length - 3}</span>`}</div>`; })}</div>`;
  } else {
    const days = view === 'week' ? Array.from({ length: 7 }, (_, i) => { const d = new Date(cur); d.setDate(cur.getDate() - cur.getDay() + i); return toISODate(d); }) : [cursor];
    body = html`<div class=${view === 'week' ? 'week' : ''}>${days.map(d => html`<section class=${'day-col' + (d === today ? ' today' : '')}>
      <h3>${HEB_DAYS[parseDate(d).getDay()]} ${fmtDate(d)} ${s.can('write') && html`<button class="link small" onClick=${() => addAt(d)}>＋</button>`}</h3>
      ${onDay(d).length ? html`<ul class="tasks">${onDay(d).map(t => html`<${TaskCard} t=${t} showDate=${false} />`)}</ul>` : html`<p class="muted small">—</p>`}</section>`)}</div>`;
  }
  const title = view === 'month' ? `${HEB_MONTHS[cur.getMonth()]} ${cur.getFullYear()}` : view === 'week' ? `שבוע של ${fmtDate(toISODate(new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() - cur.getDay())))}` : view === 'day' ? `יום ${HEB_DAYS[cur.getDay()]}, ${fmtDate(cursor)}` : '';
  return html`
  <${PageHead} title="יומן ומשימות" sub="תורים, טיפולים, בדיקות ומשימות — עם אחראי ומלווה לכל פעילות">
    <${AddBtn} onClick=${() => addAt(['day', 'week', 'month'].includes(view) && cursor >= today ? cursor : null)}>פעילות / משימה</${AddBtn}>
    <button class="btn" onClick=${() => icsExport(s.rows('tasks').filter(t => OPEN_STATUSES.includes(t.status)))} title="קובץ שאפשר לפתוח ביומן גוגל / אאוטלוק">📆 ייצוא ליומן</button>
  </${PageHead}>
  <div class="tabs">${[['agenda', 'הקרוב'], ['tasks', 'משימות פתוחות'], ['day', 'יום'], ['week', 'שבוע'], ['month', 'חודש']].map(([k, l]) => html`<button class=${view === k ? 'on' : ''} onClick=${() => setView(k)}>${l}</button>`)}</div>
  <div class="filters">
    <${Search} value=${q} onInput=${setQ} />
    <select value=${who} onChange=${e => setWho(e.target.value)} aria-label="בן משפחה"><option value="">כל בני המשפחה</option><option value=${s.me.email}>רק שלי</option>
      ${s.users.filter(u => u.active && u.email !== s.me.email).map(u => html`<option value=${u.email}>${u.display_name || u.email}</option>`)}</select>
    ${['agenda', 'tasks'].includes(view) && html`<label class="check inline"><input type="checkbox" checked=${showDone} onChange=${e => setShowDone(e.target.checked)} /> הצגת שבוצעו / בוטלו</label>`}
    ${['day', 'week', 'month'].includes(view) && html`<div class="nav-arrows"><button class="btn small" onClick=${() => shift(-1)} aria-label="הקודם">→</button><b>${title}</b><button class="btn small" onClick=${() => shift(1)} aria-label="הבא">←</button><button class="btn small" onClick=${() => setCursor(today)}>היום</button></div>`}
  </div>
  ${body}`;
}
