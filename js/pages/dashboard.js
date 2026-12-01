import { html, useState, useEffect, useStore, store, sb, fmtDate, fmtDateTime, taskWhen, todayISO, daysBetween, taskDate } from '../lib.js';
import { treatmentStats, upcomingTasks, overdueTasks, unscheduledTasks, openRecommendations, cycleDate } from '../derive.js';
import { TASK_KINDS, EVENT_TYPES, TABLE_LABELS, label, icon } from '../schema.js';
import { refLabel, editRecord, Empty } from '../components.js';
import { PATIENT_LABEL } from '../config.js';

const ACTION = { insert: 'הוסיף', update: 'עדכן', soft_delete: 'העביר לסל', restore: 'שחזר', delete: 'מחק' };

export function useRecentActivity(limit = 15) {
  const s = useStore();
  const [rows, setRows] = useState([]);
  const key = s.lastSync;
  useEffect(() => {
    if (!store.can('read')) return;
    const t = setTimeout(async () => {
      const { data } = await sb.from('audit_log').select('id,at,actor,table_name,row_id,action,changed_fields,new_data').order('at', { ascending: false }).limit(limit);
      if (data) setRows(data);
    }, 400);
    return () => clearTimeout(t);
  }, [key]);
  return rows;
}

export function describeAudit(a) {
  const d = a.new_data || {};
  const name = d.title || d.name || d.full_name || d.drug_name || d.description || d.display_name || d.email || (d.cycle_number ? 'מחזור ' + d.cycle_number : '') || '';
  return `${ACTION[a.action] || a.action} ${TABLE_LABELS[a.table_name] ? '· ' + TABLE_LABELS[a.table_name] : ''}${name ? ': ' + name : ''}`;
}

const TaskLine = ({ t }) => html`<li class="row-item" onClick=${() => editRecord('tasks', t)}>
  <span class="ri-icon">${icon(TASK_KINDS, t.kind)}</span>
  <div class="ri-main"><b>${t.title}</b>
    <small>${t.start_at ? taskWhen(t) : t.due_date ? 'יעד: ' + fmtDate(t.due_date) : 'ללא מועד'}${t.location ? ' · ' + t.location : ''}${t.responsible ? ' · אחראי: ' + store.userName(t.responsible) : ''}</small></div>
  ${taskDate(t) && taskDate(t) < todayISO() && html`<span class="badge v-conflicting">באיחור</span>`}
</li>`;

function Card({ title, href, children, cls = '' }) {
  return html`<section class=${'card ' + cls}><div class="card-head"><h2>${title}</h2>${href && html`<a href=${href} class="small">לכל הפרטים ←</a>`}</div>${children}</section>`;
}

