import { html, useState, useEffect, useRef, store, toast, errText, ConflictError, fmtDate, toLocalInput, fromLocalInput, fmtDateTime } from './lib.js';
import { TABLES, VERIFICATION, SOURCE_TYPES, label, TABLE_LABELS } from './schema.js';

// ---------- חלון קופץ ----------
let modalSetter = null;
export function ModalHost() {
  const [m, setM] = useState(null);
  modalSetter = setM;
  useEffect(() => {
    if (!m) return;
    const f = e => { if (e.key === 'Escape') closeModal(); };
    addEventListener('keydown', f); document.body.classList.add('noscroll');
    return () => { removeEventListener('keydown', f); document.body.classList.remove('noscroll'); };
  }, [m]);
  if (!m) return null;
  return html`<div class="modal-back" onClick=${e => { if (e.target === e.currentTarget && !m.sticky) closeModal(); }}>
    <div key=${m.id} class=${'modal ' + (m.wide ? 'wide' : '')} role="dialog" aria-modal="true" aria-label=${m.title}>
      <div class="modal-head"><h2>${m.title}</h2><button class="icon-btn" onClick=${closeModal} aria-label="סגירה">✕</button></div>
      <div class="modal-body">${m.body}</div>
    </div></div>`;
}
let modalSeq = 0;
export const openModal = (title, body, opts = {}) => modalSetter && modalSetter({ title, body, ...opts, id: ++modalSeq });
export const closeModal = () => modalSetter && modalSetter(null);

export function confirmDialog(title, text, okLabel = 'אישור', danger = false) {
  return new Promise(res => {
    openModal(title, html`<p class="pre">${text}</p>
      <div class="form-actions"><button class=${'btn ' + (danger ? 'danger' : 'primary')} onClick=${() => { closeModal(); res(true); }}>${okLabel}</button>
      <button class="btn" onClick=${() => { closeModal(); res(false); }}>ביטול</button></div>`);
  });
}

// ---------- תגיות ----------
export const VerifBadge = ({ v }) => v && v !== 'verified'
  ? html`<span class=${'badge v-' + v} title="סטטוס אימות">${label(VERIFICATION, v)}</span>`
  : v === 'verified' ? html`<span class="badge v-verified" title="מידע מאומת">✓ מאומת</span>` : null;
export const SourceBadge = ({ s }) => s ? html`<span class=${'badge s-' + s}>${label(SOURCE_TYPES, s)}</span>` : null;
export const Badge = ({ cls = '', children }) => html`<span class=${'badge ' + cls}>${children}</span>`;

// ---------- שם להצגה של רשומה מקושרת ----------
export function refLabel(table, id) {
  const r = store.get(table, id);
  if (!r) return '';
  switch (table) {
    case 'doctors': return r.full_name + (r.specialty ? ` (${r.specialty})` : '');
    case 'institutions': return r.name;
    case 'events': return `${fmtDate(r.event_date)} – ${r.title || r.event_type}`;
    case 'treatment_lines': return r.name;
    case 'treatment_cycles': { const l = store.get('treatment_lines', r.line_id); return `${l ? l.name + ' – ' : ''}מחזור ${r.cycle_number}${r.actual_date || r.planned_date ? ' (' + fmtDate(r.actual_date || r.planned_date) + ')' : ''}`; }
    case 'medications': return r.name;
    case 'documents': return `${r.doc_date ? fmtDate(r.doc_date) + ' – ' : ''}${(r.title || r.file_name || '').replace(/^20\d\d \d\d \d\d\s+/, '')}`;
    default: return r.name || r.title || r.id;
  }
}
function refOptions(table) {
  let rows = store.rows(table);
  if (table === 'events') rows = rows.sort((a, b) => (b.event_date || '').localeCompare(a.event_date || ''));
  else if (table === 'documents') rows = rows.sort((a, b) => (b.doc_date || '').localeCompare(a.doc_date || ''));
  else if (table === 'treatment_cycles') rows = rows.sort((a, b) => (b.actual_date || b.planned_date || '').localeCompare(a.actual_date || a.planned_date || ''));
  else rows = rows.sort((a, b) => refLabel(table, a.id).localeCompare(refLabel(table, b.id), 'he'));
  return rows.map(r => [r.id, refLabel(table, r.id)]);
}

