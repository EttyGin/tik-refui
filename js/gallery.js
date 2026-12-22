// גלריה: חלון מהיר לתמונות המשותפות. משתמש באותו מאגר של "אלבום וכתבים" (memories), בלי כפילות.
import { html, useState, useStore, store, toast } from './lib.js';
import { closeModal } from './components.js';
import { useUrls, thumbPaths, Thumb, PhotoViewer, quickAddPhotos } from './pages/album.js';

export const galleryPhotos = () => store.rows('memories').filter(m => m.kind === 'photo').sort((a, b) => b.created_at.localeCompare(a.created_at));
export function Gallery() {
  useStore();
  const [view, setView] = useState(-1);
  const [busy, setBusy] = useState('');
  const list = galleryPhotos();
  const url = useUrls(thumbPaths(list));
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
