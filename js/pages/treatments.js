import { html, useState, useStore, store, fmtDate, toast, errText } from '../lib.js';
import { CYCLE_STATUS, LINE_STATUS, label } from '../schema.js';
import { PageHead, AddBtn, editRecord, deleteRecord, refLabel, VerifBadge, Empty, closeModal, Details } from '../components.js';
import { treatmentStats, cycleDate } from '../derive.js';
import { DocChip, uploadDialog } from './documents.js';

function DrugsEditor({ r }) {
  const [, force] = useState(0);
  const upd = () => force(n => n + 1);
  return html`<fieldset class="drugs"><legend>תרופות שניתנו במחזור הזה</legend>
    <p class="muted small">מחזור אחד יכול לכלול כמה תרופות — הן לא נספרות כטיפולים נפרדים.</p>
    ${r.list.map((d, i) => html`<div class="drug-row">
      <input placeholder="שם התרופה" value=${d.drug_name || ''} onInput=${e => { d.drug_name = e.target.value; d._dirty = true; }} />
      <input placeholder="מינון" value=${d.dose || ''} onInput=${e => { d.dose = e.target.value; d._dirty = true; }} />
      <input placeholder="יחידה" value=${d.unit || ''} onInput=${e => { d.unit = e.target.value; d._dirty = true; }} />
      <input placeholder="אופן מתן" value=${d.route || ''} onInput=${e => { d.route = e.target.value; d._dirty = true; }} />
      <button type="button" class="icon-btn" aria-label="הסרת תרופה" onClick=${() => { if (d.id && !d._new) r.removed.push(d); r.list.splice(i, 1); upd(); }}>✕</button>
    </div>`)}
    <button type="button" class="btn small" onClick=${() => { r.list.push({ _new: true, _dirty: true }); upd(); }}>＋ תרופה</button>
  </fieldset>`;
}

export function openCycle(cycle, defaults = {}) {
  let list;
  if (cycle) list = store.rows('cycle_drugs').filter(d => d.cycle_id === cycle.id).map(d => ({ ...d }));
  else {
    const prev = store.rows('treatment_cycles').filter(c => c.line_id === defaults.line_id).sort((a, b) => b.cycle_number - a.cycle_number)[0];
    list = prev ? store.rows('cycle_drugs').filter(d => d.cycle_id === prev.id).map(d => ({ drug_name: d.drug_name, dose: d.dose, unit: d.unit, route: d.route, _new: true, _dirty: true })) : [];
  }
  const r = { list, removed: [] };
  editRecord('treatment_cycles', cycle, {
    defaults, extra: html`<${DrugsEditor} r=${r} />`,
    onSaved: async saved => {
      try {
        for (const d of r.list) {
          if (!d.drug_name || !d.drug_name.trim()) continue;
          const vals = { drug_name: d.drug_name.trim(), dose: d.dose || null, unit: d.unit || null, route: d.route || null, cycle_id: saved.id };
          if (d._new || !d.id) await store.save('cycle_drugs', vals);
          else if (d._dirty) await store.save('cycle_drugs', vals, store.get('cycle_drugs', d.id));
        }
        for (const d of r.removed) await store.softDelete('cycle_drugs', store.get('cycle_drugs', d.id));
      } catch (e) { toast('שמירת התרופות נכשלה: ' + errText(e), 'err'); }
      closeModal();
    },
  });
}

