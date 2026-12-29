// בני המשפחה: תמונות פרופיל (user_avatars) + מי מחובר ונראה לאחרונה (user_presence).
// התמונות עצמן באחסון הפרטי "family" (גם תמונות של פתקים נעוצים).
import { html, useState, useEffect, store, sb, fmtDate, toast, errText } from './lib.js';
import { openModal, closeModal } from './components.js';
import { OWNER_EMAIL } from './config.js';

const BUCKET = 'family';
const st = { avatars: new Map(), presence: new Map(), offset: 0, started: false, listeners: new Set() };
const emit = () => st.listeners.forEach(f => f());
export const _peopleDebug = { st, emit }; // לדף הבדיקה בלבד
export function usePeople() {
  const [, setN] = useState(0);
  useEffect(() => { const f = () => setN(n => n + 1); st.listeners.add(f); return () => st.listeners.delete(f); }, []);
  return st;
}

// ---------- קבצים באחסון המשפחתי ----------
const urls = new Map(); // path -> { url, exp }
let wanted = new Set(), timer = null;
export function familyUrl(path) {
  if (!path) return null;
  const c = urls.get(path);
  if (c && c.exp > Date.now()) return c.url;
  wanted.add(path);
  if (!timer) timer = setTimeout(async () => {
    const list = [...wanted]; wanted = new Set();
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrls(list, 12 * 3600);
    timer = null;
    // קובץ שלא נמצא נשמר כריק לדקה, כדי לא לבקש אותו שוב ושוב
    const got = new Map((error ? [] : data).filter(d => d.signedUrl).map(d => [d.path, d.signedUrl]));
    if (error) console.warn(error);
    list.forEach(p => urls.set(p, got.has(p) ? { url: got.get(p), exp: Date.now() + 11 * 3600e3 } : { url: null, exp: Date.now() + 60e3 }));
    emit();
  }, 30);
  return c ? c.url : null;
}
export async function shrinkImage(file, side, square = false) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { throw new Error('אי אפשר לפתוח את התמונה הזו. נסו תמונה אחרת (JPG או PNG)'); }
  const cut = square ? Math.min(bmp.width, bmp.height) : 0;
  const sw = cut || bmp.width, sh = cut || bmp.height;
  const k = Math.min(1, side / Math.max(sw, sh));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 3, sw, sh, 0, 0, c.width, c.height); // בתמונה לאורך: קצת מעל האמצע, איפה שהפנים
  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('עיבוד התמונה נכשל')), 'image/jpeg', 0.86));
}
export async function uploadFamilyImage(file, folder, side, square) {
  if (!navigator.onLine) throw new Error('אין חיבור לאינטרנט');
  const blob = await shrinkImage(file, side, square);
  const path = `${folder}/${crypto.randomUUID()}.jpg`;
  const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg' });
  if (error) throw error;
  urls.set(path, { url: URL.createObjectURL(blob), exp: Date.now() + 11 * 3600e3 });
  return path;
}

// ---------- תמונת פרופיל ----------
const HUES = [212, 152, 268, 28, 340, 188, 48, 300];
export const hue = e => HUES[[...(e || '')].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % HUES.length];
export function Avatar({ email, size = 32 }) {
  usePeople();
  const a = st.avatars.get(email);
  const src = a && familyUrl(a.path);
  const name = store.userName(email) || '';
  const style = `--s:${size}px;--h:${hue(email)}`;
  if (email === 'assistant@tik-refui.local') return html`<span class="av bot" style=${style} aria-hidden="true">🤖</span>`;
  return src ? html`<span class="av" style=${style}><img src=${src} alt="" /></span>`
    : html`<span class="av" style=${style} aria-hidden="true">${(name.trim()[0] || '?')}</span>`;
}
export const avatarOf = email => st.avatars.get(email) || null;
// בעל המערכת יכול לקבוע תמונה רק למי שלא העלה בעצמו (נאכף גם במסד הנתונים)
export const canSetAvatar = email => {
  const me = store.me && store.me.email; const a = st.avatars.get(email);
  return email === me || (me === OWNER_EMAIL && (!a || a.set_by !== email));
};
export async function setAvatar(email, file) {
  const path = await uploadFamilyImage(file, 'avatars', 360, true);
  const { data, error } = await sb.from('user_avatars').upsert({ email, path, set_by: store.me.email, updated_at: new Date().toISOString() }).select().single();
  if (error) throw error;
  st.avatars.set(email, data); emit();
}
export async function removeAvatar(email) {
  const { error } = await sb.from('user_avatars').delete().eq('email', email);
  if (error) throw error;
  st.avatars.delete(email); emit();
}

