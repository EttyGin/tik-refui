// חישובים שנגזרים מהנתונים — ספירת טיפולים, הפעילות הבאה, משימות פתוחות וכו'.
import { store, todayISO, toISODate, taskDate, parseDate } from './lib.js';

export const cycleDate = c => c.actual_date || c.planned_date || null;

// ספירת מחזורים: רק מחזורים בסטטוס "ניתן" נספרים. מחזור שלא אומת נספר בנפרד.
export function treatmentStats() {
  const lines = store.rows('treatment_lines');
  const cycles = store.rows('treatment_cycles');
  const given = cycles.filter(c => c.status === 'given');
  const verified = given.filter(c => c.verification === 'verified');
  const unverified = given.filter(c => c.verification !== 'verified');
  const sorted = [...given].sort((a, b) => (cycleDate(b) || '').localeCompare(cycleDate(a) || ''));
  const today = todayISO();
  const planned = cycles.filter(c => c.status === 'planned' && cycleDate(c) && cycleDate(c) >= today)
    .sort((a, b) => cycleDate(a).localeCompare(cycleDate(b)));
  const drugsOf = id => store.rows('cycle_drugs').filter(d => d.cycle_id === id);
  return {
    lines, cycles, given, verified, unverified,
    postponed: cycles.filter(c => c.status === 'postponed'),
    cancelled: cycles.filter(c => c.status === 'cancelled'),
    last: sorted[0] || null,
    next: planned[0] || null,
    nextFromLast: sorted[0] && sorted[0].next_planned_date >= today ? sorted[0].next_planned_date : null,
    activeLine: lines.find(l => l.status === 'active') || null,
    drugsOf,
    docsOf: id => store.rows('documents').filter(d => d.cycle_id === id),
    byLine: id => cycles.filter(c => c.line_id === id).sort((a, b) => a.cycle_number - b.cycle_number),
  };
}

export const OPEN_STATUSES = ['pending', 'scheduled', 'postponed'];

// מידע חשוב (kind = notice): לא משימה. מוצג עד תאריך התוקף (due_date), או תמיד אם אין תאריך
export const isNotice = t => t.kind === 'notice';
export const activeNotices = () => store.rows('tasks').filter(t => isNotice(t) && OPEN_STATUSES.includes(t.status) && !(taskDate(t) && taskDate(t) < todayISO()));

export function upcomingTasks(kinds = null) {
  const now = new Date();
  return store.rows('tasks')
    .filter(t => OPEN_STATUSES.includes(t.status) && t.start_at && new Date(t.start_at) >= new Date(now.getTime() - 3600e3))
    .filter(t => !kinds || kinds.includes(t.kind))
    .sort((a, b) => a.start_at.localeCompare(b.start_at));
}
export function overdueTasks() {
  const today = todayISO();
  return store.rows('tasks').filter(t => OPEN_STATUSES.includes(t.status) && !isNotice(t) && taskDate(t) && taskDate(t) < today);
}
export function unscheduledTasks() {
  return store.rows('tasks').filter(t => OPEN_STATUSES.includes(t.status) && !isNotice(t) && !t.start_at)
    .sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999'));
}
// המלצות מציר הזמן שעדיין אין להן משימה פתוחה או שבוצעה
export function openRecommendations() {
  const tasks = store.rows('tasks');
  return store.rows('events')
    .filter(e => (e.recommendations || e.tests_required || e.treatments_recommended) && e.followup_due)
    .filter(e => !tasks.some(t => t.related_event_id === e.id && t.status === 'done'))
    .sort((a, b) => a.followup_due.localeCompare(b.followup_due));
}
// בדיקות דם פעם בחודש: שבוע לפני שעובר חודש מהבדיקה האחרונה מזכירים לקבוע, אם אין בדיקה עתידית ביומן.
// מחזיר { last, target, passed } – target הוא היום שבו מלא חודש – או null כשאין צורך בתזכורת. "התחייבות"/"הפניה" אינן בדיקה שבוצעה.
export function bloodTestDue(today = todayISO()) {
  const isTest = s => /בדיקות? דם|ספירת דם/.test(s || '') && !/התחייבות|הפניה/.test(s || '');
  const dates = [
    ...store.rows('events').filter(e => e.event_type === 'blood_test').map(e => e.event_date),
    ...store.rows('documents').filter(d => isTest(d.title)).map(d => d.doc_date),
  ].filter(d => d && d <= today).sort();
  const last = dates[dates.length - 1];
  if (!last) return null;
  const d = parseDate(last), day = d.getDate();
  const next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  next.setDate(Math.min(day, new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()));
  const target = toISODate(next);
  const remindFrom = new Date(next); remindFrom.setDate(remindFrom.getDate() - 7);
  if (today < toISODate(remindFrom)) return null;
  const planned = store.rows('tasks').some(t => t.kind === 'blood_test' && OPEN_STATUSES.includes(t.status) && taskDate(t) >= today);
  return planned ? null : { last, target, passed: today >= target };
}
export function lastEventOfTypes(types) {
  return store.rows('events').filter(e => types.includes(e.event_type))
    .sort((a, b) => b.event_date.localeCompare(a.event_date))[0] || null;
}
export const sinceDays = iso => iso ? Math.floor((new Date() - parseDate(iso)) / 86400000) : null;
