// צ'אט משפחתי: הודעות נשמרות במסד (family_chat), מתעדכנות בזמן אמת, ולכל משתמש נשמר מתי קרא לאחרונה (chat_reads).
import { html, useState, useEffect, useRef, useStore, store, sb, fmtDate, fmtTime, todayISO, toast, errText } from '../lib.js';
import { Avatar } from '../people.js';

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

const dayLabel = d => { const t = todayISO(); return d === t ? 'היום' : fmtDate(d); };
const isoDay = s => { const d = new Date(s); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const ASSISTANT_EMAIL = 'assistant@tik-refui.local'; // הודעות שהעוזר הממוחשב (Claude) כותב בצ'אט
const nameOf = e => e === ASSISTANT_EMAIL ? '🤖 Claude – העוזר הממוחשב' : (store.userName(e) || e.split('@')[0]);

// החלקה ימינה על הודעה = תגובה אליה, כמו בוואטסאפ. גלילה למעלה/למטה ננעלת ראשונה ולכן לא מופרעת.
const SWIPE = 56;
function swipeHandlers(ref, onReply) {
  const reset = () => { const s = ref.current; ref.current = null; if (s && s.el) { s.el.style.transition = 'transform .18s ease'; s.el.style.transform = ''; s.el.parentElement.classList.remove('swiping', 'ready'); } };
  return {
    start: e => { const t = e.touches[0]; ref.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, el: e.currentTarget, dir: null, dx: 0 } : null; },
    move: e => {
      const s = ref.current; if (!s) return;
      const dx = e.touches[0].clientX - s.x, dy = e.touches[0].clientY - s.y;
      if (!s.dir) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        s.dir = dx > 0 && dx > Math.abs(dy) * 1.4 ? 'x' : 'no';
        if (s.dir === 'x') { s.el.style.transition = 'none'; s.el.parentElement.classList.add('swiping'); }
      }
      if (s.dir !== 'x') return;
      s.dx = Math.max(0, Math.min(84, dx));
      s.el.style.transform = `translateX(${s.dx}px)`;
      const ready = s.dx >= SWIPE;
      if (ready && !s.ready && navigator.vibrate) navigator.vibrate(12);
      s.ready = ready; s.el.parentElement.classList.toggle('ready', ready);
    },
    end: () => { const ok = ref.current && ref.current.ready; reset(); if (ok) onReply(); },
    cancel: reset,
  };
}

