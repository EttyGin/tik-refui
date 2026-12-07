// מסך "בירור פרטים": שואלים שאלה (או בוחרים שאלה מוכנה) ומקבלים תשובה מתוך המאגר,
// עם קישור לאירוע בציר הזמן ולמסמכים שמהם המידע נלקח. החיפוש נעשה במכשיר, בלי שירות חיצוני.
import { html, useState, useStore, store, fmtDate, todayISO, daysBetween, norm } from '../lib.js';
import { PageHead } from '../components.js';
import { EVENT_TYPES, label, icon } from '../schema.js';
import { treatmentStats } from '../derive.js';
import { DocChip } from './documents.js';
import { PhotoStrip } from './album.js';
import { escortStats, canonName, docsForEvent, EscortPerson, photosOn } from '../escorts.js';
import { FAMILY_ESCORTS } from '../components.js';

const cycleDate = c => c.actual_date || c.planned_date;
const ago = d => { const n = daysBetween(d, todayISO()); return n === 0 ? 'היום' : n === 1 ? 'אתמול' : n > 0 ? `לפני ${n} ימים` : `בעוד ${-n} ימים`; };
const uniq = arr => [...new Map(arr.map(x => [x.id, x])).values()];
const Docs = ({ docs }) => docs.length ? html`<div class="doc-chips">${docs.map(d => html`<${DocChip} d=${d} small />`)}</div>` : null;
const EvLink = ({ e }) => html`<a href=${'#/timeline/' + e.id}>${icon(EVENT_TYPES, e.event_type)} ${e.title || label(EVENT_TYPES, e.event_type)}</a>`;

// ---------- בדיקות והדמיות ----------
export const TESTS = [
  { key: 'pet', label: 'PET-CT', types: ['pet_ct'], re: /pet/i },
  { key: 'ct', label: 'CT', types: ['ct'], re: /(^|[^a-z])ct([^a-z]|$)|סיטי/i, not: /pet/i },
  { key: 'mri', label: 'MRI', re: /mri|אם.?אר.?אי/i, not: /הפניה|התחייבות/ },
  { key: 'echo', label: 'אקו לב', re: /אקו/ },
  { key: 'bone', label: 'מיפוי עצמות', re: /מיפוי/ },
  { key: 'us', label: 'אולטרסאונד', re: /אולטרס|US /i },
  { key: 'blood', label: 'בדיקות דם', types: ['blood_test'], re: /בדיקות? דם|ספירה|כימיה/, not: /התחייבות/ },
  { key: 'onc', label: 'ביקור אונקולוג', types: ['oncologist'], re: /ביקור אונקולוג/ },
  { key: 'er', label: 'מיון ואשפוזים', types: ['er', 'hospitalization'], re: /מיון|אשפוז/ },
];
export function testHistory(t) {
  const ok = s => t.re.test(s || '') && !(t.not && t.not.test(s || ''));
  const byDate = new Map();
  const add = (d, k, x) => { if (!d) return; if (!byDate.has(d)) byDate.set(d, { date: d, events: [], docs: [] }); byDate.get(d)[k].push(x); };
  const evs = store.rows('events').filter(e => (t.types || []).includes(e.event_type) || ok(e.title));
  evs.forEach(e => { add(e.event_date, 'events', e); docsForEvent(e).filter(d => d.event_id === e.id || ok(d.title)).forEach(d => add(e.event_date, 'docs', d)); });
  store.rows('documents').filter(d => ok(d.title) || ok(d.category)).forEach(d => add(d.doc_date, 'docs', d));
  return [...byDate.values()].map(g => ({ ...g, docs: uniq(g.docs), events: uniq(g.events) })).sort((a, b) => b.date.localeCompare(a.date));
}
function TestAnswer({ t }) {
  const h = testHistory(t);
  const past = h.filter(g => g.date <= todayISO());
  const future = store.rows('tasks').filter(x => ['pending', 'scheduled', 'postponed'].includes(x.status) && t.re.test(x.title || '') && !(t.not && t.not.test(x.title || '')));
  if (!h.length) return html`<p>לא נמצאו רשומות של ${t.label} במאגר.</p>`;
  return html`
    ${past[0] && html`<p class="answer-main">ה־${t.label} האחרון: <b>${fmtDate(past[0].date)}</b> (${ago(past[0].date)}). סך הכול ${past.length} ${past.length === 1 ? 'פעם' : 'פעמים'} במאגר.</p>`}
    ${future.length > 0 && html`<p>📅 מתוכנן: ${future.map(x => html`<a href="#/calendar/tasks">${x.title}${x.start_at ? ' – ' + fmtDate(x.start_at.slice(0, 10)) : x.due_date ? ' – עד ' + fmtDate(x.due_date) : ''}</a> `)}</p>`}
    <${History} groups=${h} />`;
}
const History = ({ groups }) => html`<ol class="answer-list">${groups.map(g => html`<li><b class="ed-date">${fmtDate(g.date)}</b>
  <div class="ed-body">${g.events.map(e => html`<${EvLink} e=${e} /> `)}${!g.events.length && g.docs.length > 0 && html`<span class="muted small">מסמך בלבד</span>`}<${Docs} docs=${g.docs} /></div></li>`)}</ol>`;

