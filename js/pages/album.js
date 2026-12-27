import { html, useState, useEffect, useRef, useStore, store, sb, fmtDate, fmtSize, matches, toast, errText, todayISO, HEB_MONTHS } from '../lib.js';
import { PageHead, editRecord, deleteRecord, Empty, Search, openModal, closeModal, refLabel } from '../components.js';
import { offerEscorts } from '../escorts.js';

import { ReactionBar, ReactionCount, recordView } from '../reactions.js';
import { Comments, CommentCount } from '../comments.js';
const BUCKET = 'memories';

// ---------- קישורים חתומים לתמונות (נשמרים בזיכרון כדי לא לבקש שוב) ----------
const urlCache = new Map(); // path -> { url, exp }
const urlWaiters = new Set();
let pendingPaths = new Set(), urlTimer = null;
function requestUrls(paths) {
  const now = Date.now();
  paths.forEach(p => { if (p && !(urlCache.get(p)?.exp > now + 60000)) pendingPaths.add(p); });
  if (!pendingPaths.size || urlTimer) return;
  urlTimer = setTimeout(async () => {
    const list = [...pendingPaths]; pendingPaths = new Set(); urlTimer = null;
    for (let i = 0; i < list.length; i += 100) {
      const chunk = list.slice(i, i + 100);
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrls(chunk, 3600);
      if (error) { console.warn(error); continue; }
      data.forEach(d => { if (d.signedUrl) urlCache.set(d.path, { url: d.signedUrl, exp: Date.now() + 3500 * 1000 }); });
    }
    urlWaiters.forEach(f => f());
  }, 30);
}
export function useUrls(paths) {
  const [, setN] = useState(0);
  useEffect(() => { const f = () => setN(n => n + 1); urlWaiters.add(f); return () => urlWaiters.delete(f); }, []);
  useEffect(() => { requestUrls(paths); }, [paths.join('|')]);
  return p => p && urlCache.get(p)?.url;
}

// ---------- עיבוד תמונות ----------
async function sha256(blob) {
  const h = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function resize(file, maxSide, quality) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, 'image/jpeg', quality));
}
const validDate = (y, m, d) => +m >= 1 && +m <= 12 && +d >= 1 && +d <= 31 && +y >= 1950 && +y <= 2100 ? `${y}-${m}-${d}` : null;
async function guessPhotoDate(file, strict = false) {
  // 1. תאריך הצילום מתוך נתוני ה-EXIF של התמונה
  try {
    const bytes = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer());
    let s = ''; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    const all = [...s.matchAll(/(\d{4}):(\d{2}):(\d{2}) \d{2}:\d{2}:\d{2}/g)].map(m => validDate(m[1], m[2], m[3])).filter(Boolean).sort();
    if (all.length) return all[0];
  } catch { }
  // 2. תאריך מתוך שם הקובץ (IMG-20260305-WA0001, WhatsApp Image 2026-03-05…)
  const m = file.name.match(/(20\d\d)[-_.]?(\d\d)[-_.]?(\d\d)/);
  if (m) { const d = validDate(m[1], m[2], m[3]); if (d) return d; }
  // 3. תאריך השמירה של הקובץ (לא בהעלאה מהירה: שם אין מי שיבדוק את התאריך)
  if (!strict && file.lastModified) { const d = new Date(file.lastModified); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  return null;
}
const myName = () => (store.me && (store.me.display_name || store.me.email.split('@')[0])) || '';

// ---------- העלאה מהירה מהגלריה: בלי טופס. תאריך נרשם רק אם הוא מופיע בתמונה עצמה או בשם הקובץ ----------
export async function quickAddPhotos(files, onStep) {
  const r = { ok: 0, dup: 0, fail: 0, err: '' };
  for (let i = 0; i < files.length; i++) {
    const file = files[i]; onStep && onStep(i + 1);
    try {
      if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) throw new Error('סוג הקובץ לא נתמך');
      const hash = await sha256(file);
      if (store.rows('memories').some(m => m.sha256 === hash)) { r.dup++; continue; }
      const id = crypto.randomUUID(); const date = await guessPhotoDate(file, true);
      const folder = (date || todayISO()).slice(0, 7);
      const [main, thumb] = [await resize(file, 2400, 0.86), await resize(file, 520, 0.8)];
      const path = `photos/${folder}/${id}.jpg`, thumbPath = `thumbs/${folder}/${id}.jpg`;
      const a = await sb.storage.from(BUCKET).upload(path, main, { contentType: 'image/jpeg' }); if (a.error) throw a.error;
      const b = await sb.storage.from(BUCKET).upload(thumbPath, thumb, { contentType: 'image/jpeg' });
      await store.save('memories', { id, kind: 'photo', item_date: date, author: myName() || null, storage_path: path, thumb_path: b.error ? null : thumbPath,
        file_name: file.name, mime_type: 'image/jpeg', size_bytes: main.size, sha256: hash });
      r.ok++;
    } catch (e) { r.fail++; r.err = errText(e); }
  }
  return r;
}

