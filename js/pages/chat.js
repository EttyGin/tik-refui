// צ'אט משפחתי: הודעות נשמרות במסד (family_chat), מתעדכנות בזמן אמת, ולכל משתמש נשמר מתי קרא לאחרונה (chat_reads).
import { html, useState, useEffect, useRef, useStore, store, sb, fmtDate, fmtTime, todayISO, toISODate, daysBetween, toast, errText, downloadBlob } from '../lib.js';
import { Avatar, hue, familyUrl, uploadFamilyImage, usePeople } from '../people.js';
import { openModal, confirmDialog } from '../components.js';

const chat = { msgs: [], reacts: [], lastRead: null, loaded: false, listeners: new Set(), ch: null };
export const CHAT_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const emit = () => chat.listeners.forEach(f => f());
export const _chatDebug = { chat, emit }; // לבדיקות בדף הבדיקה בלבד
const upsert = m => { const i = chat.msgs.findIndex(x => x.id === m.id); if (i >= 0) chat.msgs[i] = m; else chat.msgs.push(m); chat.msgs.sort((a, b) => a.created_at.localeCompare(b.created_at)); };

// חזרה לאתר (למשל מלחיצה על התראה): משלים הודעות שהגיעו כשהחיבור היה מושהה
async function refresh() {
  if (!store.me || !chat.loaded || document.visibilityState !== 'visible') return;
  const { data } = await sb.from('family_chat').select('*').is('deleted_at', null).order('created_at', { ascending: false }).limit(400);
  if (data) { chat.msgs = data.reverse(); emit(); }
  const r = await sb.from('chat_reactions').select('*');
  if (r.data) { chat.reacts = r.data; emit(); }
}
document.addEventListener('visibilitychange', refresh);
export async function startChat() {
  if (!store.me || chat.loaded) return;
  chat.loaded = true;
  const [{ data: msgs }, { data: reads }, { data: reacts }] = await Promise.all([
    sb.from('family_chat').select('*').is('deleted_at', null).order('created_at', { ascending: false }).limit(400),
    sb.from('chat_reads').select('*').maybeSingle(),
    sb.from('chat_reactions').select('*'),
  ]);
  chat.reacts = reacts || [];
  chat.msgs = (msgs || []).reverse();
  chat.lastRead = reads ? reads.last_read_at : null;
  emit();
  chat.ch = sb.channel('family-chat')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'family_chat' }, p => {
      if (p.eventType === 'DELETE') chat.msgs = chat.msgs.filter(m => m.id !== p.old.id);
      else if (p.new.deleted_at) chat.msgs = chat.msgs.filter(m => m.id !== p.new.id);
      else upsert(p.new);
      emit();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_reactions' }, p => {
      const old = p.eventType === 'DELETE' ? p.old : p.new;
      chat.reacts = chat.reacts.filter(r => !(r.message_id === old.message_id && r.email === old.email));
      if (p.eventType !== 'DELETE') chat.reacts.push(p.new);
      emit();
    }).subscribe();
}
// תגובת אימוג'י (כמו בווטסאפ): לכל אדם תגובה אחת להודעה; לחיצה על אותו אימוג'י מבטלת
async function react(m, emoji) {
  const me = store.me.email;
  const cur = chat.reacts.find(r => r.message_id === m.id && r.email === me);
  const prev = chat.reacts;
  chat.reacts = chat.reacts.filter(r => r !== cur);
  if (!cur || cur.emoji !== emoji) chat.reacts = [...chat.reacts, { message_id: m.id, email: me, emoji, created_at: new Date().toISOString() }];
  emit();
  const { error } = cur && cur.emoji === emoji
    ? await sb.from('chat_reactions').delete().match({ message_id: m.id, email: me })
    : await sb.from('chat_reactions').upsert({ message_id: m.id, email: me, emoji });
  if (error) { chat.reacts = prev; emit(); toast(errText(error), 'err'); }
}
export async function markRead() {
  const at = new Date().toISOString();
  chat.lastRead = at; emit();
  await sb.from('chat_reads').upsert({ email: store.me.email, last_read_at: at });
}
function useChat() {
  const [, setN] = useState(0);
  useEffect(() => { const f = () => setN(n => n + 1); chat.listeners.add(f); return () => chat.listeners.delete(f); }, []);
  return chat;
}
export function useUnread() {
  const c = useChat();
  if (!store.me) return 0;
  return c.msgs.filter(m => m.email !== store.me.email && (!c.lastRead || m.created_at > c.lastRead)).length;
}

