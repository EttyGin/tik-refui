import { html, useState, useEffect, useStore, store, sb, fmtDateTime, toast, errText, ConflictError } from '../lib.js';
import { TABLES, TABLE_LABELS, ALL_TABLES } from '../schema.js';
import { PageHead, Empty, confirmDialog, refLabel, showConflict } from '../components.js';
import { describeAudit } from './dashboard.js';

const SKIP = ['id', 'created_at', 'created_by', 'updated_at', 'updated_by', 'version', 'deleted_by', 'sha256', 'storage_path'];
const fieldLabel = (t, k) => (TABLES[t] && TABLES[t].fields.find(f => f.k === k) || {}).label || k;
const show = v => v == null || v === '' ? '∅' : Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'כן' : 'לא') : String(v);
const rowName = (t, r) => r ? (r.title || r.name || r.full_name || r.drug_name || r.description || (r.cycle_number ? refLabel('treatment_cycles', r.id) || 'מחזור ' + r.cycle_number : '') || r.log_date || r.event_date || r.email || '') : '';

export function History() {
  const s = useStore();
  const [tab, setTab] = useState('log');
  const [rows, setRows] = useState([]);
  const [table, setTable] = useState('');
  const [actor, setActor] = useState('');
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState(null);
  const PAGE = 50;
  useEffect(() => {
    let q = sb.from('audit_log').select('*').order('at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
    if (table) q = q.eq('table_name', table);
    if (actor) q = q.eq('actor', actor);
    q.then(({ data, error }) => { if (error) toast(errText(error), 'err'); else setRows(data); });
  }, [table, actor, page, s.lastSync]);

  async function revert(a) {
    const cur = store.get(a.table_name, a.row_id);
    if (!cur || !a.old_data) { toast('לא ניתן לשחזר גרסה זו', 'err'); return; }
    const vals = {}; (a.changed_fields || []).filter(k => !SKIP.includes(k)).forEach(k => vals[k] = a.old_data[k]);
    const ok = await confirmDialog('שחזור גרסה קודמת', `להחזיר את השדות הבאים לערכים שהיו לפני ${fmtDateTime(a.at)}?\n${Object.keys(vals).map(k => `• ${fieldLabel(a.table_name, k)}: ${show(vals[k])}`).join('\n')}\n\nהשחזור עצמו יירשם כשינוי חדש, כך ששום מידע לא אובד.`, 'שחזור');
    if (!ok) return;
    try { await store.save(a.table_name, vals, cur); toast('הגרסה הקודמת שוחזרה'); } catch (e) { e instanceof ConflictError ? showConflict(e) : toast(errText(e), 'err'); }
  }

  const trash = ALL_TABLES.flatMap(t => s.rows(t, { deleted: true }).filter(r => r.deleted_at).map(r => [t, r])).sort((a, b) => b[1].deleted_at.localeCompare(a[1].deleted_at));

  return html`
  <${PageHead} title="היסטוריה ושחזור" sub="כל שינוי במערכת נשמר — מי, מתי ומה בדיוק השתנה. שום דבר לא נמחק בלי אפשרות שחזור." />
  <div class="tabs"><button class=${tab === 'log' ? 'on' : ''} onClick=${() => setTab('log')}>🕓 יומן פעולות</button>
    <button class=${tab === 'trash' ? 'on' : ''} onClick=${() => setTab('trash')}>🗑 סל מחזור (${trash.length})</button></div>
  ${tab === 'log' && html`
    <div class="filters">
      <select value=${table} onChange=${e => { setTable(e.target.value); setPage(0); }} aria-label="סוג מידע"><option value="">כל סוגי המידע</option>${[...ALL_TABLES, 'allowed_emails'].map(t => html`<option value=${t}>${TABLE_LABELS[t]}</option>`)}</select>
      <select value=${actor} onChange=${e => { setActor(e.target.value); setPage(0); }} aria-label="משתמש"><option value="">כל המשתמשים</option>${s.users.map(u => html`<option value=${u.email}>${u.display_name || u.email}</option>`)}</select>
    </div>
    ${rows.length ? html`<ul class="list audit">${rows.map(a => html`<li class="row-item col" onClick=${() => setOpen(open === a.id ? null : a.id)}>
      <div class="ri-line"><span class="ri-icon">${{ insert: '➕', update: '✎', soft_delete: '🗑', restore: '↩', delete: '✖' }[a.action] || '•'}</span>
        <div class="ri-main"><b>${describeAudit(a)}</b><small>${store.userName(a.actor) || 'המערכת'} · ${fmtDateTime(a.at)}${a.action === 'update' ? ` · שונו: ${(a.changed_fields || []).filter(k => !SKIP.includes(k)).map(k => fieldLabel(a.table_name, k)).join(', ')}` : ''}</small></div></div>
      ${open === a.id && html`<div class="audit-detail" onClick=${e => e.stopPropagation()}>
        ${a.action === 'update' ? html`<table class="tbl"><thead><tr><th>שדה</th><th>לפני</th><th>אחרי</th></tr></thead><tbody>
          ${(a.changed_fields || []).filter(k => !SKIP.includes(k)).map(k => html`<tr><td>${fieldLabel(a.table_name, k)}</td><td class="pre">${show(a.old_data[k])}</td><td class="pre">${show(a.new_data[k])}</td></tr>`)}</tbody></table>
          ${s.can('write') && a.table_name !== 'allowed_emails' && html`<button class="btn small" onClick=${() => revert(a)}>↩ החזרת הערכים שהיו לפני השינוי</button>`}`
        : html`<table class="tbl"><tbody>${Object.entries(a.new_data || a.old_data || {}).filter(([k, v]) => !SKIP.includes(k) && v != null && v !== '').map(([k, v]) => html`<tr><td>${fieldLabel(a.table_name, k)}</td><td class="pre">${show(v)}</td></tr>`)}</tbody></table>`}
      </div>`}</li>`)}</ul>
      <div class="form-actions center"><button class="btn small" disabled=${!page} onClick=${() => setPage(page - 1)}>→ חדשים יותר</button><span class="muted">עמוד ${page + 1}</span><button class="btn small" disabled=${rows.length < PAGE} onClick=${() => setPage(page + 1)}>ישנים יותר ←</button></div>`
    : html`<${Empty}>אין פעולות להצגה</${Empty}>`}`}
  ${tab === 'trash' && (trash.length ? html`<ul class="list">${trash.map(([t, r]) => html`<li class="row-item"><span class="ri-icon">🗑</span>
      <div class="ri-main"><b>${TABLE_LABELS[t]}: ${rowName(t, r)}</b><small>הועבר לסל ע״י ${store.userName(r.deleted_by)} · ${fmtDateTime(r.deleted_at)}</small></div>
      ${s.can('write') && html`<button class="btn small" onClick=${async () => { try { await store.restore(t, r); toast('שוחזר'); } catch (e) { toast(errText(e), 'err'); } }}>↩ שחזור</button>`}</li>`)}</ul>`
    : html`<${Empty}>סל המחזור ריק</${Empty}>`)}`;
}