// ---------- העלאת תמונות ----------
function PhotoUploader() {
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [keepOriginal, setKeepOriginal] = useState(false);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef(); const camRef = useRef();
  useEffect(() => () => items.forEach(i => i.preview && URL.revokeObjectURL(i.preview)), []);

  async function addFiles(list) {
    const existing = store.rows('memories', { deleted: true });
    const added = [];
    for (const file of list) {
      if (!file.type.startsWith('image/') && !/\.(heic|heif)$/i.test(file.name)) { toast(`"${file.name}" אינו קובץ תמונה`, 'warn'); continue; }
      const hash = await sha256(file);
      const dup = existing.find(d => d.sha256 === hash) || items.concat(added).find(i => i.hash === hash);
      added.push({ key: Math.random(), file, hash, dup, skip: !!dup, status: 'ready',
        preview: URL.createObjectURL(file), item_date: await guessPhotoDate(file), caption: '', author: myName() });
    }
    setItems(x => [...x, ...added]);
  }
  const upd = (key, patch) => setItems(x => x.map(i => i.key === key ? { ...i, ...patch } : i));

  async function uploadAll() {
    if (!navigator.onLine) { toast('העלאת תמונות דורשת חיבור לאינטרנט', 'err'); return; }
    setBusy(true); let ok = 0, fail = 0; const saved = [];
    for (const it of items) {
      if (it.skip || it.status === 'done') continue;
      upd(it.key, { status: 'uploading' });
      try {
        const id = crypto.randomUUID();
        const folder = (it.item_date || todayISO()).slice(0, 7);
        let main = it.file, thumb = null;
        try {
          if (!keepOriginal && /^image\/(jpeg|png|webp)$/.test(it.file.type)) {
            const small = await resize(it.file, 2400, 0.86);
            if (small && small.size < it.file.size) main = new File([small], it.file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
          }
          thumb = await resize(it.file, 520, 0.8);
        } catch { /* תמונה שהדפדפן לא יודע לפתוח (למשל HEIC) — נשמרת כמו שהיא, בלי תמונה מוקטנת */ }
        const ext = (main.name.match(/\.([a-z0-9]{1,5})$/i) || [, 'jpg'])[1].toLowerCase();
        const path = `photos/${folder}/${id}.${ext}`;
        const { error: e1 } = await sb.storage.from(BUCKET).upload(path, main, { contentType: main.type || 'application/octet-stream' });
        if (e1) throw e1;
        let thumbPath = null;
        if (thumb) {
          thumbPath = `thumbs/${folder}/${id}.jpg`;
          const { error: e2 } = await sb.storage.from(BUCKET).upload(thumbPath, thumb, { contentType: 'image/jpeg' });
          if (e2) thumbPath = null;
        }
        saved.push(await store.save('memories', {
          id, kind: 'photo', item_date: it.item_date || null, caption: it.caption.trim() || null, author: it.author.trim() || null,
          storage_path: path, thumb_path: thumbPath, file_name: it.file.name, mime_type: main.type || null, size_bytes: main.size,
          sha256: it.hash, notes: main !== it.file ? `כווץ לשמירת מקום (המקור ${fmtSize(it.file.size)})` : null,
        }));
        upd(it.key, { status: 'done' }); ok++;
      } catch (e) { upd(it.key, { status: 'error', err: errText(e) }); fail++; }
    }
    setBusy(false);
    if (ok) toast(`${ok} תמונות נוספו לאלבום`);
    if (fail) toast(`${fail} תמונות נכשלו — אפשר לנסות שוב`, 'err');
    if (!fail) closeModal();
    offerEscorts(saved);
  }

  const todo = items.filter(i => !i.skip && i.status !== 'done').length;
  return html`<div class="uploader">
    <div class=${'dropzone ' + (drag ? 'over' : '')} onDragOver=${e => { e.preventDefault(); setDrag(true); }} onDragLeave=${() => setDrag(false)}
      onDrop=${e => { e.preventDefault(); setDrag(false); addFiles([...e.dataTransfer.files]); }}>
      <p><b>גוררים לכאן תמונות</b>, או:</p>
      <div class="form-actions center">
        <button type="button" class="btn primary" onClick=${() => fileRef.current.click()}>🖼️ בחירת תמונות</button>
        <button type="button" class="btn" onClick=${() => camRef.current.click()}>📷 צילום</button>
      </div>
      <p class="muted small">אפשר לבחור הרבה תמונות בבת אחת. התאריך נלקח מהתמונה עצמה כשאפשר, ואפשר לשנות אותו.</p>
      <input ref=${fileRef} type="file" multiple accept="image/*,.heic,.heif" hidden onChange=${e => { addFiles([...e.target.files]); e.target.value = ''; }} />
      <input ref=${camRef} type="file" accept="image/*" capture="environment" hidden onChange=${e => { addFiles([...e.target.files]); e.target.value = ''; }} />
    </div>
    ${items.length > 0 && html`
      <label class="check small"><input type="checkbox" checked=${keepOriginal} onChange=${e => setKeepOriginal(e.target.checked)} /> לשמור את התמונות באיכות המקורית (תופס יותר מקום באחסון)</label>
      <ul class="photo-up-list">${items.map(it => html`<li class=${'photo-up s-' + it.status}>
        <img src=${it.preview} alt="" loading="lazy" />
        <div class="photo-up-fields">
          <div class="up-name"><span dir="auto">${it.file.name}</span> <small class="muted">${fmtSize(it.file.size)}</small>
            ${it.status === 'done' && html`<b class="ok-text">✓ נוסף</b>`}${it.status === 'uploading' && html`<b>⏳ מעלה…</b>`}${it.status === 'error' && html`<b class="danger-text">✗ ${it.err}</b>`}</div>
          ${it.dup && html`<div class="note warn small">⚠️ התמונה הזו כבר נמצאת באלבום. <label class="check inline"><input type="checkbox" checked=${!it.skip} onChange=${e => upd(it.key, { skip: !e.target.checked })} /> להעלות בכל זאת</label></div>`}
          ${it.status !== 'done' && html`
            <textarea rows="2" placeholder="כיתוב מתחת לתמונה (מי בתמונה, מה קרה…)" value=${it.caption} onInput=${e => upd(it.key, { caption: e.target.value })} aria-label="כיתוב"></textarea>
            <div class="row-fields">
              <label>תאריך <input type="date" value=${it.item_date || ''} onInput=${e => upd(it.key, { item_date: e.target.value || null })} /></label>
              <label>צולם / הועלה ע״י <input value=${it.author} onInput=${e => upd(it.key, { author: e.target.value })} /></label>
              <button type="button" class="icon-btn" aria-label="הסרה" onClick=${() => setItems(x => x.filter(i => i.key !== it.key))}>✕</button>
            </div>`}
        </div></li>`)}</ul>
      <div class="form-actions sticky"><button class="btn primary" disabled=${busy || !todo} onClick=${uploadAll}>${busy ? 'מעלה…' : `הוספת ${todo} תמונות לאלבום`}</button><button class="btn" onClick=${closeModal}>סגירה</button></div>`}
  </div>`;
}

// ---------- סרטונים ----------
export const MAX_VIDEO = 50 * 1024 * 1024; // מגבלת השרת לקובץ אחד
const fmtDur = s => s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '';
// תמונה מוקטנת + אורך הסרטון, מתוך הסרטון עצמו (במכשיר)
function videoInfo(file) {
  return new Promise(resolve => {
    const v = document.createElement('video'); const src = URL.createObjectURL(file);
    let done = false; const finish = r => { if (done) return; done = true; URL.revokeObjectURL(src); resolve(r); };
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = src;
    v.onloadedmetadata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 3); };
    v.onseeked = () => {
      try {
        const scale = Math.min(1, 520 / Math.max(v.videoWidth, v.videoHeight));
        const c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * scale); c.height = Math.round(v.videoHeight * scale);
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        c.toBlob(b => finish({ thumb: b, duration: Math.round(v.duration) || null }), 'image/jpeg', 0.8);
      } catch { finish({ thumb: null, duration: Math.round(v.duration) || null }); }
    };
    v.onerror = () => finish({ thumb: null, duration: null });
    setTimeout(() => finish({ thumb: null, duration: null }), 15000);
  });
}
const TOO_BIG = html`<div class="note warn small"><b>הסרטון גדול מדי להעלאה (יותר מ־50MB).</b> אפשר:
  <ul><li>לשלוח את הסרטון לעצמכם בוואטסאפ, לשמור את הגרסה שוואטסאפ שלח (היא קטנה בהרבה), ולהעלות אותה.</li>
  <li>לקצר את הסרטון בטלפון (בגלריה: עריכה ← חיתוך).</li>
  <li>להעלות את הסרטון ל־Google Drive ולהדביק כאן למטה את הקישור אליו.</li></ul></div>`;