const dayLabel = d => { const n = daysBetween(d, todayISO()); return n === 0 ? 'היום' : n === 1 ? 'אתמול' : fmtDate(d); };
const isoDay = s => toISODate(new Date(s));
export const ASSISTANT_EMAIL = 'assistant@tik-refui.local'; // הודעות שהעוזר הממוחשב (Claude) כותב בצ'אט
const nameOf = e => e === ASSISTANT_EMAIL ? 'Claude – העוזר הממוחשב' : (store.userName(e) || e.split('@')[0]);
const shortName = e => e === ASSISTANT_EMAIL ? 'Claude' : e === store.me.email ? 'אני' : nameOf(e);
export const PHOTO_BODY = '📷 תמונה'; // הטקסט של תמונה בלי כיתוב (כך היא נראית גם בהתראה)
const caption = m => m.image_path && m.body === PHOTO_BODY ? '' : m.body;

// החלקה ימינה על הודעה = תגובה אליה, כמו בוואטסאפ. גלילה למעלה/למטה ננעלת ראשונה ולכן לא מופרעת.
const SWIPE = 56;
let swipedAt = 0; // כדי שסוף ההחלקה לא ייחשב גם כנגיעה
function swipeHandlers(ref, onReply) {
  const reset = () => { const s = ref.current; ref.current = null; if (s && s.el) { s.el.style.transition = 'transform .18s ease'; s.el.style.transform = ''; s.el.closest('.msg-row').classList.remove('swiping', 'ready'); } };
  return {
    onTouchStart: e => { const t = e.touches[0]; ref.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, el: e.currentTarget, dir: null, dx: 0 } : null; },
    onTouchMove: e => {
      const s = ref.current; if (!s) return;
      const dx = e.touches[0].clientX - s.x, dy = e.touches[0].clientY - s.y;
      if (!s.dir) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        s.dir = dx > 0 && dx > Math.abs(dy) * 1.4 ? 'x' : 'no';
        if (s.dir === 'x') { s.el.style.transition = 'none'; s.el.closest('.msg-row').classList.add('swiping'); }
      }
      if (s.dir !== 'x') return;
      s.dx = Math.max(0, Math.min(84, dx));
      s.el.style.transform = `translateX(${s.dx}px)`;
      const ready = s.dx >= SWIPE;
      if (ready && !s.ready && navigator.vibrate) navigator.vibrate(12);
      s.ready = ready; s.el.closest('.msg-row').classList.toggle('ready', ready);
    },
    onTouchEnd: () => { const s = ref.current; if (s && s.dir === 'x') swipedAt = Date.now(); reset(); if (s && s.ready) onReply(); },
    onTouchCancel: reset,
  };
}

// ---------- תמונות: נשמרות באחסון הפרטי "family", בתיקייה chat ----------
async function uploadChatImage(file) {
  let w = null, h = null;
  try { const b = await createImageBitmap(file, { imageOrientation: 'from-image' }); w = b.width; h = b.height; b.close(); } catch { }
  const image_path = await uploadFamilyImage(file, 'chat', 2200);
  return { image_path, image_w: w, image_h: h };
}
// תמונה במסך מלא. כפתור "חזרה" של הטלפון סוגר את התמונה ולא יוצא מהצ'אט.
function FullImage({ m, onClose }) {
  usePeople();
  const [zoom, setZoom] = useState(false);
  const src = familyUrl(m.image_path);
  useEffect(() => {
    history.pushState({ photo: 1 }, '');
    const pop = () => onClose(); const key = e => { if (e.key === 'Escape') history.back(); };
    addEventListener('popstate', pop); addEventListener('keydown', key); document.body.classList.add('noscroll');
    return () => { removeEventListener('popstate', pop); removeEventListener('keydown', key); document.body.classList.remove('noscroll'); };
  }, []);
  async function save() {
    try { const { data, error } = await sb.storage.from('family').download(m.image_path); if (error) throw error; downloadBlob(data, `תמונה מהצאט ${fmtDate(m.created_at).replace(/\//g, '-')}.jpg`); }
    catch (e) { toast('ההורדה נכשלה: ' + errText(e), 'err'); }
  }
  return html`<div class="full-img" role="dialog" aria-modal="true" aria-label="תמונה במסך מלא">
    <div class="full-top"><button type="button" onClick=${() => history.back()} aria-label="סגירה">✕</button>
      <span><b>${nameOf(m.email)}</b><small>${dayLabel(isoDay(m.created_at))} ${fmtTime(m.created_at)}</small></span>
      <button type="button" onClick=${save} aria-label="הורדת התמונה">⬇</button></div>
    <div class=${'full-body' + (zoom ? ' zoom' : '')} onClick=${() => setZoom(!zoom)}>${src ? html`<img src=${src} alt=${caption(m) || 'תמונה'} />` : html`<p>טוען…</p>`}</div>
    ${caption(m) && html`<p class="full-cap pre">${caption(m)}</p>`}
  </div>`;
}
function ChatPhoto({ m, onOpen }) {
  const src = familyUrl(m.image_path);
  const ratio = m.image_w && m.image_h ? Math.max(.6, Math.min(2.4, m.image_w / m.image_h)) : 1;
  return html`<button type="button" class="msg-img" style=${`aspect-ratio:${ratio}`} aria-label="פתיחת התמונה במסך מלא" onClick=${onOpen}>${src ? html`<img src=${src} alt=${caption(m) || 'תמונה'} loading="lazy" />` : html`<i>🖼️</i>`}</button>`;
}

