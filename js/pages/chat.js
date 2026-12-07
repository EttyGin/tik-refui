// צ'אט משפחתי: הודעות נשמרות במסד (family_chat), מתעדכנות בזמן אמת, ולכל משתמש נשמר מתי קרא לאחרונה (chat_reads).
import { html, useState, useEffect, useRef, useStore, store, sb, fmtDate, fmtTime, todayISO, toast, errText } from '../lib.js';

const chat = { msgs: [], lastRead: null, loaded: false, listeners: new Set(), ch: null };
const emit = () => chat.listeners.forEach(f => f());
export const _chatDebug = { chat, emit }; // לבדיקות בדף הבדיקה בלבד
const upsert = m => { const i = chat.msgs.findIndex(x => x.id === m.id); if (i >= 0) chat.msgs[i] = m; else chat.msgs.push(m); chat.msgs.sort((a, b) => a.created_at.localeCompare(b.created_at)); };

export async function startChat() {
  if (!store.me || chat.loaded) return;
  chat.loaded = true;
  const [{ data: msgs }, { data: reads }] = await Promise.all([
    sb.from('family_chat').select('*').is('deleted_at', null).order('created_at', { ascending: false }).limit(400),
    sb.from('chat_reads').select('*').maybeSingle(),
  ]);
  chat.msgs = (msgs || []).reverse();
  chat.lastRead = reads ? reads.last_read_at : null;
  emit();
  chat.ch = sb.channel('family-chat')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'family_chat' }, p => {
      if (p.eventType === 'DELETE') chat.msgs = chat.msgs.filter(m => m.id !== p.old.id);
      else if (p.new.deleted_at) chat.msgs = chat.msgs.filter(m => m.id !== p.new.id);
      else upsert(p.new);
      emit();
    }).subscribe();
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

export function Chat() {
  useStore();
  const c = useChat();
  const [text, setText] = useState('');
  const [reply, setReply] = useState(null);
  const [busy, setBusy] = useState(false);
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
        return html`${sep}${showNew && html`<div class="chat-new"><span>הודעות חדשות</span></div>`}
          <div class=${'msg ' + (mine ? 'mine' : '')}>
            ${!mine && html`<b class="msg-name">${nameOf(m.email)}</b>`}
            ${q && html`<div class="msg-quote"><b>${nameOf(q.email)}:</b> ${q.body.slice(0, 120)}</div>`}
            <div class="msg-body pre">${m.body}</div>
            <div class="msg-meta"><span>${fmtTime(m.created_at)}</span>
              <button class="msg-act" onClick=${() => { setReply(m); inputRef.current && inputRef.current.focus(); }}>↩ תשובה</button>
              ${mine && html`<button class="msg-act" onClick=${() => remove(m)}>מחיקה</button>`}</div>
          </div>`;
      })}
    </div>
    <form class="chat-input" onSubmit=${send}>
      ${reply && html`<div class="chat-replying">↩ תשובה ל${nameOf(reply.email)}: ${reply.body.slice(0, 80)} <button type="button" class="icon-btn" onClick=${() => setReply(null)} aria-label="ביטול">✕</button></div>`}
      <div class="chat-row">
        <textarea ref=${inputRef} rows="1" value=${text} placeholder="כתבו הודעה או שאלה…" onInput=${e => { setText(e.target.value); e.target.style.height = 'auto'; e.target.style.height = Math.min(140, e.target.scrollHeight) + 'px'; }}
          onKeyDown=${e => { if (e.key === 'Enter' && !e.shiftKey && !/Android|iPhone/.test(navigator.userAgent)) { e.preventDefault(); send(); } }} aria-label="הודעה"></textarea>
        <button class="btn primary send" disabled=${busy || !text.trim()}>${busy ? '…' : 'שליחה'}</button>
      </div>
    </form>
  </div>`;
}
