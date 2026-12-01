import { html, useStore, store, fmtDate, fmtDateTime, taskWhen, todayISO } from '../lib.js';
import { treatmentStats, upcomingTasks, cycleDate, sinceDays } from '../derive.js';
import { EVENT_TYPES, TASK_KINDS, ALL_TABLES, label, icon } from '../schema.js';
import { PageHead, editRecord, refLabel, VerifBadge, SourceBadge, Empty, Details } from '../components.js';

const Age = ({ iso }) => {
  const d = sinceDays(iso);
  if (d == null) return null;
  return html`<span class=${'age ' + (d > 90 ? 'old' : d > 30 ? 'mid' : 'new')}>${d === 0 ? 'היום' : d > 90 ? `מידע היסטורי · לפני ${d} ימים` : `לפני ${d} ימים`}</span>`;
};

export function Status() {
  const s = useStore();
  const p = s.rows('patient_profile')[0];
  const st = treatmentStats();
  const events = s.rows('events').sort((a, b) => b.event_date.localeCompare(a.event_date));
  const lastOf = types => events.find(e => types.includes(e.event_type));
  const tests = [['בדיקת דם אחרונה', ['blood_test']], ['PET-CT אחרון', ['pet_ct']], ['CT אחרון', ['ct']], ['הדמיה אחרת', ['imaging']]]
    .map(([l, t]) => [l, lastOf(t)]);
  const recEvents = events.filter(e => e.recommendations || e.treatments_recommended || e.decision).slice(0, 4);
  const decisions = events.filter(e => e.event_type === 'decision').slice(0, 3);
  const plan = upcomingTasks().slice(0, 8);
  const waiting = s.rows('tasks').filter(t => ['results', 'schedule'].includes(t.kind) && ['pending', 'scheduled', 'postponed'].includes(t.status));
  const questions = s.rows('tasks').filter(t => t.kind === 'question' && t.status !== 'done' && t.status !== 'cancelled');
  const unclear = ['events', 'treatment_cycles', 'medications'].flatMap(t => s.rows(t).filter(r => ['uncertain', 'conflicting', 'missing'].includes(r.verification)).map(r => [t, r]));
  const lastUpdate = ALL_TABLES.flatMap(t => s.rows(t).map(r => r.updated_at)).sort().pop();
  const activeMeds = s.rows('medications').filter(m => m.status === 'active');

  const editProfile = () => editRecord('patient_profile', p || null, { defaults: { hmo: 'כללית' } });

  return html`
  <${PageHead} title="מה אנחנו יודעים על מצבו של אבא נכון להיום" sub=${'מבוסס רק על מידע שהוזן ואושר במערכת · עדכון אחרון: ' + (lastUpdate ? fmtDateTime(lastUpdate) : '—')}>
    ${s.can('write') && html`<button class="btn" onClick=${editProfile}>✎ עריכת פרטי האבחנה</button>`}
  </${PageHead}>
  <div class="note info small">המסך מציג מידע מתועד בלבד, ואינו מהווה הערכה רפואית. ליד כל פריט מוצג תאריך המקור — מידע בן יותר מ־90 יום מסומן כ"היסטורי".</div>

  <div class="grid2">
    <section class="card span2">
      <div class="card-head"><h2>האבחנה והמידע הבסיסי</h2></div>
      ${p ? html`<${Details} table="patient_profile" row=${p} skip=${['current_status', 'open_questions', 'notes']} />` : html`<${Empty}>עדיין לא הוזנו פרטי האבחנה. <button class="link" onClick=${editProfile}>להזנה עכשיו</button></${Empty}>`}
    </section>

    <section class="card">
      <div class="card-head"><h2>סיכום מהלך המחלה</h2></div>
      ${p && p.current_status ? html`<p class="pre">${p.current_status}</p><small class="muted">עודכן ${fmtDate(p.updated_at)} ע״י ${store.userName(p.updated_by)}</small>` : html`<${Empty}>אפשר לכתוב סיכום קצר בעריכת פרטי האבחנה. בשלב הבא ה־AI יציע סיכום אוטומטי לאישור.</${Empty}>`}
      <h3 class="sub">ציוני דרך</h3>
      <ul class="list compact">${events.filter(e => ['diagnosis', 'decision', 'hospitalization', 'pet_ct'].includes(e.event_type)).slice(0, 8).map(e => html`
        <li class="row-item" onClick=${() => location.hash = '#/timeline/' + e.id}><span class="ri-icon">${icon(EVENT_TYPES, e.event_type)}</span>
        <div class="ri-main"><b>${e.title || label(EVENT_TYPES, e.event_type)}</b><small>${fmtDate(e.event_date)}</small></div></li>`)}</ul>
    </section>

    <section class="card">
      <div class="card-head"><h2>הטיפול הנוכחי</h2><a class="small" href="#/treatments">לטיפולים ←</a></div>
      ${st.activeLine ? html`<dl class="kv">
        <dt>טיפול</dt><dd><b>${st.activeLine.name}</b> ${st.activeLine.treatment_type ? '· ' + st.activeLine.treatment_type : ''}</dd>
        <dt>מחזורים שניתנו בקו זה</dt><dd>${st.byLine(st.activeLine.id).filter(c => c.status === 'given').length}</dd>
        <dt>הטיפול האחרון</dt><dd>${st.last ? html`${fmtDate(cycleDate(st.last))} <${Age} iso=${cycleDate(st.last)} />` : '—'}</dd>
        <dt>תרופות במחזור האחרון</dt><dd>${st.last ? st.drugsOf(st.last.id).map(d => d.drug_name + (d.dose ? ` ${d.dose}${d.unit ? ' ' + d.unit : ''}` : '')).join(' · ') || '—' : '—'}</dd>
        <dt>הטיפול הבא</dt><dd>${st.next ? fmtDate(cycleDate(st.next)) : st.nextFromLast ? fmtDate(st.nextFromLast) : 'לא נקבע'}</dd>
      </dl>` : html`<${Empty}>אין קו טיפול שמסומן כ"פעיל"</${Empty}>`}
      <h3 class="sub">תרופות קבועות פעילות</h3>
      ${activeMeds.length ? html`<ul class="chips">${activeMeds.map(m => html`<li>${m.name}${m.dose ? ' ' + m.dose : ''}</li>`)}</ul>` : html`<p class="muted">—</p>`}
    </section>

    <section class="card">
      <div class="card-head"><h2>תוצאות הבדיקות האחרונות</h2></div>
      <dl class="kv">${tests.map(([l, e]) => html`<dt>${l}</dt><dd>${e ? html`<a href=${'#/timeline/' + e.id}>${fmtDate(e.event_date)}</a> <${Age} iso=${e.event_date} />
        ${(e.summary || e.conclusions) && html`<div class="pre small">${e.conclusions || e.summary}</div>`}` : '—'}</dd>`)}</dl>
      <p class="muted small">גרפים והשוואת ערכים לאורך זמן יתווספו במודול "בדיקות ותוצאות".</p>
    </section>

    <section class="card">
      <div class="card-head"><h2>המלצות והחלטות אחרונות</h2></div>
      ${[...decisions, ...recEvents.filter(e => !decisions.includes(e))].length ? html`<ul class="list">${[...decisions, ...recEvents.filter(e => !decisions.includes(e))].slice(0, 5).map(e => html`
        <li class="row-item" onClick=${() => location.hash = '#/timeline/' + e.id}><span class="ri-icon">${icon(EVENT_TYPES, e.event_type)}</span>
        <div class="ri-main"><b class="pre">${e.recommendations || e.conclusions || e.treatments_recommended || e.title}</b>
        <small>${fmtDate(e.event_date)}${e.doctor_id ? ' · ' + refLabel('doctors', e.doctor_id) : ''} <${Age} iso=${e.event_date} /></small></div>
        <${SourceBadge} s=${e.source_type} /></li>`)}</ul>` : html`<${Empty}>אין המלצות מתועדות</${Empty}>`}
    </section>

    <section class="card">
      <div class="card-head"><h2>התוכנית העתידית המתועדת</h2><a class="small" href="#/calendar">ליומן ←</a></div>
      ${plan.length ? html`<ul class="list compact">${plan.map(t => html`<li class="row-item" onClick=${() => editRecord('tasks', t)}><span class="ri-icon">${icon(TASK_KINDS, t.kind)}</span>
        <div class="ri-main"><b>${t.title}</b><small>${taskWhen(t)}</small></div></li>`)}</ul>` : html`<${Empty}>אין פעילויות מתוכננות</${Empty}>`}
    </section>

    <section class="card">
      <div class="card-head"><h2>ממתין · שאלות פתוחות · דורש בירור</h2></div>
      ${waiting.length > 0 && html`<h3 class="sub">בדיקות / תוצאות שממתינות</h3><ul class="list compact">${waiting.map(t => html`<li class="row-item" onClick=${() => editRecord('tasks', t)}><span class="ri-icon">${icon(TASK_KINDS, t.kind)}</span><div class="ri-main"><b>${t.title}</b></div></li>`)}</ul>`}
      ${(questions.length > 0 || (p && p.open_questions)) && html`<h3 class="sub">שאלות פתוחות לרופאים</h3>
        ${p && p.open_questions && html`<p class="pre">${p.open_questions}</p>`}
        <ul class="list compact">${questions.map(t => html`<li class="row-item" onClick=${() => editRecord('tasks', t)}><span class="ri-icon">❓</span><div class="ri-main"><b>${t.title}</b></div></li>`)}</ul>`}
      ${unclear.length > 0 && html`<h3 class="sub">מידע לא ודאי / סותר / חסר</h3><ul class="list compact">${unclear.map(([t, r]) => html`
        <li class="row-item" onClick=${() => editRecord(t, r)}><span class="ri-icon">⚠️</span><div class="ri-main"><b>${t === 'events' ? (r.title || label(EVENT_TYPES, r.event_type)) + ' · ' + fmtDate(r.event_date) : refLabel(t, r.id)}</b></div><${VerifBadge} v=${r.verification} /></li>`)}</ul>`}
      ${!waiting.length && !questions.length && !(p && p.open_questions) && !unclear.length && html`<${Empty}>אין פריטים פתוחים</${Empty}>`}
    </section>
  </div>`;
}
