import { html, useState, useStore, store, fmtDate, matches, HEB_MONTHS, parseDate } from '../lib.js';
import { EVENT_TYPES, TASK_KINDS, TASK_STATUS, VERIFICATION, label, icon } from '../schema.js';
import { PageHead, Search, AddBtn, editRecord, deleteRecord, refLabel, VerifBadge, SourceBadge, Details, Empty, Meta } from '../components.js';
import { DocChip, uploadDialog } from './documents.js';
import { AiForEvent, useAi } from '../ai.js';

export function Timeline({ route }) {
  const s = useStore();
  const ai = useAi();
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [doc, setDoc] = useState('');
  const [ver, setVer] = useState('');
  const [asc, setAsc] = useState(false);
  if (route[1]) return html`<${EventView} id=${route[1]} />`;

  let rows = s.rows('events').filter(e => (!type || e.event_type === type || (type === '_visits' && ['oncologist', 'specialist', 'private', 'family_doctor', 'consultation', 'phone_call'].includes(e.event_type)) || (type === '_tests' && ['blood_test', 'pet_ct', 'ct', 'imaging', 'results'].includes(e.event_type)) || (type === '_treat' && ['chemo', 'immuno', 'other_treatment'].includes(e.event_type)))
    && (!doc || e.doctor_id === doc) && (!ver || e.verification === ver)
    && matches({ ...e, _d: refLabel('doctors', e.doctor_id), _i: refLabel('institutions', e.institution_id), _t: label(EVENT_TYPES, e.event_type), _dt: fmtDate(e.event_date) }, q));
  rows.sort((a, b) => asc ? a.event_date.localeCompare(b.event_date) || (a.event_time || '').localeCompare(b.event_time || '') : b.event_date.localeCompare(a.event_date) || (b.event_time || '').localeCompare(a.event_time || ''));

  let lastKey = '';
  return html`
  <${PageHead} title="ציר הזמן הרפואי" sub=${`${s.rows('events').length} אירועים מתועדים`}>
    <${AddBtn} onClick=${() => editRecord('events', null, { onSaved: r => { location.hash = '#/timeline/' + r.id; } })}>אירוע</${AddBtn}>
  </${PageHead}>
  <div class="filters">
    <${Search} value=${q} onInput=${setQ} placeholder="חיפוש חופשי: רופא, תרופה, מילה מתוך הסיכום…" />
    <select value=${type} onChange=${e => setType(e.target.value)} aria-label="סוג אירוע">
      <option value="">כל הסוגים</option><option value="_visits">— כל הביקורים והשיחות</option><option value="_tests">— כל הבדיקות</option><option value="_treat">— כל הטיפולים</option>
      ${EVENT_TYPES.map(([k, l, i]) => html`<option value=${k}>${i} ${l}</option>`)}
    </select>
    <select value=${doc} onChange=${e => setDoc(e.target.value)} aria-label="רופא"><option value="">כל הרופאים</option>
      ${s.rows('doctors').map(d => html`<option value=${d.id}>${d.full_name}</option>`)}</select>
    <select value=${ver} onChange=${e => setVer(e.target.value)} aria-label="אימות"><option value="">כל סטטוסי האימות</option>
      ${VERIFICATION.map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select>
    <button class="btn" onClick=${() => setAsc(!asc)}>${asc ? '⬆ מהישן לחדש' : '⬇ מהחדש לישן'}</button>
  </div>
  ${rows.length ? html`<ol class="timeline">${rows.map(e => {
    const d = parseDate(e.event_date); const key = `${d.getFullYear()}-${d.getMonth()}`;
    const head = key !== lastKey ? html`<li class="tl-month">${HEB_MONTHS[d.getMonth()]} ${d.getFullYear()}</li>` : null; lastKey = key;
    const docs = s.rows('documents').filter(x => x.event_id === e.id).length;
    return html`${head}<li class=${'tl-item t-' + e.event_type} onClick=${() => location.hash = '#/timeline/' + e.id}>
      <div class="tl-dot">${icon(EVENT_TYPES, e.event_type)}</div>
      <div class="tl-body">
        <div class="tl-top"><span class="tl-date">${fmtDate(e.event_date)}${e.event_time ? ' · ' + e.event_time.slice(0, 5) : ''}</span>
          <span class="tl-type">${label(EVENT_TYPES, e.event_type)}</span>${e.verification !== 'verified' && html`<${VerifBadge} v=${e.verification} />`}${e._pending && html`<span class="badge">ממתין לסנכרון</span>`}</div>
        <b>${e.title || label(EVENT_TYPES, e.event_type)}</b>
        <small class="muted">${[refLabel('doctors', e.doctor_id), refLabel('institutions', e.institution_id), e.escorts && 'ליווה: ' + e.escorts, docs && `📎 ${docs} מסמכים`, ai.some(a => a.event_id === e.id) && '🧠 פרשנות AI'].filter(Boolean).join(' · ')}</small>
        ${(e.summary || e.doctor_said) && html`<p class="tl-snip">${(e.summary || e.doctor_said).slice(0, 220)}${(e.summary || e.doctor_said).length > 220 ? '…' : ''}</p>`}
      </div></li>`;
  })}</ol>` : html`<${Empty}>${s.rows('events').length ? 'לא נמצאו אירועים שמתאימים לסינון' : 'עדיין אין אירועים בציר הזמן. אפשר להוסיף אירועים גם בדיעבד — החל מיום גילוי המחלה.'}</${Empty}>`}`;
}