// ---------- טיפולים ----------
function TreatmentsAnswer() {
  const st = treatmentStats();
  const docsOfCycle = c => uniq([...st.docsOf(c.id), ...store.rows('documents').filter(d => d.doc_date && d.doc_date === cycleDate(c) && /טיפול|סיעודי/.test(d.title || ''))]);
  return html`
    <p class="answer-main">סך הכול ניתנו <b>${st.given.length}</b> מחזורי טיפול${st.unverified.length ? ` (${st.unverified.length} מהם עדיין לא אומתו מול מסמך)` : ''}.
      ${st.last && html` הטיפול האחרון: <b>${fmtDate(cycleDate(st.last))}</b> (${ago(cycleDate(st.last))}).`}</p>
    ${st.lines.map(l => {
      const cs = st.byLine(l.id);
      const given = cs.filter(c => c.status === 'given');
      return html`<section class="answer-block"><h3>${l.name} <small class="muted">· ${l.treatment_type || ''}${l.start_date ? ' · מ־' + fmtDate(l.start_date) : ''}${l.end_date ? ' עד ' + fmtDate(l.end_date) : ''}</small></h3>
        ${cs.length ? html`<p>${given.length} מחזורים ניתנו${cs.length > given.length ? `, ${cs.length - given.length} נדחו / בוטלו / מתוכננים` : ''}.</p>
          <ol class="answer-list">${cs.map(c => html`<li><b class="ed-date">${fmtDate(cycleDate(c))}</b><div class="ed-body">
            <span>מחזור ${c.cycle_number} · ${c.status === 'given' ? 'ניתן' : c.status === 'postponed' ? 'נדחה' + (c.postpone_reason ? ' – ' + c.postpone_reason : '') : c.status === 'planned' ? 'מתוכנן' : 'בוטל'}</span>
            <small class="muted">${st.drugsOf(c.id).map(d => d.drug_name + (d.dose ? ` ${d.dose}${d.unit || ''}` : '')).join(' · ')}</small>
            <${Docs} docs=${docsOfCycle(c)} /></div></li>`)}</ol>`
          : html`<p class="muted">אין לקו הזה מחזורים נפרדים (למשל טיפול יומי בכדורים או סדרת קרינה).</p>`}
      </section>`;
    })}
    <p class="small"><a href="#/treatments">למסך הטיפולים המלא ←</a></p>`;
}

