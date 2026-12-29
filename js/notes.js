// פתקים נעוצים במסך הבית: פתק אחד לכל משתמש, כולם רואים. טבלה home_notes.
import { html, useState, useEffect, store, sb, fmtDate, fmtTime, toast, errText } from './lib.js';
import { openModal, closeModal } from './components.js';
import { Avatar, ImageButton, familyUrl, uploadFamilyImage, usePeople } from './people.js';

const st = { rows: [], started: false, listeners: new Set() };
const emit = () => st.listeners.forEach(f => f());
export const _notesDebug = { st, emit };
const put = r => { st.rows = [r, ...st.rows.filter(x => x.id !== r.id)].filter(x => !x.deleted_at); };
const COLORS = [['yellow', 'צהוב'], ['pink', 'ורוד'], ['blue', 'תכלת'], ['green', 'ירוק'], ['purple', 'סגול']];
const MAX = 200;
const LIFE = 48 * 3600e3; // פתק נעלם מהמסך 48 שעות אחרי שננעץ או עודכן. הוא לא נמחק מהמסד
const leftMs = n => +new Date(n.updated_at) + LIFE - Date.now();
const alive = n => leftMs(n) > 0;
const leftText = n => { const h = Math.ceil(leftMs(n) / 3600e3); return h <= 1 ? 'נעלם בעוד פחות משעה' : h === 2 ? 'נעלם בעוד שעתיים' : h > 24 ? 'נעלם בעוד יותר מיום' : `נעלם בעוד ${h} שעות`; };

async function load() {
  const { data } = await sb.from('home_notes').select('*').is('deleted_at', null);
  if (data) { st.rows = data; emit(); }
}
export async function startNotes() {
  if (!store.me || st.started) return;
  st.started = true;
  await load();
  sb.channel('home-notes').on('postgres_changes', { event: '*', schema: 'public', table: 'home_notes' }, p => {
    if (p.eventType === 'DELETE') st.rows = st.rows.filter(r => r.id !== p.old.id); else put(p.new);
    emit();
  }).subscribe();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
  setInterval(emit, 60e3); // פתק שעברו 48 שעות נעלם גם כשהמסך פתוח
}
export function useNotes() {
  const [, setN] = useState(0);
  useEffect(() => { const f = () => setN(n => n + 1); st.listeners.add(f); return () => st.listeners.delete(f); }, []);
  return st.rows.filter(alive).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}
const myRow = () => st.rows.find(r => r.email === store.me.email) || null;
export const myNote = () => { const n = myRow(); return n && alive(n) ? n : null; };

async function save(vals) {
  if (!navigator.onLine) throw new Error('אין חיבור לאינטרנט');
  const old = myRow();
  if (old && !alive(old)) { // הפתק הקודם כבר נעלם: נשמר בצד, והחדש נרשם כפתק נפרד
    const { error } = await sb.from('home_notes').update({ deleted_at: new Date().toISOString() }).eq('id', old.id);
    if (error) throw error;
    st.rows = st.rows.filter(r => r.id !== old.id);
  }
  const cur = myNote();
  const row = { ...vals, updated_at: new Date().toISOString() };
  const { data, error } = cur ? await sb.from('home_notes').update(row).eq('id', cur.id).select().single()
    : await sb.from('home_notes').insert({ ...row, email: store.me.email }).select().single();
  if (error) throw error;
  put(data); emit();
}