// ---------- נגיעה בהודעה: חלונית אימוג'ים ופעולות ----------
function Bubble({ pick, mine, myEmoji, onEmoji, onReply, onCopy, onDelete, onClose }) {
  const ref = useRef();
  useEffect(() => { // תמיד בתוך המסך: מעל ההודעה, ואם אין מקום – מתחתיה
    const el = ref.current, r = el.getBoundingClientRect(), a = pick.rect;
    const top = a.top - r.height - 8 > 64 ? a.top - r.height - 8 : Math.min(a.bottom + 8, innerHeight - r.height - 12);
    const left = mine ? a.left : a.right - r.width;
    el.style.top = Math.max(64, top) + 'px'; el.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, left)) + 'px'; el.style.visibility = 'visible';
    const key = e => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, []);
  return html`<div class="bub-scrim" onClick=${onClose}><div class="bub" ref=${ref} role="menu" aria-label="תגובה להודעה" onClick=${e => e.stopPropagation()}>
    <div class="bub-emojis">${CHAT_EMOJIS.map((em, i) => html`<button type="button" role="menuitem" style=${'--i:' + i} class=${myEmoji === em ? 'on' : ''} onClick=${() => onEmoji(em)}>${em}</button>`)}</div>
    <div class="bub-acts"><button type="button" onClick=${onReply}>↩ להשיב</button><button type="button" onClick=${onCopy}>העתקה</button>${mine && html`<button type="button" class="danger-text" onClick=${onDelete}>מחיקה</button>`}</div>
  </div></div>`;
}
const whoReacted = rs => openModal('מי הגיב', html`<ul class="people who-reacted">${rs.map(r => html`<li key=${r.email}><${Avatar} email=${r.email} size=${38} /><div><b>${nameOf(r.email)}</b></div><span>${r.emoji}</span></li>`)}</ul>`);