export function Chat() {
  useStore();
  const c = useChat();
  const [text, setText] = useState('');
  const [reply, setReply] = useState(null);
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(null);
  const hold = useRef(null);
  const startHold = m => { clearTimeout(hold.current); hold.current = setTimeout(() => setPicker(m.id), 450); };
  const endHold = () => clearTimeout(hold.current);
  const swipe = useRef(null);
  const replyTo = m => { setReply(m); setPicker(null); inputRef.current && inputRef.current.focus(); };
  function jump(id) {
    const el = listRef.current && listRef.current.querySelector(`[data-mid="${id}"]`);
    if (!el) { toast('ההודעה המקורית נמחקה או ישנה מכדי להופיע כאן', 'warn'); return; }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  }
  const listRef = useRef(); const inputRef = useRef(); const sending = useRef(false);
  const firstUnread = useRef(c.lastRead);
  useEffect(() => { startChat(); }, []);
  useEffect(() => { const el = listRef.current; if (el) el.scrollTop = el.scrollHeight; if (c.msgs.length) markRead(); }, [c.msgs.length]);
  async function send(e) {
    e && e.preventDefault();
    const body = text.trim();
    if (!body) return;
    if (sending.current) return; // מונע שליחה כפולה (לחיצה כפולה / Enter + לחיצה)
    if (!navigator.onLine) { toast('אין חיבור לאינטרנט. ההודעה לא נשלחה', 'err'); return; }
    sending.current = true; setBusy(true);
    const { data, error } = await sb.from('family_chat').insert({ email: store.me.email, body, reply_to: reply ? reply.id : null }).select().single();
    sending.current = false; setBusy(false);
    if (error) { toast('ההודעה לא נשלחה: ' + errText(error), 'err'); return; }
    upsert(data); emit(); setText(''); setReply(null); inputRef.current && inputRef.current.focus();
  }
  async function remove(m) {
    if (!confirm('למחוק את ההודעה?')) return;
    const { error } = await sb.from('family_chat').update({ deleted_at: new Date().toISOString() }).eq('id', m.id);
    if (error) toast(errText(error), 'err'); else { chat.msgs = chat.msgs.filter(x => x.id !== m.id); emit(); }
  }
  let lastDay = '';
  const byId = id => c.msgs.find(m => m.id === id);
  const mark = firstUnread.current;
  let markShown = false;
  return html`<div class="chat">
    <header class="chat-head"><a href="#/dashboard" class="chat-back" aria-label="חזרה למסך הראשי">→</a><div><h1>💬 צ'אט משפחתי</h1>
      <small>${store.users.filter(u => u.active).map(u => u.display_name || u.email.split('@')[0]).join(' · ')}</small></div></header>
    <div class="chat-list" ref=${listRef}>
      ${!c.msgs.length && html`<p class="chat-empty">עדיין אין הודעות. אפשר לשאול כאן שאלה, וכל מי שיודע יענה.</p>`}
      ${c.msgs.map(m => {
        const day = isoDay(m.created_at);
        const sep = day !== lastDay ? (lastDay = day, html`<div class="chat-day"><span>${dayLabel(day)}</span></div>`) : null;
        const showNew = !markShown && mark && m.created_at > mark && m.email !== store.me.email ? (markShown = true) : false;
        const mine = m.email === store.me.email;
        const q = m.reply_to && byId(m.reply_to);
        const sw = swipeHandlers(swipe, () => replyTo(m));
        const rs = c.reacts.filter(r => r.message_id === m.id);
        const myR = rs.find(r => r.email === store.me.email);
        const groups = CHAT_EMOJIS.concat(rs.map(r => r.emoji).filter(e => !CHAT_EMOJIS.includes(e))).map(em => [em, rs.filter(r => r.emoji === em)]).filter(g => g[1].length);
        return html`${sep}${showNew && html`<div class="chat-new"><span>הודעות חדשות</span></div>`}
          <div key=${m.id} data-mid=${m.id} class=${'msg-row' + (mine ? ' mine' : '')}><${Avatar} email=${m.email} size=${32} /><i class="swipe-ic" aria-hidden="true">↩</i>
          <div class=${'msg ' + (mine ? 'mine' : '') + (picker === m.id ? ' picking' : '')} onContextMenu=${e => { e.preventDefault(); setPicker(m.id); }}
            onTouchStart=${e => { startHold(m); sw.start(e); }} onTouchEnd=${() => { endHold(); sw.end(); }} onTouchMove=${e => { endHold(); sw.move(e); }} onTouchCancel=${() => { endHold(); sw.cancel(); }}>
            ${!mine && html`<b class="msg-name">${nameOf(m.email)}</b>`}
            ${m.reply_to && html`<button type="button" class="msg-quote" onClick=${() => jump(m.reply_to)}>${q ? html`<b>${nameOf(q.email)}</b><span>${q.body.slice(0, 120)}</span>` : html`<span>הודעה שנמחקה או ישנה</span>`}</button>`}
            <div class="msg-body pre">${m.body}</div>
            <div class="msg-meta"><span>${fmtTime(m.created_at)}</span>
              <button class="msg-act" onClick=${() => replyTo(m)}>↩ תשובה</button>
              <button class="msg-act" aria-label="תגובה באימוג'י" onClick=${() => setPicker(picker === m.id ? null : m.id)}>😊+</button>
              ${mine && html`<button class="msg-act" onClick=${() => remove(m)}>מחיקה</button>`}</div>
            ${picker === m.id && html`<div class="emoji-pick" role="menu">${CHAT_EMOJIS.map(em => html`<button type="button" role="menuitem" class=${myR && myR.emoji === em ? 'on' : ''} onClick=${() => { react(m, em); setPicker(null); }}>${em}</button>`)}
              <button type="button" class="x" aria-label="סגירה" onClick=${() => setPicker(null)}>✕</button></div>`}
            ${rs.length > 0 && html`<div class="msg-reacts">${groups.map(([em, list]) => html`<button type="button" class=${'react-chip' + (list.some(r => r.email === store.me.email) ? ' on' : '')}
              title=${list.map(r => nameOf(r.email)).join(', ')} onClick=${() => react(m, em)}>${em}${list.length > 1 ? html` <span>${list.length}</span>` : ''}</button>`)}
              <small class="react-names">${rs.map(r => nameOf(r.email).replace(/^🤖 /, '')).join(', ')}</small></div>`}
          </div></div>`;
      })}
    </div>
    <form class="chat-input" onSubmit=${send}>
      ${reply && html`<div class="chat-replying"><span class="cr-text"><b>↩ תשובה ל${nameOf(reply.email)}</b><span>${reply.body.slice(0, 120)}</span></span><button type="button" class="icon-btn" onClick=${() => setReply(null)} aria-label="ביטול">✕</button></div>`}
      <div class="chat-row">
        <textarea ref=${inputRef} rows="1" value=${text} placeholder="כתבו הודעה או שאלה…" onInput=${e => { setText(e.target.value); e.target.style.height = 'auto'; e.target.style.height = Math.min(140, e.target.scrollHeight) + 'px'; }}
          onKeyDown=${e => { if (e.key === 'Enter' && !e.shiftKey && !/Android|iPhone/.test(navigator.userAgent)) { e.preventDefault(); send(); } }} aria-label="הודעה"></textarea>
        <button class="btn primary send" disabled=${busy || !text.trim()}>${busy ? '…' : 'שליחה'}</button>
      </div>
    </form>
  </div>`;
}