function VideoForm() {
  const [file, setFile] = useState(null);
  const [v, setV] = useState({ item_date: todayISO(), caption: '', author: myName(), video_url: '' });
  const [busy, setBusy] = useState(false);
  const [dup, setDup] = useState(null);
  const set = (k, x) => setV(o => ({ ...o, [k]: x }));
  const big = file && file.size > MAX_VIDEO;
  async function pick(f) {
    setFile(f || null); setDup(null);
    if (!f) return;
    if (!f.type.startsWith('video/')) { toast(`"${f.name}" אינו קובץ וידאו`, 'warn'); setFile(null); return; }
    const d = await guessPhotoDate(f); if (d) set('item_date', d);
  }
  async function submit(e) {
    e.preventDefault();
    const link = v.video_url.trim();
    if (!file && !link) { toast('צריך לבחור סרטון או להדביק קישור', 'err'); return; }
    if (file && big) { toast('הסרטון גדול מדי. אפשר להדביק קישור במקום', 'err'); return; }
    if (link && !/^https:\/\//i.test(link)) { toast('הקישור צריך להתחיל ב־https://', 'err'); return; }
    if (!navigator.onLine) { toast('העלאת סרטון דורשת חיבור לאינטרנט', 'err'); return; }
    setBusy(true);
    try {
      const id = crypto.randomUUID(); const folder = (v.item_date || todayISO()).slice(0, 7);
      const vals = { id, kind: 'video', item_date: v.item_date || null, caption: v.caption.trim() || null, author: v.author.trim() || null, video_url: link || null };
      if (file) {
        const hash = await sha256(file);
        const same = store.rows('memories', { deleted: true }).find(m => m.sha256 === hash);
        if (same && dup !== hash) { setDup(hash); setBusy(false); toast('הסרטון הזה כבר נמצא באלבום. לחיצה נוספת תעלה אותו שוב', 'warn'); return; }
        const info = await videoInfo(file);
        const ext = (file.name.match(/\.([a-z0-9]{1,5})$/i) || [, 'mp4'])[1].toLowerCase();
        const path = `videos/${folder}/${id}.${ext}`;
        const { error } = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'video/mp4' });
        if (error) throw error;
        let thumbPath = null;
        if (info.thumb) { thumbPath = `thumbs/${folder}/${id}.jpg`; const { error: e2 } = await sb.storage.from(BUCKET).upload(thumbPath, info.thumb, { contentType: 'image/jpeg' }); if (e2) thumbPath = null; }
        Object.assign(vals, { storage_path: path, thumb_path: thumbPath, file_name: file.name, mime_type: file.type || null, size_bytes: file.size, sha256: hash, duration_sec: info.duration });
      }
      const row = await store.save('memories', vals);
      toast('הסרטון נוסף לאלבום'); closeModal(); offerEscorts([row || vals]);
    } catch (err) { toast('ההעלאה נכשלה: ' + errText(err), 'err'); }
    setBusy(false);
  }
  return html`<form class="record-form" onSubmit=${submit}>
    <div class="form-grid">
      <label class="field span2"><span>קובץ הסרטון (עד 50MB – בערך חצי דקה עד דקה מצילום בטלפון)</span>
        <input type="file" accept="video/*" onChange=${e => pick(e.target.files[0])} /></label>
      ${file && html`<p class="small span2">${file.name} · ${fmtSize(file.size)} ${big ? '' : '✓'}</p>`}
      ${big && html`<div class="span2">${TOO_BIG}</div>`}
      <label class="field span2"><span>או: קישור לסרטון ארוך (Google Drive, יוטיוב)</span>
        <input type="url" dir="ltr" placeholder="https://drive.google.com/…" value=${v.video_url} onInput=${e => set('video_url', e.target.value)} /></label>
      <label class="field span2"><span>כיתוב (מי בסרטון, מה קרה…)</span><textarea rows="2" value=${v.caption} onInput=${e => set('caption', e.target.value)}></textarea></label>
      <label class="field"><span>תאריך</span><input type="date" value=${v.item_date || ''} onInput=${e => set('item_date', e.target.value || null)} /></label>
      <label class="field"><span>צולם / הועלה ע״י</span><input value=${v.author} onInput=${e => set('author', e.target.value)} /></label>
    </div>
    ${busy && file && html`<p class="note info small">⏳ מעלה את הסרטון… זה יכול לקחת כמה דקות. לא לסגור את החלון.</p>`}
    <div class="form-actions sticky"><button class="btn primary" disabled=${busy || big && !v.video_url}>${busy ? 'מעלה…' : 'הוספת הסרטון'}</button><button type="button" class="btn" onClick=${closeModal}>ביטול</button></div>
  </form>`;
}
function uploadVideo() {
  if (!store.can('write')) { toast('אין לך הרשאה להוסיף', 'warn'); return; }
  openModal('הוספת סרטון לאלבום', html`<${VideoForm} />`, { wide: true, sticky: true });
}

