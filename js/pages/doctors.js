import { html, useState, useStore, store, fmtDate, fmtDateTime, taskWhen, matches } from '../lib.js';
import { EVENT_TYPES, TASK_KINDS, TASK_STATUS, label, icon } from '../schema.js';
import { PageHead, AddBtn, editRecord, deleteRecord, refLabel, Empty, Search, Details, Meta } from '../components.js';
import { DocChip } from './documents.js';

const Tel = ({ n }) => n ? html`<a href=${'tel:' + n.replace(/[^\d+]/g, '')} dir="ltr" onClick=${e => e.stopPropagation()}>📞 ${n}</a>` : null;
const Mail = ({ m }) => m ? html`<a href=${'mailto:' + m} dir="ltr" onClick=${e => e.stopPropagation()}>✉ ${m}</a>` : null;

export function Doctors({ route }) {
  const s = useStore();
  const [tab, setTab] = useState('doctors');
  const [q, setQ] = useState('');
  if (route[1]) return html`<${DoctorView} id=${route[1]} />`;
  const doctors = s.rows('doctors').filter(d => matches({ ...d, _i: refLabel('institutions', d.institution_id) }, q)).sort((a, b) => (b.is_key - a.is_key) || a.full_name.localeCompare(b.full_name, 'he'));
  const inst = s.rows('institutions').filter(i => matches(i, q)).sort((a, b) => a.name.localeCompare(b.name, 'he'));
  const contacts = s.rows('contacts').filter(c => matches(c, q)).sort((a, b) => a.name.localeCompare(b.name, 'he'));
  const lastVisit = id => s.rows('events').filter(e => e.doctor_id === id).sort((a, b) => b.event_date.localeCompare(a.event_date))[0];
  const add = { doctors: () => editRecord('doctors', null), institutions: () => editRecord('institutions', null), contacts: () => editRecord('contacts', null) }[tab];
  return html`
  <${PageHead} title="רופאים ואנשי קשר"><${AddBtn} onClick=${add}>${tab === 'doctors' ? 'רופא' : tab === 'institutions' ? 'מוסד רפואי' : 'איש קשר'}</${AddBtn}></${PageHead}>
  <div class="tabs">
    <button class=${tab === 'doctors' ? 'on' : ''} onClick=${() => setTab('doctors')}>👨‍⚕️ רופאים (${s.rows('doctors').length})</button>
    <button class=${tab === 'institutions' ? 'on' : ''} onClick=${() => setTab('institutions')}>🏥 מוסדות (${s.rows('institutions').length})</button>
    <button class=${tab === 'contacts' ? 'on' : ''} onClick=${() => setTab('contacts')}>📇 אנשי קשר (${s.rows('contacts').length})</button>
  </div>
  <div class="filters"><${Search} value=${q} onInput=${setQ} placeholder="חיפוש לפי שם, התמחות, מוסד…" /></div>
  ${tab === 'doctors' && (doctors.length ? html`<div class="cards">${doctors.map(d => { const lv = lastVisit(d.id); return html`
    <article class="card item" onClick=${() => location.hash = '#/doctors/' + d.id}>
      <div class="card-head"><h3>${d.full_name}</h3><div>${d.is_key && html`<span class="badge v-verified">מרכזי</span>`}${d.is_private && html`<span class="badge">פרטי</span>`}</div></div>
      <p>${[d.specialty, refLabel('institutions', d.institution_id)].filter(Boolean).join(' · ')}</p>
      <div class="contact-line"><${Tel} n=${d.phone} /><${Mail} m=${d.email} /></div>
      <small class="muted">${lv ? 'ביקור אחרון: ' + fmtDate(lv.event_date) : 'אין ביקורים מתועדים'} · ${s.rows('events').filter(e => e.doctor_id === d.id).length} אירועים</small>
    </article>`; })}</div>` : html`<${Empty}>אין רופאים ברשימה</${Empty}>`)}
  ${tab === 'institutions' && (inst.length ? html`<div class="cards">${inst.map(i => html`
    <article class="card item" onClick=${() => editRecord('institutions', i)}><h3>${i.name}</h3><p class="muted">${[i.kind, i.address].filter(Boolean).join(' · ')}</p>
      <div class="contact-line"><${Tel} n=${i.phone} /><${Mail} m=${i.email} /></div>${i.notes && html`<p class="small pre">${i.notes}</p>`}</article>`)}</div>` : html`<${Empty}>אין מוסדות ברשימה</${Empty}>`)}
  ${tab === 'contacts' && (contacts.length ? html`<div class="cards">${contacts.map(c => html`
    <article class="card item" onClick=${() => editRecord('contacts', c)}><div class="card-head"><h3>${c.name}</h3>${c.category && html`<span class="badge">${c.category}</span>`}</div>
      <p class="muted">${[c.organization, c.address].filter(Boolean).join(' · ')}</p>
      <div class="contact-line"><${Tel} n=${c.phone} /><${Tel} n=${c.phone2} /><${Mail} m=${c.email} /></div>${c.notes && html`<p class="small pre">${c.notes}</p>`}</article>`)}</div>` : html`<${Empty}>אין אנשי קשר. כאן שומרים אחיות מתאמות, מזכירויות, מכוני בדיקות ועוד.</${Empty}>`)}`;
}

