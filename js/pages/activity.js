// "פעילות משתמשים": מי נכנס למערכת, כמה פעמים ומתי, ומה כל אחד העלה.
// המסך מוצג רק לבעל המערכת, ויומן הכניסות עצמו מוגן במסד הנתונים (רק is_owner יכול לקרוא).
import { html, useState, useEffect, useStore, store, sb, fmtDate, fmtDateTime, errText } from '../lib.js';
import { PageHead, Empty } from '../components.js';
import { ROLES, label } from '../schema.js';
import { OWNER_EMAIL } from '../config.js';
import { DocChip } from './documents.js';
import { PhotoStrip } from './album.js';
import { useReactions, REACTIONS } from '../reactions.js';

const KINDS = [
  ['documents', 'מסמכים', '📁', r => r.doc_date, r => html`<${DocChip} d=${r} small />`],
  ['photo', 'תמונות', '🖼️', r => r.item_date, null],
  ['video', 'סרטונים', '🎬', r => r.item_date, null],
  ['writing', 'כתבות', '✍', r => r.item_date, r => html`<a href="#/album">${r.title || 'כתבה'}</a>`],
  ['events', 'אירועים בציר הזמן', '📜', r => r.event_date, r => html`<a href=${'#/timeline/' + r.id}>${r.title}</a>`],
  ['tasks', 'משימות', '📅', r => r.due_date || (r.start_at || '').slice(0, 10), r => html`<a href="#/calendar/tasks">${r.title}</a>`],
  ['daily_logs', 'דיווחי מצב', '📝', r => r.log_date, r => html`<a href="#/dailylog">${[r.feeling, r.symptoms].filter(Boolean).join(' · ') || 'דיווח'}</a>`],
  ['side_effects', 'תופעות לוואי', '⚠️', r => r.report_date, r => html`<a href="#/medications">${(r.description || '').slice(0, 60)}</a>`],
];
const rowsOf = k => ['photo', 'video', 'writing'].includes(k) ? store.rows('memories').filter(m => m.kind === k) : store.rows(k);
const memIcon = m => m.kind === 'photo' ? '🖼️' : m.kind === 'video' ? '🎬' : '✍';
const memTitle = m => (m.kind === 'writing' ? m.title : m.caption) || (m.kind === 'photo' ? 'תמונה' : m.kind === 'video' ? 'סרטון' : 'כתבה') + (m.item_date ? ' מ־' + fmtDate(m.item_date) : '');
// סיכום צפיות לפי פריט: [{ m, n, last }]
function viewItems(views) {
  const by = new Map();
  views.forEach(v => { const x = by.get(v.memory_id) || { n: 0, last: v.at }; x.n++; if (v.at > x.last) x.last = v.at; by.set(v.memory_id, x); });
  return [...by].map(([id, x]) => ({ m: store.get('memories', id), ...x })).filter(x => x.m).sort((a, b) => b.n - a.n || b.last.localeCompare(a.last));
}
const ViewList = ({ items }) => html`<ol class="answer-list">${items.slice(0, 150).map(x => html`<li><b class="ed-date">${x.n}×</b><div class="ed-body">${memIcon(x.m)} ${memTitle(x.m).slice(0, 70)} <small class="muted">· אחרונה: ${fmtDateTime(x.last)}</small></div></li>`)}</ol>`;
const ago = iso => { const d = (Date.now() - new Date(iso)) / 86400000; return d < 1 ? 'היום' : d < 2 ? 'אתמול' : `לפני ${Math.floor(d)} ימים`; };

