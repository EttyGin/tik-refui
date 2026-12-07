// "פרטים כלליים": כל מה שלא דחוף – אבחנה, טיפולים, רופאים, היסטוריה ומרשמים. כל אזור מתקפל.
import { html, useState, useStore, store, fmtDate, todayISO, taskDate, taskWhen } from '../lib.js';
import { treatmentStats, cycleDate } from '../derive.js';
import { EVENT_TYPES, TASK_KINDS, label, icon } from '../schema.js';
import { refLabel, editRecord } from '../components.js';
import { DocChip } from './documents.js';
import { APPT_KINDS } from './home.js';

const HIST_TYPES = ['oncologist', 'consultation', 'specialist', 'family_doctor', 'private', 'blood_test', 'ct', 'pet_ct', 'imaging', 'results', 'er', 'hospitalization', 'immuno', 'other_treatment'];
const tel = p => p ? html`<a class="tel" href=${'tel:' + p.replace(/[^\d+]/g, '')} dir="ltr">📞 ${p}</a>` : null;

function Section({ icon: ic, title, open = false, children, cls = '' }) {
  return html`<details class=${'dsec ' + cls} open=${open}><summary><span class="hb-icon">${ic}</span><b>${title}</b></summary><div class="dsec-body">${children}</div></details>`;
}

export function Details() {
  const s = useStore();
  const p = s.rows('patient_profile')[0] || {};
  const st = treatmentStats();
  const [allHist, setAllHist] = useState(false);
  const today = todayISO();
  const doctors = s.rows('doctors').sort((a, b) => (b.is_key ? 1 : 0) - (a.is_key ? 1 : 0) || a.full_name.localeCompare(b.full_name, 'he'));
  const hist = [
    ...s.rows('events').filter(e => HIST_TYPES.includes(e.event_type) && e.event_date <= today).map(e => ({ d: e.event_date, i: icon(EVENT_TYPES, e.event_type), t: e.title || label(EVENT_TYPES, e.event_type), href: '#/timeline/' + e.id })),
    ...s.rows('tasks').filter(t => APPT_KINDS.includes(t.kind) && t.status === 'done' && taskDate(t) && !t.related_event_id).map(t => ({ d: taskDate(t), i: icon(TASK_KINDS, t.kind), t: t.title, open: () => editRecord('tasks', t) })),
  ].sort((a, b) => b.d.localeCompare(a.d));
  const rx = s.rows('documents').filter(d => d.category === 'מרשם').sort((a, b) => (b.doc_date || '').localeCompare(a.doc_date || ''));
  const active = st.activeLine;
  return html`<div class="details-page">
    <header class="hero small"><h1>📋 פרטים כלליים</h1><p>כל המידע שאינו דחוף, מסודר לפי נושאים</p></header>

    <${Section} icon="🩺" title="המחלה והאבחנה" open>
      <dl class="dl">
        <dt>תאריך גילוי המחלה</dt><dd>${p.diagnosis_date ? fmtDate(p.diagnosis_date) : '—'}</dd>
        <dt>האבחנה</dt><dd>${p.diagnosis || '—'}</dd>
        ${p.diagnosis_details && html`<dt>פרטי האבחנה</dt><dd class="pre">${p.diagnosis_details}</dd>`}
        ${p.allergies && html`<dt>רגישויות</dt><dd class="pre">${p.allergies}</dd>`}
        ${p.background_conditions && html`<dt>מחלות רקע</dt><dd class="pre">${p.background_conditions}</dd>`}
      </dl>
      <a class="small" href="#/status">למצב הרפואי המלא ←</a>
    </${Section}>

    <${Section} icon="💉" title="טיפולים" open>
      <dl class="dl">
        <dt>הטיפול הנוכחי</dt><dd>${active ? html`<b>${active.name}</b>${active.start_date ? ' · מ־' + fmtDate(active.start_date) : ''}` : '—'}</dd>
        <dt>מחזורי טיפול שניתנו</dt><dd><b>${st.given.length}</b>${st.unverified.length ? ` (${st.unverified.length} עדיין לא אומתו)` : ''}</dd>
        <dt>הטיפול האחרון</dt><dd>${st.last ? `${fmtDate(cycleDate(st.last))} · ${refLabel('treatment_lines', st.last.line_id)} · מחזור ${st.last.cycle_number}` : '—'}</dd>
        <dt>קווי טיפול</dt><dd>${st.lines.map(l => html`<div>${l.status === 'active' ? '🟢' : '⚪'} ${l.name}${l.start_date ? ` (${fmtDate(l.start_date)}${l.end_date ? '–' + fmtDate(l.end_date) : ''})` : ''}</div>`)}</dd>
      </dl>
      <a class="small" href="#/treatments">לכל הטיפולים ←</a>
    </${Section}>

    <${Section} icon="👨‍⚕️" title=${`רופאים וטלפונים (${doctors.length})`}>
      <ul class="doc-phones">${doctors.map(d => html`<li><div><a href=${'#/doctors/' + d.id}><b>${d.full_name}</b></a>${d.is_key ? html` <span class="badge">מרכזי</span>` : ''}
        <small>${[d.specialty, d.institution_id && refLabel('institutions', d.institution_id)].filter(Boolean).join(' · ')}</small></div>${tel(d.phone)}</li>`)}</ul>
      <a class="small" href="#/doctors">לרופאים ואנשי קשר ←</a>
    </${Section}>

    <${Section} icon="🕓" title=${`היסטוריית תורים ובדיקות (${hist.length})`}>
      <ul class="hist-list">${(allHist ? hist : hist.slice(0, 15)).map(h => html`<li onClick=${() => h.href ? (location.hash = h.href) : h.open()}><span class="hist-d">${fmtDate(h.d)}</span><span>${h.i} ${h.t}</span></li>`)}</ul>
      ${hist.length > 15 && html`<button class="btn small" onClick=${() => setAllHist(!allHist)}>${allHist ? 'הצג פחות' : `הצג את כל ${hist.length}`}</button>`}
      <a class="small" href="#/timeline">לציר הזמן המלא ←</a>
    </${Section}>

    <${Section} icon="📝" title=${`מרשמים (${rx.length})`}>
      ${rx.length ? html`<div class="doc-chips">${rx.map(d => html`<${DocChip} d=${d} />`)}</div>` : html`<p class="muted">אין מסמכים מסוג "מרשם" בתיק.</p>`}
      <a class="small" href="#/medications">לתרופות ותופעות לוואי ←</a>
    </${Section}>

    <${Section} icon="🗂️" title="כל שאר המסכים">
      <div class="all-links">${[['overview', '📊 לוח בקרה מלא'], ['lookup', '🔎 בירור פרטים'], ['timeline', '📜 ציר זמן'], ['documents', '📁 מסמכים'], ['album', '🖼️ אלבום וכתבים'], ['dailylog', '📝 יומן מצב'], ['family', '👨‍👩‍👦 בני משפחה'], ['about', 'ℹ️ מדריך למשפחה']]
        .map(([k, l]) => html`<a class="btn" href=${'#/' + k}>${l}</a>`)}</div>
    </${Section}>
  </div>`;
}