// ---------- כתבה / טור ----------
function WritingForm({ row }) {
  const [v, setV] = useState(row ? { ...row } : { title: '', item_date: todayISO(), author: myName(), body: '' });
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k, x) => setV(o => ({ ...o, [k]: x }));
  async function submit(e) {
    e.preventDefault();
    if (!(v.title || '').trim() && !(v.body || '').trim() && !file) { toast('צריך לכתוב כותרת או טקסט, או לצרף קובץ', 'err'); return; }
    setBusy(true);
    try {
      const vals = { kind: 'writing', title: v.title?.trim() || null, item_date: v.item_date || null, author: v.author?.trim() || null, body: v.body || null };
      if (file && !row?.storage_path) {
        const id = row ? row.id : crypto.randomUUID();
        const ext = (file.name.match(/\.([a-z0-9]{1,5})$/i) || [, 'bin'])[1].toLowerCase();
        const path = `writings/${(vals.item_date || todayISO()).slice(0, 7)}/${id}.${ext}`;
        const { error } = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/octet-stream' });
        if (error) throw error;
        Object.assign(vals, { storage_path: path, file_name: file.name, mime_type: file.type || null, size_bytes: file.size, sha256: await sha256(file) });
        if (!row) vals.id = id;
      }
      await store.save('memories', vals, row || null);
      toast(row ? 'השינויים נשמרו' : 'הכתבה נוספה');
      closeModal();
    } catch (err) { toast('השמירה נכשלה: ' + errText(err), 'err'); }
    setBusy(false);
  }
  return html`<form class="record-form" onSubmit=${submit}>
    <div class="form-grid">
      <label class="field span2"><span>כותרת</span><input value=${v.title || ''} onInput=${e => set('title', e.target.value)} placeholder="למשל: מכתב לאבא לפני הטיפול הראשון" /></label>
      <label class="field"><span>תאריך</span><input type="date" value=${v.item_date || ''} onInput=${e => set('item_date', e.target.value || null)} /></label>
      <label class="field"><span>מי כתב</span><input value=${v.author || ''} onInput=${e => set('author', e.target.value)} /></label>
      <label class="field span2"><span>הטקסט</span><textarea rows="14" value=${v.body || ''} onInput=${e => set('body', e.target.value)} placeholder="אפשר להקליד או להדביק כאן את הכתבה, הטור או המכתב"></textarea></label>
      ${row?.storage_path ? html`<p class="muted small span2">מצורף: ${row.file_name}</p>`
        : html`<label class="field span2"><span>קובץ מצורף (לא חובה) – Word, PDF או תמונה של הכתבה</span><input type="file" accept=".pdf,.doc,.docx,.txt,.rtf,image/*" onChange=${e => setFile(e.target.files[0] || null)} /></label>`}
    </div>
    <div class="form-actions sticky"><button class="btn primary" disabled=${busy}>${busy ? 'שומר…' : 'שמירה'}</button><button type="button" class="btn" onClick=${closeModal}>ביטול</button></div>
  </form>`;
}
function newWriting() {
  if (!store.can('write')) { toast('אין לך הרשאה להוסיף', 'warn'); return; }
  openModal('כתבה, טור או מכתב', html`<${WritingForm} />`, { wide: true, sticky: true });
}
function uploadPhotos() {
  if (!store.can('write')) { toast('אין לך הרשאה להוסיף', 'warn'); return; }
  openModal('הוספת תמונות לאלבום', html`<${PhotoUploader} />`, { wide: true, sticky: true });
}
async function openFile(m, download = false) {
  const w = download ? null : window.open('', '_blank');
  try {
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(m.storage_path, 300, download ? { download: m.file_name || true } : undefined);
    if (error) throw error;
    if (w) w.location = data.signedUrl; else { const a = document.createElement('a'); a.href = data.signedUrl; a.click(); }
  } catch (e) { if (w) w.close(); toast('הפתיחה נכשלה: ' + errText(e), 'err'); }
}
const byLine = m => [fmtDate(m.item_date), m.author].filter(Boolean).join(' · ');
const editMemory = m => m.kind === 'writing'
  ? openModal('עריכת כתבה', html`<${WritingForm} row=${m} />`, { wide: true, sticky: true })
  : editRecord('memories', m, { hide: ['kind', 'body', 'title', ...(m.kind === 'video' && !m.storage_path ? [] : ['video_url'])], onSaved: r => offerEscorts([r || m]) });