// ---------- תרופות ----------
const DRUG_SYNONYMS = [
  ['זומרה', 'zomera|zoledron'], ['קיטרודה', 'keytruda|pembroli'], ['אלימטה', 'alimta|pemetrex'], ['קרבו', 'carbo'],
  ['דקס', 'dexameth'], ['ברזל', 'ferinject|iron'], ['פרינג', 'ferinject'], ['אקינזאו', 'akynzeo'], ['זונגרטיניב', 'zongertinib'],
  ['הידרו', 'hydrocort'], ['פרדניזון', 'prednis'], ['אומפרדקס', 'omepra'],
];
function drugTerms(q) {
  const n = norm(q); const out = [n];
  DRUG_SYNONYMS.forEach(([he, en]) => { if (n.includes(he) || new RegExp(en).test(n)) out.push(he, ...en.split('|')); });
  return [...new Set(out)];
}
export function drugNames() {
  return [...new Set([...store.rows('cycle_drugs').map(d => d.drug_name), ...store.rows('medications').map(m => m.name)])].filter(Boolean).sort((a, b) => a.localeCompare(b, 'he'));
}
function drugMatch(q) {
  const terms = drugTerms(q);
  const hit = s => { const v = norm(s); return v && terms.some(t => t.length > 1 && (v.includes(t) || t.includes(v))); };
  const st = treatmentStats();
  const cycles = store.rows('cycle_drugs').filter(d => hit(d.drug_name)).map(d => ({ d, c: store.get('treatment_cycles', d.cycle_id) }))
    .filter(x => x.c && x.c.status === 'given').sort((a, b) => cycleDate(b.c).localeCompare(cycleDate(a.c)));
  const meds = store.rows('medications').filter(m => hit(m.name));
  const evs = store.rows('events').filter(e => terms.some(t => t.length > 2 && norm([e.title, e.summary, e.what_done, e.recommendations, e.doctor_said].join(' ')).includes(t)))
    .sort((a, b) => b.event_date.localeCompare(a.event_date));
  return { cycles, meds, evs, st };
}
function DrugAnswer({ q }) {
  const { cycles, meds, evs, st } = drugMatch(q);
  if (!cycles.length && !meds.length && !evs.length) return html`<p>לא נמצאה תרופה בשם "${q}" במאגר.</p>`;
  const last = cycles[0];
  return html`
    ${last && html`<p class="answer-main">הפעם האחרונה שקיבל ${last.d.drug_name} בטיפול: <b>${fmtDate(cycleDate(last.c))}</b> (${ago(cycleDate(last.c))}), מחזור ${last.c.cycle_number}. סך הכול ${cycles.length} פעמים.</p>`}
    ${cycles.length > 0 && html`<ol class="answer-list">${cycles.map(({ d, c }) => html`<li><b class="ed-date">${fmtDate(cycleDate(c))}</b><div class="ed-body">
      <span>${d.drug_name}${d.dose ? ` ${d.dose}${d.unit || ''}` : ''} · מחזור ${c.cycle_number}</span>
      <${Docs} docs=${uniq([...st.docsOf(c.id), ...store.rows('documents').filter(x => x.doc_date === cycleDate(c) && /טיפול|סיעודי/.test(x.title || ''))])} /></div></li>`)}</ol>`}
    ${meds.length > 0 && html`<section class="answer-block"><h3>💊 ברשימת התרופות</h3>${meds.map(m => html`<p><a href="#/medications"><b>${m.name}</b></a> ${m.dose || ''} ${m.frequency || ''} ·
      ${m.status === 'active' ? 'נוטל כעת' : 'הופסק'}${m.start_date ? ' · מ־' + fmtDate(m.start_date) : ''}${m.end_date ? ' · עד ' + fmtDate(m.end_date) : ''}
      ${m.dose_changes ? html`<br /><small class="muted pre">${m.dose_changes}</small>` : ''}</p>`)}</section>`}
    ${evs.length > 0 && html`<section class="answer-block"><h3>📜 מוזכרת בציר הזמן (${evs.length})</h3>
      <${History} groups=${evs.slice(0, 15).map(e => ({ date: e.event_date, events: [e], docs: docsForEvent(e) }))} /></section>`}`;
}