export function Dashboard() {
  const s = useStore();
  const p = s.rows('patient_profile')[0] || {};
  const st = treatmentStats();
  const today = todayISO();
  const upcoming = upcomingTasks();
  const nextAppt = upcoming.find(t => ['doctor_appt', 'private'].includes(t.kind));
  const nextTest = upcoming.find(t => ['blood_test', 'pet_ct', 'ct', 'followup'].includes(t.kind));
  const nextTreatTask = upcoming.find(t => t.kind === 'treatment');
  const nextTreatDate = [nextTreatTask && taskDate(nextTreatTask), st.next && cycleDate(st.next), st.nextFromLast].filter(Boolean).sort()[0];
  const waitingResults = s.rows('tasks').filter(t => t.kind === 'results' && ['pending', 'scheduled', 'postponed'].includes(t.status));
  const recs = openRecommendations();
  const overdue = overdueTasks();
  const toSchedule = unscheduledTasks().filter(t => !overdue.includes(t));
  const mine = s.rows('tasks').filter(t => ['pending', 'scheduled', 'postponed'].includes(t.status) && t.responsible === s.me.email && !overdue.includes(t) && !toSchedule.includes(t));
  const keyDocs = s.rows('doctors').filter(d => d.is_key);
  const activity = useRecentActivity();
  const pendingVerify = ['events', 'treatment_cycles', 'medications'].reduce((n, t) => n + s.rows(t).filter(r => r.verification && r.verification !== 'verified').length, 0);
  const lastEvent = s.rows('events').sort((a, b) => b.event_date.localeCompare(a.event_date))[0];

  if (!s.can('read')) return html`<div class="grid2">
    <${Card} title="פעילויות קרובות" href="#/calendar">${upcoming.length ? html`<ul class="list">${upcoming.slice(0, 8).map(t => html`<${TaskLine} t=${t} />`)}</ul>` : html`<${Empty}>אין פעילויות מתוכננות</${Empty}>`}</${Card}>
    <${Card} title="המשימות שלי">${mine.length ? html`<ul class="list">${mine.map(t => html`<${TaskLine} t=${t} />`)}</ul>` : html`<${Empty}>אין משימות פתוחות שלך</${Empty}>`}</${Card}></div>`;

  return html`
  <div class="hello"><h1>שלום ${s.me.display_name || ''}</h1><p class="muted">${new Date().toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
  ${!p.diagnosis_date && !s.rows('events').length && html`<div class="note info">
    <b>ברוכים הבאים לתיק הרפואי!</b> כדאי להתחיל כך: (1) <a href="#/status">למלא את פרטי האבחנה</a>, (2) <a href="#/doctors">להוסיף את הרופאים</a>,
    (3) <a href="#/treatments">להזין את קווי הטיפול והמחזורים</a>, (4) <a href="#/documents">להעלות מסמכים</a>, (5) <a href="#/family">להוסיף את בני המשפחה</a>.</div>`}
  ${pendingVerify > 0 && html`<div class="note warn">יש ${pendingVerify} רשומות שעדיין לא אומתו מול המסמכים. <a href="#/review"><b>למסך "ממתין לאישור" ←</b></a></div>`}

  <div class="stats">
    <div class="stat"><small>גילוי המחלה</small><b>${p.diagnosis_date ? fmtDate(p.diagnosis_date) : '—'}</b><span>${p.diagnosis || 'לא הוזנה אבחנה'}</span></div>
    <div class="stat"><small>מחזורי טיפול שניתנו</small><b>${st.given.length}</b><span>${st.unverified.length ? `מהם ${st.unverified.length} לא מאומתים` : st.given.length ? 'כולם מאומתים' : ''}</span></div>
    <div class="stat"><small>הטיפול האחרון</small><b>${st.last ? fmtDate(cycleDate(st.last)) : '—'}</b><span>${st.last ? refLabel('treatment_lines', st.last.line_id) + ' · מחזור ' + st.last.cycle_number : ''}</span></div>
    <div class="stat"><small>הטיפול הבא</small><b>${nextTreatDate ? fmtDate(nextTreatDate) : '—'}</b><span>${nextTreatDate ? `בעוד ${daysBetween(today, nextTreatDate)} ימים` : 'לא נקבע'}</span></div>
  </div>

  <div class="grid2">
    <${Card} title="מה צפוי בהמשך" href="#/calendar">
      <dl class="kv">
        <dt>התור הקרוב</dt><dd>${nextAppt ? html`<a onClick=${() => editRecord('tasks', nextAppt)}>${taskWhen(nextAppt)} · ${nextAppt.title}</a>` : '—'}</dd>
        <dt>הבדיקה הבאה</dt><dd>${nextTest ? html`<a onClick=${() => editRecord('tasks', nextTest)}>${taskWhen(nextTest)} · ${nextTest.title}</a>` : '—'}</dd>
        <dt>ממתינים לתוצאות</dt><dd>${waitingResults.length ? waitingResults.map(t => t.title).join(' · ') : '—'}</dd>
      </dl>
      ${upcoming.length ? html`<ul class="list">${upcoming.slice(0, 6).map(t => html`<${TaskLine} t=${t} />`)}</ul>` : html`<${Empty}>אין פעילויות מתוכננות ביומן</${Empty}>`}
    </${Card}>

    <${Card} title="משימות פתוחות" href="#/calendar/tasks">
      ${overdue.length > 0 && html`<h3 class="sub danger-text">באיחור (${overdue.length})</h3><ul class="list">${overdue.slice(0, 5).map(t => html`<${TaskLine} t=${t} />`)}</ul>`}
      ${toSchedule.length > 0 && html`<h3 class="sub">צריך לקבוע / לבצע (${toSchedule.length})</h3><ul class="list">${toSchedule.slice(0, 6).map(t => html`<${TaskLine} t=${t} />`)}</ul>`}
      ${mine.length > 0 && html`<h3 class="sub">באחריותי (${mine.length})</h3><ul class="list">${mine.slice(0, 5).map(t => html`<${TaskLine} t=${t} />`)}</ul>`}
      ${!overdue.length && !toSchedule.length && !mine.length && html`<${Empty}>אין משימות פתוחות</${Empty}>`}
    </${Card}>

    <${Card} title="המלצות שטרם בוצעו" href="#/timeline">
      ${recs.length ? html`<ul class="list">${recs.slice(0, 6).map(e => html`<li class="row-item" onClick=${() => location.hash = '#/timeline/' + e.id}>
        <span class="ri-icon">📌</span><div class="ri-main"><b>${e.recommendations || e.tests_required || e.treatments_recommended}</b>
        <small>מ־${fmtDate(e.event_date)} ${e.doctor_id ? '· ' + refLabel('doctors', e.doctor_id) : ''} · לבצע עד ${fmtDate(e.followup_due)}</small></div>
        ${e.followup_due < today && html`<span class="badge v-conflicting">עבר המועד</span>`}</li>`)}</ul>`
      : html`<${Empty}>אין המלצות פתוחות עם מועד יעד. (המלצה נחשבת פתוחה כשיש לה "עד מתי לבצע" ואין משימה שבוצעה שקשורה אליה.)</${Empty}>`}
    </${Card}>

    <${Card} title="תמונת מצב" href="#/status">
      <dl class="kv">
        <dt>טיפול נוכחי</dt><dd>${st.activeLine ? st.activeLine.name : '—'}</dd>
        <dt>אירוע אחרון בציר</dt><dd>${lastEvent ? html`<a href=${'#/timeline/' + lastEvent.id}>${fmtDate(lastEvent.event_date)} · ${lastEvent.title || label(EVENT_TYPES, lastEvent.event_type)}</a>` : '—'}</dd>
        <dt>רופאים מרכזיים</dt><dd>${keyDocs.length ? keyDocs.map(d => html`<a href=${'#/doctors/' + d.id}>${d.full_name}</a> `) : '—'}</dd>
        <dt>תרופות פעילות</dt><dd>${s.rows('medications').filter(m => m.status === 'active').map(m => m.name).join(' · ') || '—'}</dd>
      </dl>
    </${Card}>

    <${Card} title="עדכונים אחרונים" href="#/history" cls="span2">
      ${activity.length ? html`<ul class="list compact">${activity.map(a => html`<li class="row-item"><span class="ri-icon">🕓</span>
        <div class="ri-main"><b>${describeAudit(a)}</b><small>${store.userName(a.actor) || 'המערכת'} · ${fmtDateTime(a.at)}</small></div></li>`)}</ul>`
      : html`<${Empty}>עדיין אין פעילות</${Empty}>`}
    </${Card}>
  </div>`;
}