// ---------- צפייה בתמונה בגודל מלא, עם מעבר לתמונה הבאה ----------
export function PhotoViewer({ list, start }) {
  const [i, setI] = useState(start);
  const sw = useRef(null);
  const swipeEnd = e => { // החלקה: שמאלה לקודמת, ימינה לבאה (כמו החצים)
    const s = sw.current; sw.current = null; if (!s || !e.changedTouches[0]) return;
    const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) setI(x => Math.max(0, Math.min(list.length - 1, x + (dx > 0 ? 1 : -1))));
  };
  const m = store.get('memories', list[i]) || {};
  const url = useUrls([m.storage_path, m.thumb_path]);
  useEffect(() => {
    const f = e => { if (e.key === 'ArrowLeft') setI(x => Math.min(list.length - 1, x + 1)); if (e.key === 'ArrowRight') setI(x => Math.max(0, x - 1)); };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  }, []);
  useEffect(() => { recordView(list[i]); }, [i]);
  const src = url(m.storage_path) || url(m.thumb_path);
  const isImg = !/heic|heif/i.test(m.mime_type || m.file_name || '');
  const media = m.kind === 'video'
    ? (m.storage_path ? (url(m.storage_path) ? html`<video key=${m.id} src=${url(m.storage_path)} poster=${url(m.thumb_path) || undefined} controls playsinline preload="metadata"></video>` : html`<div class="muted">טוען…</div>`)
      : html`<div class="note info">הסרטון שמור מחוץ לתיק.<br /><a class="btn primary" href=${m.video_url} target="_blank" rel="noopener">▶ פתיחת הסרטון</a></div>`)
    : isImg ? (src ? html`<img src=${src} alt=${m.caption || ''} />` : html`<div class="muted">טוען…</div>`)
    : html`<div class="note info">את הקובץ הזה (HEIC) הדפדפן לא יודע להציג. אפשר להוריד אותו ולפתוח בטלפון.</div>`;
  return html`<div class="viewer">
    <div class="viewer-img" onTouchStart=${e => { sw.current = e.touches.length === 1 && m.kind !== 'video' ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }} onTouchEnd=${swipeEnd}>
      ${media}
      ${i < list.length - 1 && html`<button class="viewer-nav next" aria-label="התמונה הבאה" onClick=${() => setI(i + 1)}>‹</button>`}
      ${i > 0 && html`<button class="viewer-nav prev" aria-label="התמונה הקודמת" onClick=${() => setI(i - 1)}>›</button>`}
    </div>
    ${m.caption && html`<p class="viewer-caption pre">${m.caption}</p>`}
    ${m.id && html`<${ReactionBar} id=${m.id} />`}
    <p class="muted small">${byLine(m)}${m.event_id ? html` · 🔗 <a href=${'#/timeline/' + m.event_id} onClick=${closeModal}>${refLabel('events', m.event_id)}</a>` : ''} · ${i + 1} מתוך ${list.length}</p>
    ${m.id && html`<${Comments} key=${'c' + m.id} id=${m.id} />`}
    <div class="form-actions">
      ${store.can('write') && html`<button class="btn small" onClick=${() => editMemory(m)}>✎ עריכת כיתוב ותאריך</button>`}
      ${m.storage_path && html`<button class="btn small" onClick=${() => openFile(m, true)}>⬇ הורדה</button>`}
      ${store.can('write') && html`<button class="btn small" onClick=${() => deleteRecord('memories', m, m.caption || (m.kind === 'video' ? 'הסרטון' : 'התמונה'))}>🗑 העברה לסל</button>`}
    </div>
  </div>`;
}
function WritingView({ m }) {
  useEffect(() => { recordView(m.id); }, [m.id]);
  return html`<article class="writing-full">
    <p class="muted">${byLine(m)}</p>
    ${m.body && html`<div class="writing-body pre">${m.body}</div>`}
    <${ReactionBar} id=${m.id} />
    ${m.storage_path && html`<p><button class="btn small" onClick=${() => openFile(m)}>📎 פתיחת הקובץ המצורף (${m.file_name})</button></p>`}
    <${Comments} id=${m.id} />
    <div class="form-actions">
      ${store.can('write') && html`<button class="btn small" onClick=${() => editMemory(m)}>✎ עריכה</button>`}
      ${store.can('write') && html`<button class="btn small" onClick=${() => deleteRecord('memories', m, m.title || 'הכתבה')}>🗑 העברה לסל</button>`}
    </div>
  </article>`;
}