// שם להצגה של אדם: ישן נשמר כמייל של משתמש, חדש נשמר כשם חופשי
export const personName = v => !v ? '' : v.includes('@') ? store.userName(v) : v;
// שמות לבחירה מהירה: משתמשי המערכת + מי שכבר ליווה לפי האירועים והמשימות
export function familyNames() {
  const names = new Set(store.users.filter(u => u.active && u.display_name && u.display_name !== 'מנהל ראשי').map(u => u.display_name));
  for (const e of store.rows('events')) for (const p of (e.escorts || '').split(/[+,;/]| ו(?=[א-ת])/)) {
    const n = p.replace(/\(.*?\)/g, '').trim();
    if (n && n.length <= 12 && !/טלפוני|הבן|משפחה|נכד/.test(n)) names.add(n);
  }
  for (const t of store.rows('tasks')) if (t.escort) names.add(personName(t.escort));
  return [...names].sort((a, b) => a.localeCompare(b, 'he'));
}

// ---------- שדה בטופס ----------
export function Field({ f, value, onInput }) {
  const id = 'f_' + f.k;
  const common = { id, name: f.k, required: f.required };
  let input;
  switch (f.type) {
    case 'textarea': input = html`<textarea ...${common} rows="3" value=${value ?? ''} onInput=${e => onInput(e.target.value)} />`; break;
    case 'date': input = html`<input type="date" ...${common} value=${value ?? ''} onInput=${e => onInput(e.target.value || null)} />`; break;
    case 'time': input = html`<input type="time" ...${common} value=${(value ?? '').slice(0, 5)} onInput=${e => onInput(e.target.value || null)} />`; break;
    case 'datetime': input = html`<input type="datetime-local" ...${common} value=${toLocalInput(value)} onInput=${e => onInput(fromLocalInput(e.target.value))} />`; break;
    case 'number': input = html`<input type="number" inputmode="numeric" ...${common} value=${value ?? ''} onInput=${e => onInput(e.target.value === '' ? null : Number(e.target.value))} />`; break;
    case 'bool': return html`<label class="check"><input type="checkbox" checked=${!!value} onChange=${e => onInput(e.target.checked)} /> ${f.label}</label>`;
    case 'select': input = html`<select ...${common} value=${value ?? ''} onChange=${e => onInput(e.target.value || null)}>
        <option value="">— בחירה —</option>
        ${f.options.map(o => Array.isArray(o) ? html`<option value=${o[0]}>${o[2] ? o[2] + ' ' : ''}${o[1]}</option>` : html`<option value=${o}>${o}</option>`)}
      </select>`; break;
    case 'ref': input = html`<select ...${common} value=${value ?? ''} onChange=${e => onInput(e.target.value || null)}>
        <option value="">— ללא —</option>
        ${refOptions(f.ref).map(([v, l]) => html`<option value=${v}>${l}</option>`)}
      </select>`; break;
    case 'member': input = html`<select ...${common} value=${value ?? ''} onChange=${e => onInput(e.target.value || null)}>
        <option value="">— לא נקבע —</option>
        ${store.users.filter(u => u.active).map(u => html`<option value=${u.email}>${u.display_name || u.email}</option>`)}
      </select>`; break;
    case 'person': input = html`<input type="text" ...${common} list=${id + '_list'} placeholder="שם, או בחירה מהרשימה" value=${personName(value)} onInput=${e => onInput(e.target.value.trim() || null)} />
        <datalist id=${id + '_list'}>${familyNames().map(n => html`<option value=${n} />`)}</datalist>`; break;
    case 'days': input = html`<input type="text" inputmode="numeric" ...${common} value=${Array.isArray(value) ? value.join(', ') : ''}
        onInput=${e => onInput(e.target.value.split(/[,\s]+/).map(Number).filter(n => Number.isInteger(n) && n >= 0))} />`; break;
    default: input = html`<input type=${f.type === 'email' ? 'email' : f.type === 'tel' ? 'tel' : 'text'} ...${common} value=${value ?? ''} onInput=${e => onInput(e.target.value)} />`;
  }
  return html`<label class="field" for=${id}><span>${f.label}${f.required ? html`<b class="req"> *</b>` : ''}</span>${input}</label>`;
}

