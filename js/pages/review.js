// מסך "ממתין לאישור": כל המידע שלא אומת עדיין (חולץ ממסמכים / לא ודאי / סותר / חסר),
// עם המסמך שממנו הוא נלקח, ואישור בלחיצה אחת.
import { html, useState, useStore, store, fmtDate, toast, errText, ConflictError, matches } from '../lib.js';
import { VERIFICATION, EVENT_TYPES, label, icon } from '../schema.js';
import { PageHead, Search, editRecord, refLabel, VerifBadge, Empty, confirmDialog, showConflict } from '../components.js';
import { DocChip } from './documents.js';
import { cycleDate } from '../derive.js';

const KINDS = {
  events: { name: 'ציר זמן', icon: r => icon(EVENT_TYPES, r.event_type), date: r => r.event_date, title: r => r.title || label(EVENT_TYPES, r.event_type), text: r => r.summary || r.what_done || r.doctor_said || '' },
  treatment_cycles: { name: 'מחזור טיפול', icon: () => '💉', date: r => cycleDate(r), title: r => refLabel('treatment_cycles', r.id), text: r => [store.rows('cycle_drugs').filter(d => d.cycle_id === r.id).map(d => `${d.drug_name} ${d.dose || ''}${d.unit ? ' ' + d.unit : ''}`).join(' + '), r.side_effects].filter(Boolean).join(' · ') },
  medications: { name: 'תרופה', icon: () => '💊', date: r => r.start_date, title: r => r.name, text: r => [r.dose, r.frequency, r.dose_changes].filter(Boolean).join(' · ') },
};

export function pendingItems() {
  return Object.keys(KINDS).flatMap(t => store.rows(t).filter(r => r.verification && r.verification !== 'verified').map(r => ({ t, r })));
}

// מסמכים שקשורים לפריט: מקושרים ישירות, או מאותו תאריך (לפני שהקישור נעשה)
function relatedDocs(t, r) {
  const docs = store.rows('documents');
  const direct = docs.filter(d => (t === 'events' && d.event_id === r.id) || (t === 'treatment_cycles' && (d.cycle_id === r.id || (r.event_id && d.event_id === r.event_id))));
  if (direct.length) return direct;
  const day = KINDS[t].date(r);
  return day ? docs.filter(d => d.doc_date === day) : [];
}

async function approve(t, r, quiet) {
  try { await store.save(t, { verification: 'verified' }, r); if (!quiet) toast('אושר ✓'); return true; }
  catch (e) { e instanceof ConflictError ? showConflict(e) : toast(errText(e), 'err'); return false; }
}

