// תגובות כתובות על תמונות, סרטונים וכתבות באלבום. כולם רואים ויכולים לכתוב; מוחק – מי שכתב, או מנהל (מוגן במסד).
import { html, useState, useEffect, store, sb, toast, errText, fmtDateTime } from './lib.js';
import { Avatar } from './people.js';

const st = { rows: [], started: false, listeners: new Set() };
const emit = () => st.listeners.forEach(f => f());
export const _commentsDebug = { st, emit };
const drafts = new Map(); // טקסט שעוד לא נשלח נשמר גם אם עוברים לתמונה אחרת

async function load() {
  const { data, error } = await sb.from('memory_comments').select('*').order('created_at');
  if (!error) { st.rows = data || []; emit(); }
}
async function start() {
  if (!store.me || st.started) return;
  st.started = true;
  await load();
  sb.channel('memory-comments').on('postgres_changes', { event: '*', schema: 'public', table: 'memory_comments' }, p => {
    if (p.eventType === 'DELETE') st.rows = st.rows.filter(r => r.id !== p.old.id);
    else if (!st.rows.some(r => r.id === p.new.id)) st.rows = [...st.rows, p.new];
    emit();
  }).subscribe();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
}
function useComments(id) {
  const [, setN] = useState(0);
  useEffect(() => { start(); const f = () => setN(n => n + 1); st.listeners.add(f); return () => st.listeners.delete(f); }, []);
  return st.rows.filter(r => r.memory_id === id).sort((a, b) => a.created_at.localeCompare(b.created_at));
}

function Comment({ c }) {
  const [ask, setAsk] = useState(false);
  const canDel = c.email === store.me.email || store.can('admin');
  async function del() {
    const { error } = await sb.from('memory_comments').delete().eq('id', c.id);
    if (error) { toast('המחיקה נכשלה: ' + errText(error), 'err'); return; }
    st.rows = st.rows.filter(r => r.id !== c.id); emit();
  }
  return html`<li class="cm"><${Avatar} email=${c.email} size=${34} />
    <div class="cm-b"><div class="cm-h"><b>${store.userName(c.email) || c.email.split('@')[0]}</b><small>${fmtDateTime(c.created_at)}</small></div>
      <p class="pre">${c.body}</p>
      ${canDel && (ask ? html`<div class="cm-ask">למחוק את התגובה? <button type="button" class="btn small danger" onClick=${del}>מחיקה</button><button type="button" class="btn small" onClick=${() => setAsk(false)}>ביטול</button></div>`
        : html`<button type="button" class="link small cm-del" onClick=${() => setAsk(true)}>מחיקה</button>`)}</div></li>`;
}

async function sendComment(id, body) {
  if (!navigator.onLine) { toast('כדי להגיב צריך חיבור לאינטרנט', 'err'); return false; }
  const { data, error } = await sb.from('memory_comments').insert({ id: crypto.randomUUID(), memory_id: id, body }).select().single();
  if (error) { toast('התגובה לא נשלחה: ' + errText(error), 'err'); return false; }
  if (!st.rows.some(r => r.id === data.id)) st.rows = [...st.rows, data];
  emit(); return true;
}
// רשימת התגובות ושורת הכתיבה, בתצוגה המלאה של פריט
export function Comments({ id }) {
  const rows = useComments(id);
  const [text, setText] = useState(drafts.get(id) || '');
  const [busy, setBusy] = useState(false);
  if (!store.me) return null;
  const change = v => { setText(v); v ? drafts.set(id, v) : drafts.delete(id); };
  async function send(e) {
    e.preventDefault();
    const body = text.trim(); if (!body || busy) return;
    setBusy(true);
    if (await sendComment(id, body)) change('');
    setBusy(false);
  }
  return html`<section class="cms" aria-label="תגובות">
    <h3>💬 תגובות${rows.length ? ` (${rows.length})` : ''}</h3>
    ${rows.length > 0 && html`<ul>${rows.map(c => html`<${Comment} key=${c.id} c=${c} />`)}</ul>`}
    <form class="cm-form" onSubmit=${send}>
      <textarea rows="2" maxlength="1000" value=${text} onInput=${e => change(e.target.value)} onKeyDown=${e => e.stopPropagation()} placeholder="כתיבת תגובה…" aria-label="כתיבת תגובה"></textarea>
      <button class="btn primary" disabled=${busy || !text.trim()}>${busy ? 'שולח…' : 'שליחה'}</button></form>
  </section>`;
}
// בגלריה: התגובות בקטן מתחת לתמונה, ושורת כתיבה שנפתחת בלחיצה
export function MiniComments({ id, onAll }) {
  const rows = useComments(id);
  const [open, setOpen] = useState(!!drafts.get(id));
  const [text, setText] = useState(drafts.get(id) || '');
  const [busy, setBusy] = useState(false);
  const change = v => { setText(v); v ? drafts.set(id, v) : drafts.delete(id); };
  async function submit(e) { e.preventDefault(); if (busy || !text.trim()) return; setBusy(true); if (await sendComment(id, text.trim())) { change(''); setOpen(false); } setBusy(false); }
  return html`<div class="mini-cm">
    ${rows.length > 2 && html`<button type="button" class="mini-all" onClick=${onAll}>לכל ${rows.length} התגובות</button>`}
    ${rows.slice(-2).map(c => html`<p key=${c.id}><b>${store.userName(c.email)}</b> ${c.body}</p>`)}
    ${open ? html`<form onSubmit=${submit}><input value=${text} maxlength="1000" placeholder="תגובה" aria-label="כתיבת תגובה" onInput=${e => change(e.target.value)} ref=${el => { if (el && !el.dataset.f) { el.dataset.f = 1; el.focus(); } }} /><button class="btn small primary" disabled=${busy || !text.trim()}>${busy ? '…' : 'שליחה'}</button></form>`
      : html`<button type="button" class="mini-add" onClick=${() => setOpen(true)}>💬 להגיב</button>`}</div>`;
}
// מספר התגובות על כרטיס באלבום
export function CommentCount({ id }) {
  const n = useComments(id).length;
  return n ? html`<span class="react-count" title=${n === 1 ? 'תגובה אחת' : n + ' תגובות'}>💬${n}</span>` : null;
}