function DoctorView({ id }) {
  const s = useStore();
  const d = s.get('doctors', id);
  if (!d) return html`<${Empty}>הרופא לא נמצא. <a href="#/doctors">חזרה</a></${Empty}>`;
  const events = s.rows('events').filter(e => e.doctor_id === id).sort((a, b) => b.event_date.localeCompare(a.event_date));
  const docs = s.rows('documents').filter(x => x.doctor_id === id || events.some(e => e.id === x.event_id));
  const tasks = s.rows('tasks').filter(t => t.doctor_id === id).sort((a, b) => (b.start_at || b.due_date || '').localeCompare(a.start_at || a.due_date || ''));
  const meds = s.rows('medications').filter(m => m.prescribed_by === id);
  return html`
  <a href="#/doctors" class="back">→ חזרה לרופאים</a>
  <${PageHead} title=${d.full_name} sub=${[d.specialty, refLabel('institutions', d.institution_id), d.is_private && 'רופא פרטי'].filter(Boolean).join(' · ')}>
    ${s.can('write') && html`<button class="btn" onClick=${() => editRecord('events', null, { defaults: { doctor_id: id, institution_id: d.institution_id, event_date: new Date().toISOString().slice(0, 10), event_type: d.is_private ? 'private' : 'specialist' } })}>＋ תיעוד ביקור</button>
      <button class="btn" onClick=${() => editRecord('doctors', d)}>✎ עריכה</button><button class="btn" onClick=${() => deleteRecord('doctors', d, d.full_name)}>🗑</button>`}
  </${PageHead}>
  <section class="card"><${Details} table="doctors" row=${d} skip=${['full_name', 'specialty', 'institution_id', 'is_private']} /><${Meta} row=${d} /></section>
  <section class="card"><div class="card-head"><h2>היסטוריית הקשר (${events.length} אירועים)</h2></div>
    ${events.length ? html`<ul class="list">${events.map(e => html`<li class="row-item" onClick=${() => location.hash = '#/timeline/' + e.id}>
      <span class="ri-icon">${icon(EVENT_TYPES, e.event_type)}</span><div class="ri-main"><b>${fmtDate(e.event_date)} · ${e.title || label(EVENT_TYPES, e.event_type)}</b>
      ${e.summary && html`<small class="pre">${e.summary}</small>`}
      ${e.recommendations && html`<small><b>המלצות:</b> ${e.recommendations}</small>`}
      ${e.tests_required && html`<small><b>הפנה לבדיקות:</b> ${e.tests_required}</small>`}
      ${e.conclusions && html`<small><b>מסקנות:</b> ${e.conclusions}</small>`}</div></li>`)}</ul>` : html`<${Empty}>אין ביקורים מתועדים אצל רופא זה</${Empty}>`}
  </section>
  <div class="grid2">
    <section class="card"><div class="card-head"><h2>📎 מסמכים (${docs.length})</h2></div>${docs.length ? html`<div class="doc-chips">${docs.map(x => html`<${DocChip} d=${x} />`)}</div>` : html`<p class="muted">אין מסמכים</p>`}</section>
    <section class="card"><div class="card-head"><h2>תורים ומשימות (${tasks.length})</h2></div>
      ${tasks.length ? html`<ul class="list compact">${tasks.map(t => html`<li class="row-item" onClick=${() => editRecord('tasks', t)}><span class="ri-icon">${icon(TASK_KINDS, t.kind)}</span>
        <div class="ri-main"><b>${t.title}</b><small>${taskWhen(t)} ·${label(TASK_STATUS, t.status)}</small></div></li>`)}</ul>` : html`<p class="muted">אין</p>`}
      ${meds.length > 0 && html`<h3 class="sub">תרופות שהורה עליהן</h3><ul class="chips">${meds.map(m => html`<li>${m.name}</li>`)}</ul>`}
    </section>
  </div>`;
}