// ---------- טופס כללי לכל סוג רשומה ----------
// טיוטות נשמרות במכשיר כדי שלא ייאבד מידע אם החלון נסגר בטעות.
export function RecordForm({ table, row, defaults = {}, onSaved, extra, hide = [] }) {
  const def = TABLES[table];
  const draftKey = `draft:${table}:${row ? row.id : 'new'}`;
  const initial = () => {
    if (!row) { try { const d = JSON.parse(localStorage.getItem(draftKey)); if (d) return d; } catch { } }
    const v = {};
    def.fields.forEach(f => { v[f.k] = row ? row[f.k] : (defaults[f.k] !== undefined ? defaults[f.k] : (f.def ?? null)); });
    return v;
  };
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const hadDraft = useRef(!row && !!localStorage.getItem(draftKey));
  const set = (k, val) => setV(o => { const n = { ...o, [k]: val }; if (!row) localStorage.setItem(draftKey, JSON.stringify(n)); return n; });

  async function submit(e) {
    e.preventDefault();
    const missing = def.fields.filter(f => f.required && (v[f.k] == null || v[f.k] === ''));
    if (missing.length) { toast('חסר: ' + missing.map(f => f.label).join(', '), 'err'); return; }
    setBusy(true);
    try {
      const saved = await store.save(table, v, row);
      localStorage.removeItem(draftKey);
      toast(row ? 'השינויים נשמרו' : 'נשמר בהצלחה');
      closeModal();
      if (onSaved) await onSaved(saved);
    } catch (err) {
      if (err instanceof ConflictError) showConflict(err);
      else toast('השמירה נכשלה: ' + errText(err), 'err');
    } finally { setBusy(false); }
  }
  return html`<form class="record-form" onSubmit=${submit}>
    ${hadDraft.current && html`<div class="note warn">שוחזרה טיוטה שלא נשמרה. <button type="button" class="link" onClick=${() => { localStorage.removeItem(draftKey); hadDraft.current = false; setV(() => { const x = {}; def.fields.forEach(f => x[f.k] = defaults[f.k] ?? f.def ?? null); return x; }); }}>להתחיל מחדש</button></div>`}
    <div class="form-grid">
      ${def.fields.filter(f => !hide.includes(f.k)).map(f => html`<div class=${f.type === 'textarea' ? 'span2' : ''}><${Field} f=${f} value=${v[f.k]} onInput=${val => set(f.k, val)} /></div>`)}
    </div>
    ${extra}
    <div class="form-actions sticky">
      <button class="btn primary" disabled=${busy}>${busy ? 'שומר…' : 'שמירה'}</button>
      <button type="button" class="btn" onClick=${() => { localStorage.removeItem(draftKey); closeModal(); }}>ביטול</button>
      ${row && html`<span class="muted small">גרסה ${row.version} · עודכן ${fmtDateTime(row.updated_at)} ע״י ${store.userName(row.updated_by)}</span>`}
    </div>
  </form>`;
}

export function editRecord(table, row, opts = {}) {
  if (!store.can('write')) { toast('ההרשאה שלך היא לצפייה בלבד', 'warn'); return; }
  openModal((row ? 'עריכת ' : 'הוספת ') + TABLES[table].label, html`<${RecordForm} table=${table} row=${row} ...${opts} />`, { wide: true, sticky: true });
}

export async function deleteRecord(table, row, what) {
  if (!store.can('write')) { toast('אין לך הרשאה למחוק', 'warn'); return; }
  const ok = await confirmDialog('העברה לסל המחזור', `להעביר את "${what}" לסל המחזור?\nאפשר לשחזר בכל עת ממסך "היסטוריה ושחזור".`, 'העבר לסל', true);
  if (!ok) return;
  try { await store.softDelete(table, row); toast('הועבר לסל המחזור'); closeModal(); }
  catch (e) { e instanceof ConflictError ? showConflict(e) : toast(errText(e), 'err'); }
}

