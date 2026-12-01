import { html, useState, useStore, store, fmtDate, todayISO, parseDate } from '../lib.js';
import { PageHead, AddBtn, editRecord, Empty } from '../components.js';

const SCORE = { 'טוב': 4, 'סביר': 3, 'לא טוב': 2, 'רע': 1, 'חלקי': 3, 'ירוד': 2, 'כמעט ללא': 1, 'טובה': 3, 'סבירה': 2, 'גרועה': 1 };

export function DailyLog() {
  const s = useStore();
  const [range, setRange] = useState(30);
  const from = new Date(); from.setDate(from.getDate() - range);
  const rows = s.rows('daily_logs').filter(r => parseDate(r.log_date) >= from).sort((a, b) => b.log_date.localeCompare(a.log_date));
  const avg = k => { const v = rows.map(r => k === 'energy' ? r.energy : SCORE[r[k]]).filter(x => x != null); return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : '—'; };
  const symptoms = {}; rows.forEach(r => (r.symptoms || '').split(/[,،\n]+/).map(x => x.trim()).filter(Boolean).forEach(x => symptoms[x] = (symptoms[x] || 0) + 1));
  const top = Object.entries(symptoms).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const summary = rows.length ? `סיכום דיווחי המשפחה, ${rows.length} דיווחים ב־${range} הימים האחרונים:\n` +
    rows.slice().reverse().map(r => `${fmtDate(r.log_date)}: ${[r.feeling && 'הרגשה ' + r.feeling, r.energy && 'אנרגיה ' + r.energy + '/5', r.appetite && 'תיאבון ' + r.appetite, r.sleep && 'שינה ' + r.sleep, r.symptoms && 'תופעות: ' + r.symptoms, r.pain && 'כאבים: ' + r.pain].filter(Boolean).join(', ')}`).join('\n') : '';
  return html`
  <${PageHead} title="יומן מצב" sub="דיווח משפחתי — לא מדידה רפואית מאומתת">
    <${AddBtn} onClick=${() => editRecord('daily_logs', null, { defaults: { log_date: todayISO() } })}>דיווח</${AddBtn}>
  </${PageHead}>
  <div class="filters"><select value=${range} onChange=${e => setRange(Number(e.target.value))} aria-label="טווח">
    <option value="7">שבוע אחרון</option><option value="30">חודש אחרון</option><option value="90">3 חודשים</option><option value="365">שנה</option><option value="10000">הכול</option></select></div>
  ${rows.length > 0 && html`<div class="stats">
    <div class="stat"><small>דיווחים</small><b>${rows.length}</b></div>
    <div class="stat"><small>אנרגיה ממוצעת</small><b>${avg('energy')}</b><span>מתוך 5</span></div>
    <div class="stat"><small>הרגשה ממוצעת</small><b>${avg('feeling')}</b><span>1=רע · 4=טוב</span></div>
    <div class="stat"><small>תיאבון ממוצע</small><b>${avg('appetite')}</b><span>1=כמעט ללא · 4=טוב</span></div>
  </div>
  ${top.length > 0 && html`<section class="card"><h2>תופעות שחזרו בתקופה</h2><ul class="chips">${top.map(([k, n]) => html`<li>${k} <b>×${n}</b></li>`)}</ul></section>`}
  <section class="card"><div class="card-head"><h2>סיכום לקראת ביקור אצל רופא</h2>
    <button class="btn small" onClick=${() => navigator.clipboard.writeText(summary).then(() => alert('הסיכום הועתק'))}>📋 העתקה</button></div>
    <pre class="pre small summary">${summary}</pre></section>`}
  ${rows.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>תאריך</th><th>הרגשה</th><th>אנרגיה</th><th>תיאבון</th><th>שינה</th><th>תופעות</th><th>כאבים</th><th>הערות</th><th>דיווח</th></tr></thead><tbody>
    ${rows.map(r => html`<tr onClick=${() => editRecord('daily_logs', r)}><td>${fmtDate(r.log_date)}</td><td>${r.feeling || ''}</td><td>${r.energy || ''}</td><td>${r.appetite || ''}</td><td>${r.sleep || ''}</td>
      <td class="pre">${r.symptoms || ''}</td><td class="pre">${r.pain || ''}</td><td class="pre">${r.notes || ''}</td><td>${store.userName(r.created_by)}</td></tr>`)}
  </tbody></table></div>` : html`<${Empty}>אין דיווחים בתקופה הזו. מומלץ לתעד מדי פעם איך אבא מרגיש — זה עוזר לזהות דפוסים ולהכין סיכום לרופא.</${Empty}>`}`;
}