function EventView({ id }) {
  const s = useStore();
  const e = s.get('events', id);
  if (!e) return html`<${Empty}>האירוע לא נמצא (אולי הועבר לסל המחזור). <a href="#/timeline">חזרה לציר הזמן</a></${Empty}>`;
  const docs = s.rows('documents').filter(d => d.event_id === id);
  const tasks = s.rows('tasks').filter(t => t.related_event_id === id);
  const cycles = s.rows('treatment_cycles').filter(c => c.event_id === id);
  const makeTask = () => editRecord('tasks', null, { defaults: { related_event_id: id, kind: 'schedule', status: 'pending', due_date: e.followup_due, doctor_id: e.doctor_id, title: (e.tests_required || e.recommendations || '').split('\n')[0].slice(0, 80) } });
  return html`
  <a href="#/timeline" class="back">→ חזרה לציר הזמן</a>
  <${PageHead} title=${`${icon(EVENT_TYPES, e.event_type)} ${e.title || label(EVENT_TYPES, e.event_type)}`} sub=${`${fmtDate(e.event_date)}${e.event_time ? ' · ' + e.event_time.slice(0, 5) : ''} · ${label(EVENT_TYPES, e.event_type)}`}>
    ${s.can('write') && html`<button class="btn primary" onClick=${() => editRecord('events', e)}>✎ עריכה / השלמת פרטים</button>
      <button class="btn" onClick=${() => deleteRecord('events', e, e.title || fmtDate(e.event_date))}>🗑</button>`}
  </${PageHead}>
  <div class="badges"><${SourceBadge} s=${e.source_type} /><${VerifBadge} v=${e.verification} /></div>
  <section class="card"><${Details} table="events" row=${e} skip=${['event_date', 'event_time', 'event_type', 'title', 'source_type', 'verification']} /><${Meta} row=${e} /></section>

  <div class="grid2">
    <section class="card">
      <div class="card-head"><h2>📎 מסמכים מקושרים (${docs.length})</h2>${s.can('write') && html`<button class="btn small" onClick=${() => uploadDialog({ event_id: id, doc_date: e.event_date, doctor_id: e.doctor_id, institution_id: e.institution_id })}>＋ העלאה</button>`}</div>
      ${docs.length ? html`<div class="doc-chips">${docs.map(d => html`<${DocChip} d=${d} />`)}</div>` : html`<p class="muted">אין מסמכים מקושרים. כל נתון רפואי צריך להיות מקושר למקור — כדאי לצרף את סיכום הביקור.</p>`}
    </section>
    <${AiForEvent} eventId=${id} docIds=${docs.map(d => d.id)} />
    <section class="card">
      <div class="card-head"><h2>משימות שנובעות מהאירוע (${tasks.length})</h2>${s.can('write') && html`<button class="btn small" onClick=${makeTask}>＋ משימה מההמלצה</button>`}</div>
      ${tasks.length ? html`<ul class="list compact">${tasks.map(t => html`<li class="row-item" onClick=${() => editRecord('tasks', t)}><span class="ri-icon">${icon(TASK_KINDS, t.kind)}</span>
        <div class="ri-main"><b>${t.title}</b><small>${label(TASK_STATUS, t.status)}${t.responsible ? ' · ' + store.userName(t.responsible) : ''}</small></div></li>`)}</ul>` : html`<p class="muted">אין משימות. אם הרופא המליץ על בדיקה או טיפול — כדאי ליצור משימה כדי שלא תישכח.</p>`}
      ${cycles.length > 0 && html`<h3 class="sub">מחזורי טיפול מקושרים</h3><ul class="list compact">${cycles.map(c => html`<li class="row-item" onClick=${() => location.hash = '#/treatments'}><span class="ri-icon">💉</span><div class="ri-main"><b>${refLabel('treatment_cycles', c.id)}</b></div></li>`)}</ul>`}
    </section>
  </div>`;
}