const isHeic = m => /heic|heif/i.test(m.mime_type || m.file_name || '');
const isMedia = m => m.kind === 'photo' || m.kind === 'video';
const mediaTitle = m => m.caption ? m.caption.slice(0, 60) : m.kind === 'video' ? 'סרטון' : 'תמונה';
export const Thumb = ({ m, url }) => html`${url(m.thumb_path || (m.kind === 'photo' ? m.storage_path : null)) && !isHeic(m)
    ? html`<img src=${url(m.thumb_path || m.storage_path)} alt=${m.caption || ''} loading="lazy" />` : html`<span>${m.kind === 'video' ? '🎬' : '🖼️'}</span>`}
  ${m.kind === 'video' && html`<span class="play-badge">▶${m.duration_sec ? ' ' + fmtDur(m.duration_sec) : m.video_url && !m.storage_path ? ' קישור' : ''}</span>`}`;
export const thumbPaths = list => list.filter(isMedia).map(m => m.thumb_path || (m.kind === 'photo' ? m.storage_path : null)).filter(Boolean);

// ---------- פס תמונות קטנות (משמש גם במסכים אחרים: בני משפחה, בירור פרטים) ----------
export function PhotoStrip({ items }) {
  const photos = items.filter(isMedia);
  const ids = photos.map(m => m.id);
  const url = useUrls(thumbPaths(photos));
  if (!photos.length) return null;
  return html`<div class="photo-strip">${photos.map((m, i) => html`<button type="button" class="photo-strip-item" title=${[m.kind === 'video' ? 'סרטון' : '', fmtDate(m.item_date), m.caption].filter(Boolean).join(' · ')}
      onClick=${e => { e.stopPropagation(); openModal(mediaTitle(m), html`<${PhotoViewer} list=${ids} start=${i} />`, { wide: true }); }}>
      <${Thumb} m=${m} url=${url} /></button>`)}</div>`;
}