// ---------- חיפוש חופשי בכל המאגר ----------
function freeSearch(q) {
  const words = norm(q).split(/\s+/).filter(w => w.length > 1 && !STOP.has(w));
  if (!words.length) return [];
  const hit = obj => {
    const t = norm(Object.values(obj).filter(v => typeof v === 'string').join(' '));
    const toks = new Set(t.split(/[^a-z0-9א-ת]+/).flatMap(x => [x, x.replace(/^[והבלמש]/, '')]));
    return words.every(w => w.length > 2 ? t.includes(w) : toks.has(w)); // מילה קצרה – רק כמילה שלמה
  };
  const out = [];
  store.rows('events').filter(hit).forEach(e => out.push({ date: e.event_date, kind: 'אירוע', node: html`<${EvLink} e=${e} />`, docs: docsForEvent(e) }));
  store.rows('documents').filter(d => !d.event_id && hit(d)).forEach(d => out.push({ date: d.doc_date, kind: 'מסמך', node: html`<${DocChip} d=${d} small />`, docs: [] }));
  store.rows('tasks').filter(hit).forEach(t => out.push({ date: t.start_at ? t.start_at.slice(0, 10) : t.due_date, kind: 'משימה', node: html`<a href="#/calendar/tasks">${t.title}</a>`, docs: t.source_document_id && store.get('documents', t.source_document_id) ? [store.get('documents', t.source_document_id)] : [] }));
  store.rows('medications').filter(hit).forEach(m => out.push({ date: m.start_date, kind: 'תרופה', node: html`<a href="#/medications">${m.name}</a>`, docs: [] }));
  store.rows('side_effects').filter(hit).forEach(x => out.push({ date: x.report_date, kind: 'תופעת לוואי', node: html`<a href="#/medications">${x.description.slice(0, 80)}</a>`, docs: [] }));
  store.rows('daily_logs').filter(hit).forEach(x => out.push({ date: x.log_date, kind: 'יומן מצב', node: html`<a href="#/dailylog">${[x.feeling, x.symptoms].filter(Boolean).join(' · ')}</a>`, docs: [] }));
  store.rows('memories').filter(hit).forEach(m => out.push({ date: m.item_date, kind: m.kind === 'photo' ? 'תמונה' : m.kind === 'video' ? 'סרטון' : 'כתבה', node: m.kind !== 'writing' ? html`<${PhotoStrip} items=${[m]} /> <small>${m.caption || ''}</small>` : html`<a href="#/album">${m.title || 'כתבה'}</a>`, docs: [] }));
  return out.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}
const STOP = new Set(['מתי', 'כמה', 'מה', 'מי', 'היה', 'היתה', 'הייתה', 'פעם', 'אחרונה', 'האחרונה', 'האחרון', 'אחרון', 'של', 'את', 'עם', 'על', 'אבא', 'סבא', 'קיבל', 'עשה', 'לאבא', 'בפעם', 'סהכ', 'ס"ה', 'סך', 'הכול', 'הכל', 'היו', 'ליווה', 'לווה', 'את', 'ב']);
function FreeResults({ q }) {
  const res = freeSearch(q);
  if (!res.length) return html`<p class="muted">לא נמצאו רשומות שמכילות את המילים האלה.</p>`;
  return html`<ol class="answer-list">${res.slice(0, 60).map(r => html`<li><b class="ed-date">${r.date ? fmtDate(r.date) : '—'}</b><div class="ed-body">
    <span class="badge">${r.kind}</span> ${r.node}<${Docs} docs=${r.docs} /></div></li>`)}</ol>
    ${res.length > 60 && html`<p class="muted small">מוצגות 60 התוצאות הראשונות מתוך ${res.length}. כדאי לחדד את החיפוש.</p>`}`;
}

