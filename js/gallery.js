// גלריה: חלון מהיר לתמונות המשותפות. משתמש באותו מאגר של "אלבום וכתבים" (memories), בלי כפילות.
import { html, useState, useEffect, useStore, store, sb, toast } from './lib.js';
import { closeModal } from './components.js';
import { useUrls, thumbPaths, Thumb, PhotoViewer, quickAddPhotos } from './pages/album.js';

// ---------- סימון "חדש": מתי המשתמש פתח את הגלריה לאחרונה (gallery_seen) ----------
// מי שעוד לא פתח: נספרות רק תמונות שעלו אחרי שהסימון נוסף לאתר.
const BASELINE = '2026-12-22T12:20:30Z';
const st = { seenAt: null, loaded: false, started: false, listeners: new Set() };
const emit = () => st.listeners.forEach(f => f());
export const _galleryDebug = { st, emit };
async function loadSeen() {
  const { data, error } = await sb.from('gallery_seen').select('*').maybeSingle();
  if (!error) { st.seenAt = data ? data.seen_at : null; st.loaded = true; emit(); }
}
export async function startGallery() {
  if (!store.me || !store.can('read') || st.started) return;
  st.started = true;
  await loadSeen();
  sb.channel('gallery-seen').on('postgres_changes', { event: '*', schema: 'public', table: 'gallery_seen' }, p => {
    if (p.new && p.new.email === store.me.email) { st.seenAt = p.new.seen_at; emit(); }
  }).subscribe();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') loadSeen(); });
}
async function markSeen() {
  st.seenAt = new Date(Math.max(Date.now(), ...galleryPhotos().map(m => +new Date(m.created_at)))).toISOString(); emit(); // נעלם מיד
  const { data } = await sb.from('gallery_seen').upsert({ email: store.me.email, seen_at: st.seenAt }).select().maybeSingle();
  if (data) { st.seenAt = data.seen_at; emit(); }
}
export function useNewPhotos() {
  const [, setN] = useState(0);
  useEffect(() => { const f = () => setN(n => n + 1); st.listeners.add(f); return () => st.listeners.delete(f); }, []);
  if (!st.loaded) return 0;
  const from = +new Date(st.seenAt || BASELINE);
  return galleryPhotos().filter(m => m.created_by !== store.me.email && +new Date(m.created_at) > from).length;
}

// החדשות למעלה, לפי זמן ההעלאה
export const galleryPhotos = () => store.rows('memories').filter(m => m.kind === 'photo').sort((a, b) => b.created_at.localeCompare(a.created_at));
export function Gallery() {
  useStore();
  const [view, setView] = useState(-1);
  const [busy, setBusy] = useState('');
  const list = galleryPhotos();
  const url = useUrls(thumbPaths(list));
  useEffect(() => { markSeen(); }, [list.length]); // גם תמונה שמגיעה כשהגלריה פתוחה נחשבת כנראתה
  async function add(e) {
    const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
    if (!navigator.onLine) { toast('העלאת תמונות דורשת חיבור לאינטרנט', 'err'); return; }
    setBusy(`מעלה 1/${files.length}…`);
    const r = await quickAddPhotos(files, i => setBusy(`מעלה ${i}/${files.length}…`));
    setBusy('');
    if (r.ok) toast(r.ok === 1 ? 'התמונה נוספה לגלריה' : `${r.ok} תמונות נוספו לגלריה`);
    if (r.dup) toast(r.dup === 1 ? 'תמונה אחת כבר נמצאת בגלריה' : `${r.dup} תמונות כבר נמצאות בגלריה`, 'warn');
    if (r.fail) toast(`${r.fail} תמונות לא עלו: ${r.err}`, 'err');
  }
  if (view >= 0 && list.length) return html`<div class="sheet"><button type="button" class="btn small gal-back" onClick=${() => setView(-1)}>→ לכל התמונות</button>
    <${PhotoViewer} list=${list.map(m => m.id)} start=${Math.min(view, list.length - 1)} /></div>`;
  return html`<div class="sheet">
    ${store.can('write') && html`<label class=${'btn primary gal-add' + (busy ? ' busy' : '')}>${busy || '➕ הוספת תמונות'}<input type="file" accept="image/*" multiple class="sr-only" disabled=${!!busy} onChange=${add} /></label>`}
    ${list.length ? html`<div class="gal-grid">${list.map((m, i) => html`<button type="button" key=${m.id} class="gal-item" aria-label=${m.caption || 'תמונה'} onClick=${() => setView(i)}><${Thumb} m=${m} url=${url} /></button>`)}</div>`
      : html`<p class="muted">עדיין אין תמונות. אפשר להוסיף את הראשונה.</p>`}
    <div class="form-actions"><a class="btn" href="#/album" onClick=${closeModal}>לאלבום המלא: סרטונים וכתבים ←</a></div></div>`;
}