function NoteForm() {
  usePeople();
  const cur = myNote();
  const [v, setV] = useState({ body: cur ? cur.body : '', color: cur ? cur.color : 'yellow', image_path: cur ? cur.image_path : null });
  const [busy, setBusy] = useState(false);
  const set = p => setV(o => ({ ...o, ...p }));
  async function submit(e) {
    e.preventDefault();
    if (!v.body.trim() && !v.image_path) { toast('צריך לכתוב משהו או להוסיף תמונה', 'err'); return; }
    setBusy(true);
    try { await save({ ...v, body: v.body.trim() }); toast('הפתק נעוץ במסך הבית 📌'); closeModal(); } catch (err) { toast('הפתק לא נשמר: ' + errText(err), 'err'); }
    setBusy(false);
  }
  async function unpin() {
    setBusy(true);
    try { await save({ deleted_at: new Date().toISOString() }); toast('הפתק הוסר'); closeModal(); } catch (err) { toast(errText(err), 'err'); }
    setBusy(false);
  }
  const img = familyUrl(v.image_path);
  return html`<form class="note-form" onSubmit=${submit}>
    <div class=${'note-edit n-' + v.color}>
      <textarea rows="4" maxlength=${MAX} placeholder="מה לכתוב לכולם?" value=${v.body} onInput=${e => set({ body: e.target.value })} aria-label="תוכן הפתק"></textarea>
      ${v.image_path && html`<span class="note-img">${img && html`<img src=${img} alt="" />`}<button type="button" aria-label="הסרת התמונה" onClick=${() => set({ image_path: null })}>✕</button></span>`}
    </div>
    <div class="note-tools">
      <span class="note-colors" role="group" aria-label="צבע הפתק">${COLORS.map(([k, l]) => html`<button type="button" class=${'n-' + k + (v.color === k ? ' on' : '')} aria-label=${l} aria-pressed=${v.color === k} onClick=${() => set({ color: k })}></button>`)}</span>
      <${ImageButton} cls="btn small" onFile=${async f => set({ image_path: await uploadFamilyImage(f, 'notes', 480) })}>🖼️ ${v.image_path ? 'החלפת תמונה' : 'תמונה קטנה'}</${ImageButton}>
      <small class="muted">${v.body.length}/${MAX}</small>
    </div>
    <p class="muted small">הפתק נעלם לבד אחרי 48 שעות.${cur ? ' שמירה מחדש מתחילה את הזמן מהתחלה.' : ''}</p>
    <div class="form-actions"><button class="btn primary" disabled=${busy}>${busy ? 'שומר…' : '📌 לנעוץ'}</button>
      ${cur && html`<button type="button" class="btn" disabled=${busy} onClick=${unpin}>הסרת הפתק</button>`}</div>
  </form>`;
}
export const editNote = () => openModal(myNote() ? '📌 הפתק שלי' : '📌 פתק חדש', html`<${NoteForm} />`);

function NoteView({ id }) {
  usePeople(); useNotes();
  const n = st.rows.find(r => r.id === id);
  if (!n || !alive(n)) return html`<p class="muted">הפתק הוסר.</p>`;
  const img = familyUrl(n.image_path);
  return html`<div class=${'note-full n-' + n.color}>${img && html`<img src=${img} alt="" />`}<p class="pre">${n.body}</p>
    <div class="note-by"><${Avatar} email=${n.email} size=${28} /> ${store.userName(n.email)} · ${fmtDate(n.updated_at)} ${fmtTime(n.updated_at)} · ${leftText(n)}</div></div>`;
}
function AllNotes() {
  const notes = useNotes();
  return html`<div class="sheet">${notes.map(n => html`<${NoteView} key=${n.id} id=${n.id} />`)}</div>`;
}
// בצד הכותרת: עד שני פתקים קטנים, והשאר מאחורי "עוד"
const SIDE = 2;
export function PinnedNotes() {
  usePeople();
  const notes = useNotes();
  if (!notes.length) return null;
  return html`<section class="pins" aria-label="פתקים נעוצים">
    ${notes.slice(0, SIDE).map(n => { const img = familyUrl(n.image_path); return html`<button type="button" key=${n.id} class=${'pin n-' + n.color}
        onClick=${() => n.email === store.me.email ? editNote() : openModal('📌 פתק מ' + store.userName(n.email), html`<${NoteView} id=${n.id} />`)}>
        <i class="nail" aria-hidden="true">📌</i>${img && html`<img src=${img} alt="" />`}
        <span class="pin-t"><b>${n.body || '🖼️'}</b><small>${store.userName(n.email)}</small></span></button>`; })}
    ${notes.length > SIDE && html`<button type="button" class="pins-more" onClick=${() => openModal('📌 כל הפתקים', html`<${AllNotes} />`)}>עוד ${notes.length - SIDE === 1 ? 'פתק' : `${notes.length - SIDE} פתקים`}</button>`}
  </section>`;
}
// כפתור קטן בכותרת, רק למי שעוד אין לו פתק
export function PinAdd() {
  const notes = useNotes();
  return notes.some(n => n.email === store.me.email) ? null : html`<button type="button" class="pin-add" aria-label="לנעוץ פתק במסך הבית" onClick=${editNote}>📌 פתק</button>`;
}