// ---------- הבנת השאלה ----------
function route(q) {
  const n = norm(q);
  const people = escortStats();
  const names = [...new Set([...FAMILY_ESCORTS, ...people.map(p => p.name), 'דודי', 'אהרון'])];
  const name = names.find(x => n.includes(norm(x)));
  if (name && (/ליוו|לווה|ליווי|מלווה|לקח/.test(n) || n.trim() === norm(name))) return { type: 'person', name: canonName(name) };
  if (/כימו|טיפולים|מחזור|מחזורי|כמה טיפול|טיפול האחרון|הטיפול/.test(n)) return { type: 'treatments' };
  const t = TESTS.find(t => t.re.test(q) && !(t.not && t.not.test(q)));
  if (t) return { type: 'test', t };
  const d = drugMatch(q);
  if (d.cycles.length || d.meds.length) return { type: 'drug' };
  return { type: 'free' };
}
function Answer({ q }) {
  const r = route(q);
  let main = null, title = '';
  if (r.type === 'person') {
    const p = escortStats().find(x => x.name === r.name);
    title = `🤝 ${r.name} ליווה את אבא`;
    main = p ? html`<p class="answer-main">${r.name} ליווה את אבא <b>${p.dates.length}</b> ${p.dates.length === 1 ? 'פעם' : 'פעמים'}. האחרונה: <b>${fmtDate(p.dates[p.dates.length - 1])}</b>.</p><${EscortPerson} person=${p} />`
      : html`<p>לא נמצא באירועים ליווי של ${r.name}.</p>`;
  } else if (r.type === 'treatments') { title = '💉 טיפולים'; main = html`<${TreatmentsAnswer} />`; }
  else if (r.type === 'test') { title = `🔬 ${r.t.label}`; main = html`<${TestAnswer} t=${r.t} />`; }
  else if (r.type === 'drug') { title = '💊 תרופה'; main = html`<${DrugAnswer} q=${q} />`; }
  return html`
    ${main && html`<section class="card answer"><h2>${title}</h2>${main}</section>`}
    <section class="card answer"><h2>🔎 ${main ? 'עוד רשומות שמכילות את המילים' : 'רשומות שמכילות את המילים'}</h2><${FreeResults} q=${q} /></section>`;
}

const QUICK = [
  ['כמה טיפולים היו בסך הכול?', 'כמה טיפולים כימותרפיים היו'],
  ['PET-CT אחרון', 'PET'], ['CT אחרון', 'CT'], ['MRI אחרון', 'MRI'], ['אקו לב אחרון', 'אקו לב'],
  ['מיפוי עצמות', 'מיפוי'], ['בדיקות דם אחרונות', 'בדיקות דם'], ['ביקור אונקולוג אחרון', 'ביקור אונקולוג'], ['מיון ואשפוזים', 'מיון'],
];

export function Lookup({ route: r }) {
  useStore();
  const [q, setQ] = useState(r[1] ? decodeURIComponent(r[1]) : '');
  const [asked, setAsked] = useState(q);
  const ask = v => { setQ(v); setAsked(v); location.hash = '#/lookup/' + encodeURIComponent(v); };
  const people = escortStats();
  return html`
  <${PageHead} title="בירור פרטים" sub="שואלים שאלה ומקבלים תשובה מתוך התיק, עם קישור לאירוע ולמסמכים שמהם היא נלקחה" />
  <form class="card ask-box" onSubmit=${e => { e.preventDefault(); ask(q.trim()); }}>
    <input type="search" value=${q} onInput=${e => setQ(e.target.value)} placeholder="למשל: מתי קיבל לאחרונה זומרה? · כמה טיפולים היו? · מתי היה ה־MRI האחרון? · מתי דוד ליווה?" aria-label="שאלה" />
    <button class="btn primary" type="submit">בירור</button>
  </form>
  <div class="quick-qs">
    <span class="muted small">שאלות מוכנות:</span>
    ${QUICK.map(([l, v]) => html`<button type="button" class="btn small" onClick=${() => ask(v)}>${l}</button>`)}
  </div>
  <div class="quick-qs">
    <span class="muted small">מתי קיבל לאחרונה:</span>
    <select onChange=${e => e.target.value && ask(e.target.value)} aria-label="בחירת תרופה"><option value="">בחירת תרופה…</option>${drugNames().map(n => html`<option value=${n}>${n}</option>`)}</select>
    <span class="muted small">מי ליווה:</span>
    <select onChange=${e => e.target.value && ask(e.target.value + ' ליווה')} aria-label="בחירת מלווה"><option value="">בחירת מלווה…</option>${people.map(p => html`<option value=${p.name}>${p.name} (${p.dates.length})</option>`)}</select>
  </div>
  ${asked ? html`<${Answer} q=${asked} />` : html`<section class="card"><p class="muted">אפשר לכתוב שאלה במילים פשוטות, או לבחור שאלה מוכנה. התשובה נבנית מהמידע שבתיק, ולצד כל פרט מופיע קישור למסמך המקורי.</p>
    <p class="muted small">לשאלות מורכבות יותר (למשל השוואה בין תוצאות לאורך זמן) אפשר לבקש מהעוזר הממוחשב.</p></section>`}`;
}
