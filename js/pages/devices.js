// "התראות ומכשירים": למנהלים בלבד. לכל משתמש – אישור התראות, חיסכון בסוללה, רישום לפושים וכניסה אחרונה.
// ההגנה עצמה במסד: device_status נקראת במלואה רק על ידי מנהל, וכך גם admin_push_overview.
import { html, useState, useEffect, useStore, sb, fmtDateTime, errText } from '../lib.js';
import { PageHead, Empty } from '../components.js';
import { Avatar } from '../people.js';

const NOTIF = { granted: ['ok', 'מאושרות'], denied: ['bad', 'חסומות'], default: ['bad', 'עוד לא אושרו'], unsupported: ['na', 'המכשיר לא תומך'], unknown: ['na', 'לא ידוע'] };
const Line = ({ label, v: [k, text] }) => html`<div class=${'dv-line ' + k}><span>${label}</span><b>${k === 'ok' ? '✓ ' : k === 'bad' ? '✗ ' : ''}${text}</b></div>`;
const battery = d => d.platform !== 'app' ? ['na', 'לא נדרש בדפדפן'] : d.battery_ok === true ? ['ok', 'בוטלה'] : d.battery_ok === false ? ['bad', 'עדיין פעילה'] : ['na', 'לא ידוע (צריך עדכון אפליקציה)'];

export function Devices() {
  const s = useStore();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  async function load() {
    const [o, d] = await Promise.all([sb.rpc('admin_push_overview'), sb.from('device_status').select('*').order('updated_at', { ascending: false })]);
    if (o.error || d.error) { setErr(errText(o.error || d.error)); return; }
    setErr(''); setData({ users: o.data, devices: d.data });
  }
  useEffect(() => { if (s.can('admin')) load(); }, []);
  if (!s.can('admin')) return html`<${Empty}>המסך הזה זמין רק למנהלים.</${Empty}>`;
  return html`<${PageHead} title="התראות ומכשירים" sub="מי יקבל התראות על הודעות בצ'אט, ומי צריך עזרה. רק מנהלים רואים את המסך הזה."><button class="btn" onClick=${load}>רענון</button></${PageHead}>
  ${err && html`<div class="note warn">הנתונים לא נטענו: ${err}</div>`}
  ${!data ? !err && html`<p class="muted">טוען…</p>` : html`<div class="dv-list">${[...data.users].sort((a, b) => (b.last_at || '').localeCompare(a.last_at || '')).map(u => {
    const ds = data.devices.filter(d => d.email === u.email).slice(0, 5);
    const reg = u.tokens_android + u.tokens_web;
    return html`<article key=${u.email} class="card dv"><header><${Avatar} email=${u.email} size=${42} /><div><h3>${s.userName(u.email)}</h3><small>כניסה אחרונה: ${u.last_at ? fmtDateTime(u.last_at) : 'עוד לא נכנסו'}</small></div></header>
      <${Line} label="רשום להתראות" v=${reg ? ['ok', [u.tokens_android && (u.tokens_android === 1 ? 'טלפון אחד' : u.tokens_android + ' טלפונים'), u.tokens_web && (u.tokens_web === 1 ? 'דפדפן אחד' : u.tokens_web + ' דפדפנים')].filter(Boolean).join(', ')] : ['bad', 'אף מכשיר']} />
      ${ds.length ? ds.map(d => html`<section key=${d.device_id}><h4>${d.device || 'מכשיר'} <small>${fmtDateTime(d.updated_at)}</small></h4>
        <${Line} label="אישור התראות" v=${NOTIF[d.notif]} /><${Line} label="אופטימיזציית סוללה" v=${battery(d)} /><${Line} label="המכשיר רשום לפושים" v=${d.push_registered ? ['ok', 'כן'] : ['bad', 'לא']} /></section>`)
        : html`<p class="muted small">שאר הפרטים יופיעו אחרי הכניסה הבאה שלהם לאתר.</p>`}
    </article>`; })}</div>`}`;
}