function Uploads({ email }) {
  const groups = KINDS.map(([k, l, i, date, node]) => ({ k, l, i, date, node, rows: rowsOf(k).filter(r => (r.created_by || '').toLowerCase() === email).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')) })).filter(g => g.rows.length);
  if (!groups.length) return html`<p class="muted small">לא העלה עדיין חומרים.</p>`;
  return html`${groups.map(g => html`<details class="act-group"><summary>${g.i} ${g.l}: <b>${g.rows.length}</b> <small class="muted">· האחרון הועלה ${fmtDate(g.rows[0].created_at)}</small></summary>
    ${['photo', 'video'].includes(g.k) ? html`<${PhotoStrip} items=${g.rows} />`
      : html`<ol class="answer-list">${g.rows.slice(0, 100).map(r => html`<li><b class="ed-date">${fmtDate(r.created_at)}</b><div class="ed-body">${g.node(r)}${g.date(r) && g.date(r) !== (r.created_at || '').slice(0, 10) ? html`<small class="muted">תאריך הפריט: ${fmtDate(g.date(r))}</small>` : ''}</div></li>`)}</ol>`}
  </details>`)}`;
}

export function Activity() {
  const s = useStore();
  const [logins, setLogins] = useState(null);
  const [auth, setAuth] = useState([]);
  const [err, setErr] = useState('');
  const [views, setViews] = useState(null);
  const reacts = useReactions();
  useEffect(() => {
    (async () => {
      const { data, error } = await sb.from('login_log').select('*').order('at', { ascending: false }).limit(5000);
      if (error) { setErr(errText(error)); setLogins([]); } else setLogins(data);
      const r = await sb.rpc('owner_sign_ins'); if (!r.error) setAuth(r.data || []);
      const v = await sb.from('memory_views').select('memory_id,email,at').order('at', { ascending: false }).limit(20000);
      setViews(v.error ? [] : v.data);
    })();
  }, []);
  if (!s.me || s.me.email !== OWNER_EMAIL) return html`<${Empty}>המסך הזה זמין רק לבעל המערכת.</${Empty}>`;
  const users = [...s.users].sort((a, b) => (a.active === b.active ? 0 : a.active ? -1 : 1));
  const by = e => (logins || []).filter(l => l.email === e);
  const since = logins && logins.length ? logins[logins.length - 1].at : null;
  const week = Date.now() - 7 * 86400000;
  const system = KINDS.reduce((n, [k]) => n + rowsOf(k).filter(r => !r.created_by).length, 0);
  return html`
  <${PageHead} title="פעילות משתמשים" sub="מי נכנס לתיק, כמה פעמים ומתי, ומה כל אחד העלה. 🔒 רק אתה רואה את המסך הזה." />
  ${err && html`<div class="note warn">לא הצלחתי לקרוא את יומן הכניסות: ${err}</div>`}
  <p class="muted small">כל פתיחה של האפליקציה נרשמת ככניסה (חזרה לאפליקציה שכבר פתוחה נספרת שוב רק אחרי 20 דקות). ${since ? `הרישום התחיל ב־${fmtDate(since)}; לפני כן מופיעה רק "התחברות אחרונה עם Google".` : 'הרישום מתחיל מעכשיו.'}</p>
  ${logins === null ? html`<p class="muted">טוען…</p>` : html`<div class="cards">${users.map(u => {
    const l = by(u.email); const a = auth.find(x => x.email === u.email);
    return html`<article class=${'card item ' + (u.active ? '' : 'dim')}>
      <div class="card-head"><h3>${u.display_name || u.email.split('@')[0]}</h3><span class=${'badge r-' + u.role}>${label(ROLES, u.role).split(' –')[0]}</span></div>
      <p dir="ltr" class="muted ltr small">${u.email}</p>
      <p>🚪 כניסות: <b>${l.length}</b>${l.length ? html` · בשבוע האחרון: <b>${l.filter(x => new Date(x.at) > week).length}</b><br />
        <small>כניסה אחרונה: <b>${fmtDateTime(l[0].at)}</b> (${ago(l[0].at)}) · ${l[0].device || ''}</small>` : ''}</p>
      <small class="muted">${a && a.last_sign_in ? `התחברות אחרונה עם Google: ${fmtDateTime(a.last_sign_in)} · ראשונה: ${fmtDate(a.first_sign_in)}` : 'עדיין לא התחבר אף פעם'}</small>
      ${l.length > 0 && html`<details class="act-group"><summary>כל הכניסות (${l.length})</summary><ol class="act-logins">${l.slice(0, 200).map(x => html`<li>${fmtDateTime(x.at)} <small class="muted">· ${x.device || ''}</small></li>`)}</ol></details>`}
      ${(() => { const vs = (views || []).filter(v => v.email === u.email); const items = viewItems(vs); const rs = reacts.filter(r => r.email === u.email);
        return html`<h4 class="act-h">מה צפה באלבום</h4>
        ${views === null ? html`<p class="muted small">טוען…</p>` : vs.length ? html`<details class="act-group"><summary>👁 <b>${vs.length}</b> צפיות ב־<b>${items.length}</b> פריטים <small class="muted">· אחרונה ${fmtDateTime(vs[0].at)}</small></summary><${ViewList} items=${items} /></details>` : html`<p class="muted small">עדיין לא צפה בתמונות, סרטונים או כתבות.</p>`}
        ${rs.length > 0 && html`<p class="small">סימן: ${REACTIONS.map(([k, ic]) => { const n = rs.filter(r => r.kind === k).length; return n ? `${ic} ${n} ` : ''; })}</p>`}`; })()}
      <h4 class="act-h">מה העלה</h4>
      <${Uploads} email=${u.email} />
    </article>`;
  })}</div>`}
  ${views && views.length > 0 && html`<details class="card act-top"><summary><b>👁 הכי נצפים באלבום</b> <small class="muted">(${views.length} צפיות בסך הכול)</small></summary>
    <ol class="answer-list">${viewItems(views).slice(0, 60).map(x => { const per = {}; views.filter(v => v.memory_id === x.m.id).forEach(v => per[v.email] = (per[v.email] || 0) + 1);
      return html`<li><b class="ed-date">${x.n}×</b><div class="ed-body">${memIcon(x.m)} ${memTitle(x.m).slice(0, 70)}<small class="muted">${Object.entries(per).map(([e, n]) => `${store.userName(e) || e.split('@')[0]} ${n}`).join(' · ')}</small></div></li>`; })}</ol></details>`}
  ${system > 0 && html`<p class="muted small">עוד ${system} רשומות הוזנו על ידי העוזר הממוחשב (Claude), מתוך מסמכים והודעות שקרא.</p>`}`;
}