export function Review() {
  const s = useStore();
  const [kind, setKind] = useState('');
  const [ver, setVer] = useState('');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const all = pendingItems();
  const items = all.filter(({ t, r }) => (!kind || t === kind) && (!ver || r.verification === ver) && matches({ ...r, _t: KINDS[t].title(r), _x: KINDS[t].text(r) }, q))
    .sort((a, b) => (KINDS[a.t].date(a.r) || '').localeCompare(KINDS[b.t].date(b.r) || ''));
  const key = it => it.t + ':' + it.r.id;
  const toggle = k => setSel(x => { const n = new Set(x); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const canWrite = s.can('write');

  async function approveSelected() {
    const list = items.filter(it => sel.has(key(it)));
    const risky = list.filter(it => it.r.verification !== 'pending').length;
    const ok = await confirmDialog('אישור פריטים', `לסמן ${list.length} פריטים כ"מאומת"?\nכדאי לאשר רק אחרי שבדקת אותם מול המסמכים.${risky ? `\n⚠️ ${risky} מהם מסומנים "סותר" / "לא ודאי" / "חסר" – מומלץ לתקן אותם קודם.` : ''}`, 'אישור');
    if (!ok) return;
    setBusy(true); let n = 0;
    for (const it of list) if (await approve(it.t, store.get(it.t, it.r.id), true)) n++;
    setBusy(false); setSel(new Set());
    toast(`${n} פריטים אושרו ✓`);
  }

  const counts = Object.fromEntries(VERIFICATION.map(([k]) => [k, all.filter(it => it.r.verification === k).length]));
  return html`
  <${PageHead} title="ממתין לאישור" sub=${`${all.length} פריטים שעדיין לא אומתו מול המסמכים`} />
  <div class="note info small">בכל פריט מופיע המסמך שממנו הוא נלקח (לחיצה פותחת אותו). אם הכול נכון – <b>✓ מאושר</b>. אם משהו לא מדויק – <b>✎ תיקון</b>, ואחרי התיקון לשנות את "סטטוס אימות" ל"מאומת".</div>
  <div class="filters">
    <${Search} value=${q} onInput=${setQ} />
    <select value=${kind} onChange=${e => setKind(e.target.value)} aria-label="סוג"><option value="">כל הסוגים</option>${Object.entries(KINDS).map(([k, v]) => html`<option value=${k}>${v.name}</option>`)}</select>
    <select value=${ver} onChange=${e => setVer(e.target.value)} aria-label="סטטוס"><option value="">כל הסטטוסים</option>${VERIFICATION.filter(([k]) => k !== 'verified').map(([k, l]) => html`<option value=${k}>${l} (${counts[k] || 0})</option>`)}</select>
    ${canWrite && items.length > 0 && html`<button class="btn small" onClick=${() => setSel(new Set(items.filter(it => it.r.verification === 'pending').map(key)))}>בחירת כל ה"ממתין" המוצגים</button>`}
  </div>
  ${sel.size > 0 && html`<div class="selbar"><b>${sel.size} נבחרו</b><button class="btn small primary" disabled=${busy} onClick=${approveSelected}>${busy ? 'מאשר…' : '✓ אישור הנבחרים'}</button><button class="btn small" onClick=${() => setSel(new Set())}>ניקוי</button></div>`}
  ${items.length ? html`<ul class="review-list">${items.map(it => {
    const { t, r } = it; const K = KINDS[t]; const docs = relatedDocs(t, r); const src = (r.notes || '').match(/מקור:[^\n]*/);
    return html`<li class=${'review-item v-' + r.verification + (sel.has(key(it)) ? ' sel' : '')}>
      ${canWrite && html`<input type="checkbox" checked=${sel.has(key(it))} onChange=${() => toggle(key(it))} aria-label="בחירה" />`}
      <div class="ri-main">
        <div class="tl-top"><span class="ri-icon">${K.icon(r)}</span><span class="tl-date">${fmtDate(K.date(r)) || 'ללא תאריך'}</span><span class="tl-type">${K.name}</span><${VerifBadge} v=${r.verification} /></div>
        <b>${K.title(r)}</b>
        ${K.text(r) && html`<p class="small pre">${K.text(r).slice(0, 400)}${K.text(r).length > 400 ? '…' : ''}</p>`}
        ${r.notes && r.verification !== 'pending' && html`<p class="small pre warn-text">${r.notes.replace(/מקור:[^\n]*/, '').trim()}</p>`}
        <small class="muted">${src ? src[0] : ''}</small>
        <div class="doc-chips">${docs.length ? docs.map(d => html`<${DocChip} d=${d} small />`) : html`<small class="muted">📎 המסמך עוד לא הועלה לאפליקציה</small>`}</div>
      </div>
      ${canWrite && html`<div class="review-actions">
        <button class="btn small primary" onClick=${() => approve(t, r)}>✓ מאושר</button>
        <button class="btn small" onClick=${() => t === 'treatment_cycles' ? import('./treatments.js').then(m => m.openCycle(r)) : editRecord(t, r)}>✎ תיקון</button>
      </div>`}
    </li>`;
  })}</ul>` : html`<${Empty}>${all.length ? 'אין פריטים שמתאימים לסינון' : '🎉 אין פריטים שממתינים לאישור – כל המידע אומת.'}</${Empty}>`}`;
}
