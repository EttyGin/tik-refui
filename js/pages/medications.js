import { html, useState, useStore, fmtDate, matches } from '../lib.js';
import { PageHead, AddBtn, editRecord, deleteRecord, refLabel, VerifBadge, Empty, Search, Details } from '../components.js';

export function Medications() {
  const s = useStore();
  const [tab, setTab] = useState('meds');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const meds = s.rows('medications').filter(m => matches(m, q)).sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1) || (b.start_date || '').localeCompare(a.start_date || ''));
  const effects = s.rows('side_effects').filter(e => matches(e, q)).sort((a, b) => b.report_date.localeCompare(a.report_date));
  return html`
  <${PageHead} title="תרופות ותופעות לוואי" sub="תיעוד בלבד — המערכת לעולם לא ממליצה על שינוי מינון או הפסקת תרופה">
    ${tab === 'meds' ? html`<${AddBtn} onClick=${() => editRecord('medications', null)}>תרופה</${AddBtn}>` : html`<${AddBtn} onClick=${() => editRecord('side_effects', null, { defaults: { report_date: new Date().toISOString().slice(0, 10) } })}>תופעת לוואי</${AddBtn}>`}
  </${PageHead}>
  <div class="tabs"><button class=${tab === 'meds' ? 'on' : ''} onClick=${() => setTab('meds')}>💊 תרופות (${s.rows('medications').length})</button>
    <button class=${tab === 'fx' ? 'on' : ''} onClick=${() => setTab('fx')}>⚠️ תופעות לוואי (${s.rows('side_effects').length})</button></div>
  <div class="filters"><${Search} value=${q} onInput=${setQ} placeholder="חיפוש תרופה, תופעה…" /></div>
  ${tab === 'meds' && (meds.length ? html`<div class="cards">${meds.map(m => html`
    <article class=${'card item ' + (m.status !== 'active' ? 'dim' : '')} onClick=${() => setOpen(open === m.id ? null : m.id)}>
      <div class="card-head"><h3>${m.name}</h3><span class=${'badge ' + (m.status === 'active' ? 'v-verified' : '')}>${m.status === 'active' ? 'נוטל כעת' : m.status === 'stopped' ? 'הופסקה' : 'מתוכננת'}</span></div>
      <p>${[m.dose, m.frequency, m.route].filter(Boolean).join(' · ')}</p>
      <small class="muted">${[m.purpose, m.start_date && 'מ־' + fmtDate(m.start_date), m.end_date && 'עד ' + fmtDate(m.end_date), refLabel('doctors', m.prescribed_by)].filter(Boolean).join(' · ')}</small>
      ${m.verification !== 'verified' && html`<div><${VerifBadge} v=${m.verification} /></div>`}
      ${open === m.id && html`<div onClick=${e => e.stopPropagation()}><${Details} table="medications" row=${m} />
        <div class="form-actions"><button class="btn small" onClick=${() => editRecord('medications', m)}>✎ עריכה</button>
        <button class="btn small" onClick=${() => editRecord('side_effects', null, { defaults: { medication_id: m.id, report_date: new Date().toISOString().slice(0, 10) } })}>＋ תופעת לוואי</button>
        <button class="btn small" onClick=${() => deleteRecord('medications', m, m.name)}>🗑</button></div></div>`}
    </article>`)}</div>` : html`<${Empty}>אין תרופות מתועדות</${Empty}>`)}
  ${tab === 'fx' && (effects.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>תאריך</th><th>תיאור</th><th>חומרה</th><th>משך</th><th>קשור ל</th><th>דווח לרופא</th><th>תגובת הרופא</th></tr></thead><tbody>
    ${effects.map(e => html`<tr onClick=${() => editRecord('side_effects', e)}><td>${fmtDate(e.report_date)}</td><td class="pre">${e.description}</td><td>${e.severity || ''}</td><td>${e.duration || ''}</td>
      <td>${[refLabel('treatment_cycles', e.cycle_id), refLabel('medications', e.medication_id)].filter(Boolean).join(' · ')}</td><td>${e.reported_to_doctor ? '✓' : ''}</td><td class="pre">${e.doctor_response || ''}</td></tr>`)}
  </tbody></table></div><p class="muted small">המידע מוצג כדיווח משפחתי. לחיצה על שורה פותחת עריכה.</p>` : html`<${Empty}>לא דווחו תופעות לוואי</${Empty}>`)}`;
}
