// רשימת קניות: תרופות שנגמרו וצריך לקנות/להוציא מרשם. טבלה חדשה med_shopping (לא נוגעת בטבלת התרופות).
import { html, useState, useEffect, store, sb, fmtDate, toast, errText } from './lib.js';

const st = { rows: [], loaded: false, listeners: new Set() };
const emit = () => st.listeners.forEach(f => f());
const upsert = r => { st.rows = [r, ...st.rows.filter(x => x.id !== r.id)].filter(x => !x.deleted_at); };

export async function startShopping() {
  if (!store.me || st.loaded) return;
  st.loaded = true;
  const { data } = await sb.from('med_shopping').select('*').is('deleted_at', null).order('created_at', { ascending: false }).limit(300);
  st.rows = data || []; emit();
  sb.channel('med-shopping').on('postgres_changes', { event: '*', schema: 'public', table: 'med_shopping' }, p => {
    if (p.eventType === 'DELETE') st.rows = st.rows.filter(r => r.id !== p.old.id); else upsert(p.new);
    emit();
  }).subscribe();
}
export function useShopping() {
  const [, setN] = useState(0);
  useEffect(() => { startShopping(); const f = () => setN(n => n + 1); st.listeners.add(f); return () => st.listeners.delete(f); }, []);
  return st.rows;
}
const who = e => e ? (store.userName(e) || e.split('@')[0]) : '';

export async function addToShopping(name, medicationId = null, qty = '') {
  name = (name || '').trim();
  if (!name) return false;
  if (st.rows.some(r => r.status === 'needed' && (medicationId ? r.medication_id === medicationId : r.name === name))) { toast('כבר ברשימת הקניות 🛒'); return false; }
  const { data, error } = await sb.from('med_shopping').insert({ name, medication_id: medicationId, qty: qty || null, created_by: store.me.email }).select().single();
  if (error) { toast(errText(error), 'err'); return false; }
  upsert(data); emit(); toast('נוסף לרשימת הקניות 🛒');
  return true;
}
async function setStatus(r, status) {
  const vals = status === 'bought' ? { status, bought_at: new Date().toISOString(), bought_by: store.me.email } : { status, bought_at: null, bought_by: null };
  const { data, error } = await sb.from('med_shopping').update(vals).eq('id', r.id).select().single();
  if (error) { toast(errText(error), 'err'); return; }
  upsert(data); emit();
}
async function remove(r) {
  if (!confirm(`להוריד את "${r.name}" מהרשימה?`)) return;
  const { error } = await sb.from('med_shopping').update({ deleted_at: new Date().toISOString() }).eq('id', r.id);
  if (error) { toast(errText(error), 'err'); return; }
  st.rows = st.rows.filter(x => x.id !== r.id); emit();
}

export function ShoppingList() {
  const rows = useShopping();
  const [name, setName] = useState('');
  const [qty, setQty] = useState('');
  const need = rows.filter(r => r.status === 'needed');
  const bought = rows.filter(r => r.status === 'bought').sort((a, b) => (b.bought_at || '').localeCompare(a.bought_at || '')).slice(0, 20);
  const meds = store.rows('medications').filter(m => m.status !== 'stopped').sort((a, b) => a.name.localeCompare(b.name, 'he'));
  async function add(e) {
    e.preventDefault();
    const med = meds.find(m => m.name === name.trim());
    if (await addToShopping(name, med ? med.id : null, qty)) { setName(''); setQty(''); }
  }
  return html`<div class="shop">
    ${need.length ? html`<ul class="shop-list">${need.map(r => html`<li class="pop-in">
        <button class="shop-check" aria-label=${'נקנה: ' + r.name} onClick=${() => setStatus(r, 'bought')}>✓</button>
        <div><b>${r.name}</b>${r.qty && html` <span class="muted">· ${r.qty}</span>`}<small class="muted">נוסף ע"י ${who(r.created_by)} · ${fmtDate(r.created_at)}</small></div>
        <button class="icon-btn" aria-label="הסרה מהרשימה" onClick=${() => remove(r)}>✕</button></li>`)}</ul>`
      : html`<p class="shop-empty">אין כרגע תרופות שנגמרו 🎉</p>`}
    <form class="shop-add" onSubmit=${add}>
      <input list="shop-meds" placeholder="איזו תרופה נגמרה?" value=${name} onInput=${e => setName(e.target.value)} aria-label="שם התרופה" />
      <datalist id="shop-meds">${meds.map(m => html`<option value=${m.name} />`)}</datalist>
      <input class="shop-qty" placeholder="כמות" value=${qty} onInput=${e => setQty(e.target.value)} aria-label="כמות" />
      <button class="btn primary" type="submit">➕ הוספה</button>
    </form>
    ${bought.length > 0 && html`<details class="fold"><summary>נקנו לאחרונה (${bought.length})</summary><ul class="shop-list done">${bought.map(r => html`<li>
        <button class="shop-check on" aria-label=${'החזרה לרשימה: ' + r.name} onClick=${() => setStatus(r, 'needed')}>✓</button>
        <div><b>${r.name}</b><small class="muted">נקנה ע"י ${who(r.bought_by)} · ${fmtDate(r.bought_at)}</small></div></li>`)}</ul></details>`}
  </div>`;
}
