// לייקים (👍 ❤️ 🙏) על תמונות, סרטונים וכתבות באלבום, ורישום צפיות.
// הלייקים גלויים לכולם; את הצפיות כל אחד רק רושם — לקרוא אותן יכול רק בעל המערכת (מוגן במסד: memory_views).
import { html, useState, useEffect, store, sb, toast, errText } from './lib.js';

export const REACTIONS = [['like', '👍', 'אהבתי'], ['heart', '❤️', 'מרגש'], ['pray', '🙏', 'תודה']];

const st = { rows: [], loaded: false, listeners: new Set() };
const emit = () => st.listeners.forEach(f => f());

export async function startReactions() {
  if (!store.me || st.loaded) return;
  st.loaded = true;
  const { data } = await sb.from('memory_reactions').select('*');
  st.rows = data || []; emit();
  sb.channel('memory-reactions').on('postgres_changes', { event: '*', schema: 'public', table: 'memory_reactions' }, p => {
    const same = (a, b) => a.memory_id === b.memory_id && a.email === b.email && a.kind === b.kind;
    if (p.eventType === 'DELETE') st.rows = st.rows.filter(r => !same(r, p.old));
    else if (!st.rows.some(r => same(r, p.new))) st.rows = [...st.rows, p.new];
    emit();
  }).subscribe();
}
export function useReactions() {
  const [, setN] = useState(0);
  useEffect(() => { startReactions(); const f = () => setN(n => n + 1); st.listeners.add(f); return () => st.listeners.delete(f); }, []);
  return st.rows;
}
const nameOf = e => store.userName(e) || e.split('@')[0];

async function toggle(memoryId, kind) {
  const me = store.me.email;
  const mine = st.rows.find(r => r.memory_id === memoryId && r.email === me && r.kind === kind);
  if (mine) {
    st.rows = st.rows.filter(r => r !== mine); emit();
    const { error } = await sb.from('memory_reactions').delete().match({ memory_id: memoryId, email: me, kind });
    if (error) { st.rows = [...st.rows, mine]; emit(); toast(errText(error), 'err'); }
  } else {
    const row = { memory_id: memoryId, email: me, kind, created_at: new Date().toISOString() };
    st.rows = [...st.rows, row]; emit();
    const { error } = await sb.from('memory_reactions').insert({ memory_id: memoryId, email: me, kind });
    if (error && error.code !== '23505') { st.rows = st.rows.filter(r => r !== row); emit(); toast(errText(error), 'err'); }
  }
}

// שורת כפתורים בתצוגה המלאה של פריט
export function ReactionBar({ id }) {
  const rows = useReactions().filter(r => r.memory_id === id);
  if (!store.me) return null;
  const who = rows.map(r => r.email).filter((e, i, a) => a.indexOf(e) === i);
  return html`<div class="react-bar">
    ${REACTIONS.map(([k, ic, l]) => {
      const rs = rows.filter(r => r.kind === k);
      const mine = rs.some(r => r.email === store.me.email);
      return html`<button type="button" class=${'react-btn' + (mine ? ' on' : '')} aria-pressed=${mine}
        title=${rs.length ? l + ': ' + rs.map(r => nameOf(r.email)).join(', ') : l}
        onClick=${e => { e.stopPropagation(); toggle(id, k); }}>${ic} <span>${rs.length || l}</span></button>`;
    })}
    ${who.length > 0 && html`<small class="react-who">${REACTIONS.filter(([k]) => rows.some(r => r.kind === k)).map(([k, ic]) => ic + ' ' + rows.filter(r => r.kind === k).map(r => nameOf(r.email)).join(', ')).join(' · ')}</small>`}
  </div>`;
}
// סיכום קטן על כרטיס באלבום
export function ReactionCount({ id }) {
  const rows = useReactions().filter(r => r.memory_id === id);
  if (!rows.length) return null;
  return html`<span class="react-count">${REACTIONS.filter(([k]) => rows.some(r => r.kind === k)).map(([k, ic]) => `${ic}${rows.filter(r => r.kind === k).length}`).join(' ')}</span>`;
}

// רישום צפייה: פעם אחת לכל פריט בכל 30 דקות (באותו מכשיר)
const seen = new Map();
export function recordView(memoryId) {
  if (!memoryId || !store.me || !navigator.onLine) return;
  const now = Date.now();
  if (seen.get(memoryId) > now - 30 * 60000) return;
  seen.set(memoryId, now);
  sb.from('memory_views').insert({ memory_id: memoryId, email: store.me.email }).then(({ error }) => { if (error) seen.delete(memoryId); });
}
