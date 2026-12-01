// חישובים שנגזרים מהנתונים — ספירת טיפולים, הפעילות הבאה, משימות פתוחות וכו'.
import { store, todayISO, taskDate, parseDate } from './lib.js';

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

export function upcomingTasks(kinds = null) {
  const now = new Date();
  return store.rows('tasks')
    .filter(t => OPEN_STATUSES.includes(t.status) && t.start_at && new Date(t.start_at) >= new Date(now.getTime() - 3600e3))
    .filter(t => !kinds || kinds.includes(t.kind))
    .sort((a, b) => a.start_at.localeCompare(b.start_at));
}
export function overdueTasks() {
  const today = todayISO();
  return store.rows('tasks').filter(t => OPEN_STATUSES.includes(t.status) && taskDate(t) && taskDate(t) < today);
}
export function unscheduledTasks() {
  return store.rows('tasks').filter(t => OPEN_STATUSES.includes(t.status) && !t.start_at)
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
export function lastEventOfTypes(types) {
  return store.rows('events').filter(e => types.includes(e.event_type))
    .sort((a, b) => b.event_date.localeCompare(a.event_date))[0] || null;
}
export const sinceDays = iso => iso ? Math.floor((new Date() - parseDate(iso)) / 86400000) : null;