// ---------- התנגשות: שני בני משפחה ערכו במקביל ----------
export function showConflict(err) {
  const def = TABLES[err.table];
  const { mine, theirs } = err;
  if (!theirs) { toast('הרשומה כבר לא קיימת בשרת', 'err'); return; }
  const diffs = def.fields.filter(f => JSON.stringify(mine[f.k] ?? null) !== JSON.stringify(theirs[f.k] ?? null));
  const show = (f, val) => f.type === 'ref' ? refLabel(f.ref, val) : f.type === 'date' ? fmtDate(val) : f.type === 'bool' ? (val ? 'כן' : 'לא') : Array.isArray(val) ? val.join(', ') : f.options ? label(f.options, val) : (val ?? '');
  openModal('מישהו אחר עדכן את הרשומה במקביל', html`
    <p>${store.userName(theirs.updated_by)} שמר שינוי ב־${fmtDateTime(theirs.updated_at)}, בזמן שערכת את אותה רשומה. לא נדרס כלום — יש לבחור מה לשמור.</p>
    <table class="tbl"><thead><tr><th>שדה</th><th>הגרסה שלך</th><th>הגרסה בשרת</th></tr></thead><tbody>
      ${diffs.map(f => html`<tr><td>${f.label}</td><td class="pre">${show(f, mine[f.k])}</td><td class="pre">${show(f, theirs[f.k])}</td></tr>`)}
    </tbody></table>
    <div class="form-actions">
      <button class="btn primary" onClick=${async () => { try { const vals = {}; diffs.forEach(f => vals[f.k] = mine[f.k]); await store.save(err.table, vals, theirs); toast('הגרסה שלך נשמרה'); closeModal(); } catch (e) { e instanceof ConflictError ? showConflict(e) : toast(errText(e), 'err'); } }}>לשמור את הגרסה שלי</button>
      <button class="btn" onClick=${() => { toast('נשארה הגרסה מהשרת'); closeModal(); }}>להשאיר את הגרסה בשרת</button>
      <button class="btn" onClick=${() => editRecord(err.table, theirs)}>לערוך ידנית ולמזג</button>
    </div>`, { wide: true, sticky: true });
}

// ---------- תצוגת פרטים של רשומה ----------
export function Details({ table, row, skip = [] }) {
  const def = TABLES[table];
  return html`<dl class="details">${def.fields.filter(f => !skip.includes(f.k)).map(f => {
    let val = row[f.k];
    if (val == null || val === '' || (Array.isArray(val) && !val.length) || (f.type === 'bool' && !val)) return null;
    if (f.type === 'ref') val = html`<a href=${refHref(f.ref, val)}>${refLabel(f.ref, val)}</a>`;
    else if (f.type === 'date') val = fmtDate(val);
    else if (f.type === 'datetime') val = fmtDateTime(val);
    else if (f.type === 'time') val = val.slice(0, 5);
    else if (f.type === 'bool') val = 'כן';
    else if (f.type === 'member') val = store.userName(val);
    else if (f.type === 'days') val = val.join(', ') + ' ימים לפני';
    else if (f.options) val = label(f.options, val);
    return html`<div class=${f.type === 'textarea' ? 'span2' : ''}><dt>${f.label}</dt><dd class="pre">${val}</dd></div>`;
  })}</dl>`;
}
export const refHref = (table, id) => ({ doctors: '#/doctors/' + id, events: '#/timeline/' + id, treatment_lines: '#/treatments', treatment_cycles: '#/treatments', institutions: '#/doctors', medications: '#/medications', documents: '#/documents' }[table] || '#/');

export const Empty = ({ children }) => html`<div class="empty">${children}</div>`;
export const PageHead = ({ title, sub, children }) => html`<header class="page-head"><div><h1>${title}</h1>${sub && html`<p class="muted">${sub}</p>`}</div><div class="actions">${children}</div></header>`;
export const Search = ({ value, onInput, placeholder = 'חיפוש…' }) => html`<input class="search" type="search" placeholder=${placeholder} value=${value} onInput=${e => onInput(e.target.value)} aria-label="חיפוש" />`;
export const AddBtn = ({ onClick, children }) => store.can('write') ? html`<button class="btn primary" onClick=${onClick}>＋ ${children}</button>` : null;
export const Meta = ({ row }) => html`<div class="meta">נוסף ע״י ${store.userName(row.created_by)} ב־${fmtDate(row.created_at)}${row.version > 1 ? html` · עודכן ע״י ${store.userName(row.updated_by)} ב־${fmtDateTime(row.updated_at)}` : ''}${row._pending ? html` · <b class="warn-text">ממתין לסנכרון</b>` : ''}</div>`;
export { TABLE_LABELS };