export function Treatments() {
  const s = useStore();
  const st = treatmentStats();
  const [view, setView] = useState('lines');
  const [open, setOpen] = useState(null);
  const lines = [...st.lines].sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''));

  const addCycle = line => {
    const max = Math.max(0, ...st.byLine(line.id).map(c => c.cycle_number));
    openCycle(null, { line_id: line.id, cycle_number: max + 1, status: 'given' });
  };
  const markVerified = async c => { try { await store.save('treatment_cycles', { verification: 'verified' }, c); toast('סומן כמאומת'); } catch (e) { toast(errText(e), 'err'); } };

  return html`
  <${PageHead} title="טיפולים" sub="ספירת המחזורים מחושבת אוטומטית מהמחזורים שמסומנים 'ניתן'">
    <${AddBtn} onClick=${() => editRecord('treatment_lines', null)}>קו טיפול / פרוטוקול</${AddBtn}>
  </${PageHead}>
  <div class="stats">
    <div class="stat"><small>סה״כ מחזורים שניתנו</small><b>${st.given.length}</b><span>${st.verified.length} מאומתים${st.unverified.length ? ` · ${st.unverified.length} ממתינים לאימות` : ''}</span></div>
    <div class="stat"><small>הטיפול האחרון</small><b>${st.last ? fmtDate(cycleDate(st.last)) : '—'}</b><span>${st.last ? refLabel('treatment_lines', st.last.line_id) : ''}</span></div>
    <div class="stat"><small>הטיפול הבא</small><b>${st.next ? fmtDate(cycleDate(st.next)) : st.nextFromLast ? fmtDate(st.nextFromLast) : '—'}</b><span>${st.next ? 'מחזור ' + st.next.cycle_number : ''}</span></div>
    <div class="stat"><small>נדחו / בוטלו</small><b>${st.postponed.length} / ${st.cancelled.length}</b><span>לא נכללים בספירה</span></div>
  </div>
  <div class="tabs" role="tablist">
    <button class=${view === 'lines' ? 'on' : ''} onClick=${() => setView('lines')}>לפי קו טיפול</button>
    <button class=${view === 'all' ? 'on' : ''} onClick=${() => setView('all')}>כל המחזורים + בדיקה מול מסמכים</button>
  </div>

  ${view === 'lines' && (lines.length ? lines.map(l => {
    const cycles = st.byLine(l.id);
    return html`<section class="card">
      <div class="card-head"><h2>${l.name} <span class=${'badge l-' + l.status}>${label(LINE_STATUS, l.status)}</span></h2>
        <div class="actions">${s.can('write') && html`<button class="btn small primary" onClick=${() => addCycle(l)}>＋ מחזור</button>
          <button class="btn small" onClick=${() => editRecord('treatment_lines', l)}>✎</button>
          <button class="btn small" onClick=${() => deleteRecord('treatment_lines', l, l.name)}>🗑</button>`}</div></div>
      <p class="muted">${[l.treatment_type, l.start_date && 'מ־' + fmtDate(l.start_date), l.end_date && 'עד ' + fmtDate(l.end_date), refLabel('doctors', l.doctor_id), refLabel('institutions', l.institution_id)].filter(Boolean).join(' · ')}</p>
      ${l.protocol && html`<p class="pre small">${l.protocol}</p>`}
      <p><b>${cycles.filter(c => c.status === 'given').length}</b> מחזורים ניתנו בקו זה</p>
      ${cycles.length ? html`<div class="tbl-wrap"><table class="tbl cycles"><thead><tr><th>#</th><th>תאריך</th><th>סטטוס</th><th>תרופות שניתנו</th><th>מסמכים</th><th>אימות</th></tr></thead><tbody>
        ${cycles.map(c => { const drugs = st.drugsOf(c.id); const docs = st.docsOf(c.id); return html`
        <tr class=${'st-' + c.status} onClick=${() => setOpen(open === c.id ? null : c.id)}>
          <td><b>${c.cycle_number}</b></td><td>${fmtDate(cycleDate(c))}${c.status === 'planned' ? ' (מתוכנן)' : ''}</td>
          <td>${label(CYCLE_STATUS, c.status)}${c.postpone_reason ? html`<small class="muted"> · ${c.postpone_reason}</small>` : ''}</td>
          <td>${drugs.map(d => d.drug_name + (d.dose ? ` ${d.dose}${d.unit ? ' ' + d.unit : ''}` : '')).join(' + ') || html`<span class="muted">—</span>`}</td>
          <td>${docs.length ? '📎 ' + docs.length : html`<span class="muted">—</span>`}</td><td><${VerifBadge} v=${c.verification} /></td></tr>
        ${open === c.id && html`<tr class="expand"><td colspan="6">
          <${Details} table="treatment_cycles" row=${c} skip=${['line_id', 'cycle_number']} />
          <div class="doc-chips">${docs.map(d => html`<${DocChip} d=${d} />`)}</div>
          ${s.can('write') && html`<div class="form-actions"><button class="btn small primary" onClick=${() => openCycle(c)}>✎ עריכה</button>
            <button class="btn small" onClick=${() => uploadDialog({ cycle_id: c.id, doc_date: cycleDate(c), category: 'סיכום טיפול' })}>📎 צירוף מסמך מקור</button>
            ${c.verification !== 'verified' && html`<button class="btn small" onClick=${() => markVerified(c)}>✓ אימתתי מול המסמך</button>`}
            <button class="btn small" onClick=${() => deleteRecord('treatment_cycles', c, 'מחזור ' + c.cycle_number)}>🗑</button></div>`}
        </td></tr>`}`; })}
      </tbody></table></div>` : html`<${Empty}>עדיין לא הוזנו מחזורים בקו זה</${Empty}>`}
    </section>`;
  }) : html`<${Empty}>עדיין לא הוזנו טיפולים. מתחילים ב"קו טיפול / פרוטוקול" (למשל: "כימותרפיה – פרוטוקול X"), ובתוכו מוסיפים כל מחזור עם התאריך והתרופות שניתנו.</${Empty}>`)}

  ${view === 'all' && html`<section class="card">
    <p class="muted">רשימת כל המחזורים שנספרו, לפי סדר כרונולוגי. ליד כל מחזור מופיעים המסמכים שמוכיחים אותו — כך אפשר לבדוק את הספירה מול המקור.</p>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>מס׳ רץ</th><th>תאריך</th><th>קו טיפול</th><th>מחזור</th><th>סטטוס</th><th>תרופות</th><th>מסמכי מקור</th><th>אימות</th></tr></thead><tbody>
      ${[...st.cycles].sort((a, b) => (cycleDate(a) || '').localeCompare(cycleDate(b) || '')).map((() => { let n = 0; return c => { if (c.status === 'given') n++; return html`
      <tr class=${'st-' + c.status}><td>${c.status === 'given' ? n : '—'}</td><td>${fmtDate(cycleDate(c))}</td><td>${refLabel('treatment_lines', c.line_id)}</td><td>${c.cycle_number}</td>
        <td>${label(CYCLE_STATUS, c.status)}</td><td>${st.drugsOf(c.id).map(d => d.drug_name).join(' + ')}</td>
        <td>${st.docsOf(c.id).map(d => html`<${DocChip} d=${d} small />`)}${!st.docsOf(c.id).length && html`<span class="warn-text small">אין מסמך</span>`}</td>
        <td><${VerifBadge} v=${c.verification} /></td></tr>`; }; })())}
    </tbody></table></div>
  </section>`}`;
}
