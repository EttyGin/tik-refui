// תזכורות בזמן שהאפליקציה פתוחה (במחשב או בטלפון).
// התראות גם כשהאפליקציה סגורה דורשות שרת התראות — יתווסף בשלב הבא.
import { store, toast, todayISO, taskDate, daysBetween, taskWhen, fmtDate } from './lib.js';
import { OPEN_STATUSES, isNotice, openRecommendations, bloodTestDue } from './derive.js';

function due() {
  const today = todayISO();
  const out = [];
  for (const t of store.rows('tasks')) {
    if (!OPEN_STATUSES.includes(t.status) || isNotice(t)) continue;
    const d = taskDate(t); if (!d) continue;
    const left = daysBetween(today, d);
    const mineOrAll = !t.responsible || t.responsible === store.me.email || t.escort === store.me.email || (t.escort && t.escort === store.me.display_name);
    if (!mineOrAll) continue;
    if ((t.remind_days || []).includes(left)) out.push({ key: `${t.id}:${left}:${today}`, title: left === 0 ? `היום: ${t.title}` : left === 1 ? `מחר: ${t.title}` : `בעוד ${left} ימים: ${t.title}`, body: [taskWhen(t), t.location, t.needs_prep && 'נדרשת הכנה מוקדמת!', t.bring_documents && 'להביא: ' + t.bring_documents].filter(Boolean).join(' · '), url: '#/calendar' });
    else if (left < 0 && left >= -14 && t.kind === 'results') out.push({ key: `${t.id}:late:${today}`, title: `תוצאות שעדיין לא התקבלו: ${t.title}`, body: `היו אמורות להגיע לפני ${-left} ימים`, url: '#/calendar/tasks' });
  }
  for (const e of openRecommendations()) {
    if (e.followup_due < today) out.push({ key: `rec:${e.id}:${today}`, title: 'המלצה רפואית שעדיין לא בוצעה', body: (e.recommendations || e.tests_required || '').slice(0, 120), url: '#/timeline/' + e.id });
  }
  const blood = store.can('read') && bloodTestDue(today);
  if (blood) out.push({ key: `blood:${blood.last}:${today}`, title: blood.passed ? 'עבר חודש מבדיקות הדם האחרונות – צריך לקבוע שוב' : `לקבוע בדיקות דם ל־${fmtDate(blood.target)}`, body: (blood.passed ? '' : 'אז ימלא חודש מהבדיקה האחרונה. ') + 'הבדיקה האחרונה: ' + fmtDate(blood.last), url: '#/dashboard' });
  const unscheduled = store.rows('tasks').filter(t => t.kind === 'schedule' && t.status === 'pending' && t.responsible === store.me.email);
  if (unscheduled.length) out.push({ key: `sched:${today}`, title: `${unscheduled.length} בדיקות/תורים שצריך לקבוע`, body: unscheduled.map(t => t.title).join(' · ').slice(0, 150), url: '#/calendar/tasks' });
  return out;
}

function check() {
  if (!store.me) return;
  let seen; try { seen = JSON.parse(localStorage.getItem('remindersSeen') || '{}'); } catch { seen = {}; }
  const today = todayISO();
  for (const k of Object.keys(seen)) if (!k.endsWith(today)) delete seen[k];
  for (const r of due()) {
    if (seen[r.key]) continue;
    seen[r.key] = 1;
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        const n = new Notification(r.title, { body: r.body, icon: 'icons/icon-192.png', lang: 'he', dir: 'rtl', tag: r.key });
        n.onclick = () => { focus(); location.hash = r.url; n.close(); };
      } catch { toast('🔔 ' + r.title, 'warn'); }
    } else toast('🔔 ' + r.title + (r.body ? ' — ' + r.body : ''), 'warn');
  }
  localStorage.setItem('remindersSeen', JSON.stringify(seen));
}

export function startReminders() {
  if ('Notification' in window && Notification.permission === 'default') {
    // בקשת הרשאה רק אחרי פעולה של המשתמש (דרישת הדפדפן)
    addEventListener('click', () => Notification.requestPermission().catch(() => { }), { once: true });
  }
  setTimeout(check, 4000);
  setInterval(check, 15 * 60 * 1000);
}