// ---------- מי מחובר ----------
const BEAT = 60e3, IDLE = 5 * 60e3, ONLINE = 3 * 60e3;
let lastInput = Date.now(), lastBeat = 0;
const now = () => Date.now() + st.offset; // לפי שעון השרת
export const isOnline = email => {
  if (store.me && email === store.me.email) return true;
  const p = st.presence.get(email);
  return !!p && p.state === 'online' && now() - new Date(p.last_active_at).getTime() < ONLINE;
};
export function lastSeen(email) {
  if (isOnline(email)) return 'מחובר';
  const p = st.presence.get(email);
  if (!p) return 'עדיין לא נראה כאן';
  const min = Math.max(1, Math.round((now() - new Date(p.last_active_at).getTime()) / 60e3));
  if (min < 60) return 'נראה לאחרונה לפני ' + (min === 1 ? 'דקה' : `${min} דקות`);
  const h = Math.round(min / 60);
  if (h < 24) return 'נראה לאחרונה לפני ' + (h === 1 ? 'שעה' : h === 2 ? 'שעתיים' : `${h} שעות`);
  const d = Math.round(h / 24);
  return d < 7 ? 'נראה לאחרונה לפני ' + (d === 1 ? 'יום' : d === 2 ? 'יומיים' : `${d} ימים`) : 'נראה לאחרונה ב־' + fmtDate(p.last_active_at);
}
async function beat() {
  if (!store.me || !navigator.onLine || document.visibilityState !== 'visible' || Date.now() - lastInput > IDLE) return;
  if (Date.now() - lastBeat < 20e3) return;
  lastBeat = Date.now();
  const { data } = await sb.from('user_presence').upsert({ email: store.me.email, state: 'online' }).select().maybeSingle();
  if (data) { st.offset = new Date(data.last_active_at).getTime() - Date.now(); st.presence.set(data.email, data); emit(); }
}
export async function goOffline() {
  if (store.me) await sb.from('user_presence').update({ state: 'offline' }).eq('email', store.me.email).then(() => { }, () => { });
}
async function load() {
  const [a, p] = await Promise.all([sb.from('user_avatars').select('*'), sb.from('user_presence').select('*')]);
  if (a.data) st.avatars = new Map(a.data.map(r => [r.email, r]));
  if (p.data) st.presence = new Map(p.data.map(r => [r.email, r]));
  emit();
}
export async function startPeople() {
  if (!store.me || st.started) return;
  st.started = true;
  await load(); beat();
  const on = map => p => { if (p.eventType === 'DELETE') st[map].delete(p.old.email); else st[map].set(p.new.email, p.new); emit(); };
  sb.channel('family-people')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'user_avatars' }, on('avatars'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'user_presence' }, on('presence')).subscribe();
  const active = () => { const was = Date.now() - lastInput; lastInput = Date.now(); if (was > IDLE) beat(); };
  ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(ev => addEventListener(ev, active, { passive: true, capture: true }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { lastInput = Date.now(); load().then(beat); } });
  setInterval(beat, BEAT);
  setInterval(emit, 30e3); // מי שהפסיק לפעול יוצא מהרשימה בלי לחכות לאירוע
}

const activeUsers = () => store.users.filter(u => u.active);
function PeopleList() {
  usePeople();
  const me = store.me.email;
  const list = activeUsers().sort((a, b) => isOnline(b.email) - isOnline(a.email)
    || (st.presence.get(b.email)?.last_active_at || '').localeCompare(st.presence.get(a.email)?.last_active_at || ''));
  return html`<div class="sheet"><ul class="people">${list.map(u => html`<li key=${u.email} class=${isOnline(u.email) ? 'on' : ''}>
      <${Avatar} email=${u.email} size=${42} /><div><b>${store.userName(u.email)}${u.email === me ? ' (אני)' : ''}</b><small>${lastSeen(u.email)}</small></div></li>`)}</ul>
    <div class="form-actions"><a class="btn" href="#/me" onClick=${closeModal}>האזור האישי שלי ←</a></div></div>`;
}
export function PresencePill() {
  usePeople();
  const me = store.me.email;
  const on = activeUsers().map(u => u.email).filter(isOnline).sort((a, b) => (a === me) - (b === me));
  const names = on.map(e => e === me ? 'אני' : store.userName(e));
  const max = 3;
  return html`<button type="button" class="presence" title=${'מחוברים: ' + names.join(', ')} aria-label=${`מחוברים כרגע: ${names.join(', ')}. לחיצה מציגה מי נראה לאחרונה`}
    onClick=${() => openModal('👋 מי כאן', html`<${PeopleList} />`)}>
    <i class="dot"></i><span class="pres-names">מחוברים: ${names.join(', ')}</span>
    <span class="pres-avs">${on.slice(0, max).map(e => html`<${Avatar} key=${e} email=${e} size=${22} />`)}${on.length > max && html`<small>+${on.length - max}</small>`}</span></button>`;
}

// כפתור בחירת תמונה שמשמש את האזור האישי ואת הפתקים
export function ImageButton({ onFile, children, cls = 'btn' }) {
  const [busy, setBusy] = useState(false);
  return html`<label class=${cls + (busy ? ' busy' : '')}>${busy ? 'מעלה…' : children}
    <input type="file" accept="image/*" class="sr-only" disabled=${busy} onChange=${async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      setBusy(true); try { await onFile(f); } catch (err) { toast(errText(err), 'err'); } setBusy(false);
    }} /></label>`;
}
