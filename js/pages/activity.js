// "פעילות משתמשים": מי נכנס למערכת, כמה פעמים ומתי, ומה כל אחד העלה.
// המסך מוצג רק לבעל המערכת, ויומן הכניסות עצמו מוגן במסד הנתונים (רק is_owner יכול לקרוא).
import { html, useState, useEffect, useStore, store, sb, fmtDate, fmtDateTime, errText } from '../lib.js';
import { PageHead, Empty } from '../components.js';
import { ROLES, label } from '../schema.js';
import { OWNER_EMAIL } from '../config.js';
import { DocChip } from './documents.js';
import { PhotoStrip } from './album.js';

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
  useEffect(() => {
    (async () => {
      const { data, error } = await sb.from('login_log').select('*').order('at', { ascending: false }).limit(5000);
      if (error) { setErr(errText(error)); setLogins([]); } else setLogins(data);
      const r = await sb.rpc('owner_sign_ins'); if (!r.error) setAuth(r.data || []);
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
      <h4 class="act-h">מה העלה</h4>
      <${Uploads} email=${u.email} />
    </article>`;
  })}</div>`}
  ${system > 0 && html`<p class="muted small">עוד ${system} רשומות הוזנו על ידי העוזר הממוחשב (Claude), מתוך מסמכים והודעות שקרא.</p>`}`;
}