export function Chat() {
  useStore(); usePeople();
  const c = useChat();
  const [text, setText] = useState('');
  const [reply, setReply] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState(null); // { m, rect }
  const [full, setFull] = useState(null);
  const [files, setFiles] = useState([]); // [{ file, url }] תמונות שנבחרו ועוד לא נשלחו
  const swipe = useRef(null);
  const listRef = useRef(); const inputRef = useRef(); const sending = useRef(false);
  const firstUnread = useRef(c.lastRead);
  const replyTo = m => { setReply(m); setPick(null); inputRef.current && inputRef.current.focus(); };
  function jump(id) {
    const el = listRef.current && listRef.current.querySelector(`[data-mid="${id}"]`);
    if (!el) { toast('ההודעה המקורית נמחקה או ישנה מכדי להופיע כאן', 'warn'); return; }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  }
  useEffect(() => { startChat(); }, []);
  useEffect(() => { const el = listRef.current; if (el) el.scrollTop = el.scrollHeight; if (c.msgs.length) markRead(); }, [c.msgs.length]);
  function addFiles(list) {
    const ok = [...list].filter(f => f.type.startsWith('image/'));
    if (ok.length < list.length) toast('אפשר לצרף כאן רק תמונות', 'warn');
    if (ok.length) setFiles(x => [...x, ...ok.map(file => ({ file, url: URL.createObjectURL(file) }))].slice(0, 10));
    inputRef.current && inputRef.current.focus();
  }
  const dropFile = f => { URL.revokeObjectURL(f.url); setFiles(x => x.filter(y => y !== f)); };
  async function send(e) {
    e && e.preventDefault();
    const body = text.trim();
    if (!body && !files.length) return;
    if (sending.current) return; // מונע שליחה כפולה (לחיצה כפולה / Enter + לחיצה)
    if (!navigator.onLine) { toast('אין חיבור לאינטרנט. ההודעה לא נשלחה', 'err'); return; }
    sending.current = true; setBusy(true);
    try {
      const add = async row => {
        const { data, error } = await sb.from('family_chat').insert({ email: store.me.email, ...row }).select().single();
        if (error) throw error;
        upsert(data); emit();
      };
      const reply_to = reply ? reply.id : null;
      if (files.length) {
        for (let i = 0; i < files.length; i++) { // כל תמונה היא הודעה; הכיתוב והציטוט על הראשונה
          await add({ ...await uploadChatImage(files[i].file), body: (i === 0 && body) || PHOTO_BODY, reply_to: i === 0 ? reply_to : null });
          dropFile(files[i]);
          if (i === 0) { setText(''); setReply(null); }
        }
      } else await add({ body, reply_to });
      setText(''); setReply(null);
      if (inputRef.current) { inputRef.current.style.height = 'auto'; inputRef.current.focus(); }
    } catch (err) { toast('ההודעה לא נשלחה: ' + errText(err), 'err'); }
    sending.current = false; setBusy(false);
  }
  async function remove(m) {
    setPick(null);
    if (!await confirmDialog('מחיקת הודעה', 'למחוק את ההודעה מהצ\'אט?', 'מחיקה', true)) return;
    const { error } = await sb.from('family_chat').update({ deleted_at: new Date().toISOString() }).eq('id', m.id);
    if (error) toast(errText(error), 'err'); else { chat.msgs = chat.msgs.filter(x => x.id !== m.id); emit(); }
  }
  async function copy(m) { setPick(null); try { await navigator.clipboard.writeText(m.body); toast('ההודעה הועתקה'); } catch { toast('ההעתקה לא הצליחה', 'err'); } }
  function touch(e, m) { // נגיעה אחת בהודעה. לא כשמסמנים טקסט, לוחצים על כפתור או מסיימים החלקה
    if (e.target.closest('button, a') || Date.now() - swipedAt < 400 || String(getSelection()).trim()) return;
    setPick({ m, rect: e.currentTarget.getBoundingClientRect() });
  }
  let lastDay = '';
  const byId = id => c.msgs.find(m => m.id === id);
  const mark = firstUnread.current;
  let markShown = false, prev = null;
  return html`<div class="chat" onDragOver=${e => e.preventDefault()} onDrop=${e => { e.preventDefault(); if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); }}>
    <header class="chat-head"><a href="#/dashboard" class="chat-back" aria-label="חזרה למסך הראשי">→</a><div><h1>צ'אט משפחתי</h1>
      <small>${store.users.filter(u => u.active).map(u => u.display_name || u.email.split('@')[0]).join(', ')}</small></div></header>
    <div class="chat-list" ref=${listRef}>
      ${!c.msgs.length && html`<p class="chat-empty">עדיין אין הודעות. אפשר לשאול כאן שאלה, וכל מי שיודע יענה.</p>`}
      ${c.msgs.map(m => {
        const day = isoDay(m.created_at);
        const sep = day !== lastDay ? (lastDay = day, html`<div class="chat-day"><span>${dayLabel(day)}</span></div>`) : null;
        const showNew = !markShown && mark && m.created_at > mark && m.email !== store.me.email ? (markShown = true) : false;
        const mine = m.email === store.me.email;
        const same = !sep && !showNew && prev && prev.email === m.email; prev = m;
        const q = m.reply_to && byId(m.reply_to);
        const rs = c.reacts.filter(r => r.message_id === m.id);
        const groups = [...new Set(rs.map(r => r.emoji))].map(em => [em, rs.filter(r => r.emoji === em)]);
        const cap = caption(m);
        return html`${sep}${showNew && html`<div class="chat-new"><span>הודעות חדשות</span></div>`}
          <div key=${m.id} data-mid=${m.id} class=${'msg-row' + (mine ? ' mine' : '') + (same ? ' same' : '')} style=${'--h:' + hue(m.email)}>
          ${!mine && html`<${Avatar} email=${m.email} size=${32} />`}<i class="swipe-ic" aria-hidden="true">↩</i>
          <div class="msg-wrap" ...${swipeHandlers(swipe, () => replyTo(m))}>
            <div class=${'msg' + (mine ? ' mine' : '') + (m.image_path ? ' has-img' : '') + (pick && pick.m.id === m.id ? ' picking' : '')} tabindex="0" aria-haspopup="menu"
              onClick=${e => touch(e, m)} onKeyDown=${e => { if (e.key === 'Enter' && e.target === e.currentTarget) touch(e, m); }} onContextMenu=${e => { if (!String(getSelection()).trim()) { e.preventDefault(); touch(e, m); } }}>
              ${!mine && html`<b class="msg-name">${nameOf(m.email)}</b>`}
              ${m.reply_to && html`<button type="button" class="msg-quote" style=${q ? '--h:' + hue(q.email) : ''} onClick=${() => jump(m.reply_to)}>${q ? html`<span class="mq-t"><b>${shortName(q.email)}</b><span>${q.body.slice(0, 120)}</span></span>${q.image_path && familyUrl(q.image_path) && html`<img src=${familyUrl(q.image_path)} alt="" />`}` : html`<span>הודעה שנמחקה או ישנה</span>`}</button>`}
              ${m.image_path && html`<${ChatPhoto} m=${m} onOpen=${() => { if (Date.now() - swipedAt > 400) setFull(m); }} />`}
              <div class="msg-foot">${cap && html`<span class="msg-body">${cap}</span>`}<time class="msg-time">${fmtTime(m.created_at)}</time></div>
            </div>
            ${rs.length > 0 && html`<button type="button" class="msg-reacts" aria-label=${'הגיבו: ' + rs.map(r => shortName(r.email) + ' ' + r.emoji).join(', ')} onClick=${() => whoReacted(rs)}>
              ${groups.map(([em, list]) => html`<span class="react-chip">${em} <small>${list.slice(0, 2).map(r => shortName(r.email)).join(', ')}${list.length > 2 ? ` +${list.length - 2}` : ''}</small></span>`)}</button>`}
          </div></div>`;
      })}
    </div>
    <form class="chat-input" onSubmit=${send}>
      ${reply && html`<div class="chat-replying"><span class="cr-text"><b>${nameOf(reply.email)}</b><span>${reply.body.slice(0, 120)}</span></span><button type="button" class="icon-btn" onClick=${() => setReply(null)} aria-label="ביטול">✕</button></div>`}
      ${files.length > 0 && html`<div class="chat-files">${files.map(f => html`<span key=${f.url}><img src=${f.url} alt="תמונה שנבחרה" />${!busy && html`<button type="button" aria-label="הסרת התמונה" onClick=${() => dropFile(f)}>✕</button>`}</span>`)}</div>`}
      <div class="chat-row">
        <label class="chat-attach" aria-label="צירוף תמונה או צילום מסך"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l1.6-2.5h6.8L17 8h3a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.3" r="3.6"/></svg>
          <input type="file" accept="image/*" multiple class="sr-only" disabled=${busy} onChange=${e => { addFiles(e.target.files); e.target.value = ''; }} /></label>
        <textarea ref=${inputRef} rows="1" value=${text} maxlength="4000" placeholder=${files.length ? 'כיתוב לתמונה (לא חובה)' : 'הודעה'} onInput=${e => { setText(e.target.value); e.target.style.height = 'auto'; e.target.style.height = Math.min(140, e.target.scrollHeight) + 'px'; }}
          onPaste=${e => { const im = [...(e.clipboardData ? e.clipboardData.files : [])].filter(f => f.type.startsWith('image/')); if (im.length) { e.preventDefault(); addFiles(im); } }}
          onKeyDown=${e => { if (e.key === 'Enter' && !e.shiftKey && !/Android|iPhone/.test(navigator.userAgent)) { e.preventDefault(); send(); } }} aria-label="הודעה"></textarea>
        <button class="chat-send" aria-label="שליחה" disabled=${busy || (!text.trim() && !files.length)}>${busy ? html`<i class="spin"></i>` : html`<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M21 3.5 3.3 10.6c-.8.3-.8 1.4 0 1.7l6 2.1 2.2 6.1c.3.8 1.4.8 1.7 0z"/></svg>`}</button>
      </div>
    </form>
    ${pick && html`<${Bubble} key=${pick.m.id} pick=${pick} mine=${pick.m.email === store.me.email} myEmoji=${(c.reacts.find(r => r.message_id === pick.m.id && r.email === store.me.email) || {}).emoji}
      onEmoji=${em => { react(pick.m, em); setPick(null); }} onReply=${() => replyTo(pick.m)} onCopy=${() => copy(pick.m)} onDelete=${() => remove(pick.m)} onClose=${() => setPick(null)} />`}
    ${full && html`<${FullImage} m=${full} onClose=${() => setFull(null)} />`}
  </div>`;
}