// ---------- המסך ----------
export function Album() {
  const s = useStore();
  const [kind, setKind] = useState('');
  const [q, setQ] = useState('');
  const [newestFirst, setNewestFirst] = useState(false);
  const all = s.rows('memories');
  const rows = all.filter(m => (!kind || m.kind === kind) && matches({ t: m.title, c: m.caption, a: m.author, b: m.body, d: fmtDate(m.item_date) }, q))
    .sort((a, b) => {
      if (!a.item_date !== !b.item_date) return a.item_date ? -1 : 1; // בלי תאריך — בסוף
      const c = (a.item_date || '').localeCompare(b.item_date || '') || a.created_at.localeCompare(b.created_at);
      return newestFirst ? -c : c;
    });
  const url = useUrls(thumbPaths(rows));
  const photoIds = rows.filter(isMedia).map(m => m.id);
  const groups = [];
  rows.forEach(m => {
    const k = m.item_date ? `${HEB_MONTHS[+m.item_date.slice(5, 7) - 1]} ${m.item_date.slice(0, 4)}` : 'ללא תאריך';
    const g = groups[groups.length - 1];
    if (g && g.k === k) g.items.push(m); else groups.push({ k, items: [m] });
  });
  const nPhotos = all.filter(m => m.kind === 'photo').length, nVideos = all.filter(m => m.kind === 'video').length, nWritings = all.length - nPhotos - nVideos;
  const used = all.reduce((n, m) => n + (m.size_bytes || 0), 0);

  return html`
  <${PageHead} title="אלבום וכתבים מהתקופה" sub=${`${nPhotos} תמונות · ${nVideos} סרטונים · ${nWritings} כתבות וטורים${used ? ` · האלבום תופס ${fmtSize(used)} (מתוך כ־1GB לכל התיק)` : ''}`}>
    ${s.can('write') && html`<button class="btn primary" onClick=${uploadPhotos}>🖼️ הוספת תמונות</button>
      <button class="btn" onClick=${uploadVideo}>🎬 הוספת סרטון</button>
      <button class="btn" onClick=${newWriting}>✍ כתבה / טור חדש</button>`}
  </${PageHead}>
  <div class="filters">
    <${Search} value=${q} onInput=${setQ} placeholder="חיפוש בכיתובים, בכתבות, בשם הכותב…" />
    <div class="seg">
      <button class=${!kind ? 'on' : ''} onClick=${() => setKind('')}>הכל</button>
      <button class=${kind === 'photo' ? 'on' : ''} onClick=${() => setKind('photo')}>🖼️ תמונות</button>
      <button class=${kind === 'video' ? 'on' : ''} onClick=${() => setKind('video')}>🎬 סרטונים</button>
      <button class=${kind === 'writing' ? 'on' : ''} onClick=${() => setKind('writing')}>✍ כתבות וטורים</button>
    </div>
    <button class="btn small" onClick=${() => setNewestFirst(!newestFirst)}>${newestFirst ? '⬇ מהחדש לישן' : '⬆ מהישן לחדש'}</button>
  </div>
  ${rows.length ? groups.map(g => html`<section class="album-group"><h2 class="sub">${g.k} <small class="muted">(${g.items.length})</small></h2>
    <div class="album-grid">${g.items.map(m => isMedia(m)
      ? html`<figure class="album-photo" onClick=${() => openModal(mediaTitle(m), html`<${PhotoViewer} list=${photoIds} start=${photoIds.indexOf(m.id)} />`, { wide: true })}>
          <div class="album-thumb"><${Thumb} m=${m} url=${url} /></div>
          <figcaption>${m.caption ? html`<span class="cap">${m.caption}</span>` : html`<span class="muted small">אין כיתוב</span>`}<small class="muted">${byLine(m)} <${ReactionCount} id=${m.id} /><${CommentCount} id=${m.id} /></small></figcaption>
        </figure>`
      : html`<article class="album-writing" onClick=${() => openModal(m.title || 'כתבה', html`<${WritingView} m=${m} />`, { wide: true })}>
          <span class="badge">✍ ${m.storage_path && !m.body ? 'קובץ מצורף' : 'כתבה'}</span>
          <h3>${m.title || 'ללא כותרת'}</h3>
          <small class="muted">${byLine(m)}</small>
          ${m.body && html`<p class="excerpt">${m.body.slice(0, 220)}${m.body.length > 220 ? '…' : ''}</p>`}
          <span class="link small">המשך קריאה ← <${ReactionCount} id=${m.id} /><${CommentCount} id=${m.id} /></span>
        </article>`)}</div></section>`)
    : html`<${Empty}>${all.length ? 'לא נמצא מה שחיפשת' : 'עדיין אין כאן כלום. אפשר להוסיף תמונות מהתקופה, ולכתוב או להדביק כתבות, טורים ומכתבים של בני המשפחה.'}</${Empty}>`}`;
}
