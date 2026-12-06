// ליווי: מי ליווה את אבא, באילו תאריכים, לאיזה אירוע — עם המסמכים והתמונות מאותו יום.
import { html, useState, store, fmtDate, norm, toast, errText } from './lib.js';
import { openModal, closeModal, FAMILY_ESCORTS } from './components.js';
import { DocChip } from './pages/documents.js';
import { PhotoStrip } from './pages/album.js';

// לא נספרים: שיחות טלפוניות, ותיאורים כלליים ("הבן", "בן משפחה") שאי אפשר לשייך לאדם מסוים.
const GENERIC = /^(הבן|הבנים|בן משפחה|בני משפחה|נכד|נכדה|הבת)$/;
export const ALIASES = { 'אהרון': 'אהרלה', 'דודי': 'דוד' };
export const canonName = n => ALIASES[n] || n;

// כל מלווה: רשימת ימים, ולכל יום האירועים שבהם ליווה
export function escortStats(events = store.rows('events')) {
  const map = new Map();
  for (const e of events) {
    if (!e.escorts || /טלפוני/.test(e.escorts) || !e.event_date) continue;
    for (const part of e.escorts.split(/[+,;/]| ו(?=[א-ת])/)) {
      const name = canonName(part.replace(/\(.*?\)/g, '').trim());
      if (!name || GENERIC.test(name) || name.length > 20) continue;
      if (!map.has(name)) map.set(name, new Map());
      const days = map.get(name);
      if (!days.has(e.event_date)) days.set(e.event_date, []);
      days.get(e.event_date).push(e);
    }
  }
  return [...map.entries()].map(([name, days]) => ({ name, days, dates: [...days.keys()].sort() }))
    .sort((a, b) => b.dates.length - a.dates.length);
}

// מסמכים של אירוע: מקושרים אליו, ואם אין — מסמכים מאותו תאריך
export function docsForEvent(e) {
  const docs = store.rows('documents');
  const linked = docs.filter(d => d.event_id === e.id);
  return linked.length ? linked : docs.filter(d => d.doc_date && d.doc_date === e.event_date);
}
// תמונות מתאריך מסוים
export const photosOn = date => store.rows('memories').filter(m => (m.kind === 'photo' || m.kind === 'video') && m.item_date === date);
// תמונות שבכיתוב שלהן מוזכר השם (כולל כינויים)
export function photosMentioning(name) {
  const names = [name, ...Object.keys(ALIASES).filter(k => ALIASES[k] === name)].map(norm);
  return store.rows('memories').filter(m => (m.kind === 'photo' || m.kind === 'video') && names.some(n => norm(m.caption).includes(n)))
    .sort((a, b) => (a.item_date || '').localeCompare(b.item_date || ''));
}

// פירוט מלא של מלווה אחד: כל תאריך, מה היה, מסמכים ותמונות
export function EscortPerson({ person, newestFirst = true }) {
  const dates = newestFirst ? [...person.dates].reverse() : person.dates;
  const mentioned = photosMentioning(person.name).filter(m => !person.days.has(m.item_date));
  return html`<div class="escort-person">
    <ol class="escort-dates">${dates.map(d => {
      const evs = person.days.get(d);
      const docs = [...new Map(evs.flatMap(docsForEvent).map(x => [x.id, x])).values()];
      const photos = photosOn(d);
      return html`<li><b class="ed-date">${fmtDate(d)}</b>
        <div class="ed-body">
          ${evs.map(e => html`<a class="ed-event" href=${'#/timeline/' + e.id}>${e.title || e.event_type}</a>`)}
          ${docs.length > 0 && html`<div class="doc-chips">${docs.map(x => html`<${DocChip} d=${x} small />`)}</div>`}
          ${photos.length > 0 && html`<${PhotoStrip} items=${photos} />`}
        </div></li>`;
    })}</ol>
    ${mentioned.length > 0 && html`<div class="escort-mentioned"><b class="small">🖼️ תמונות וסרטונים נוספים שבהם מוזכר ${person.name}:</b><${PhotoStrip} items=${mentioned} /></div>`}
  </div>`;
}

// ---------- מלווים מתוך כיתוב של תמונה או סרטון ----------
// שמות בני המשפחה שמוזכרים בכיתוב (כולל "ואהרלה", "עם דודי" וכו׳)
export function namesInText(text) {
  let t = ' ' + norm(text).replace(/[^\u05d0-\u05eaa-z0-9]+/g, ' ') + ' ';
  const out = [];
  const all = [...FAMILY_ESCORTS, ...Object.keys(ALIASES)].sort((a, b) => b.length - a.length); // ארוך קודם: "צביקה של איציק" לפני "צביקה"
  for (const n of all) {
    const re = new RegExp(` (?:[ובהלשמ]{1,2})?${norm(n)} `);
    if (re.test(t)) { out.push(canonName(n)); t = t.replace(re, ' '); }
  }
  return [...new Set(out)];
}
const escortsOf = e => new Set((e.escorts || '').split(/[+,;/]| ו(?=[א-ת])/).map(p => canonName(p.replace(/\(.*?\)/g, '').trim())).filter(Boolean));
// הצעות: אירוע באותו תאריך שבו השם עוד לא רשום כמלווה
export function escortSuggestions(items) {
  const out = [];
  for (const m of items) {
    if (!m || !m.item_date || !m.caption || !['photo', 'video'].includes(m.kind || 'photo')) continue;
    const names = namesInText(m.caption);
    if (!names.length) continue;
    for (const e of store.rows('events').filter(e => e.event_date === m.item_date && e.event_type !== 'phone_call')) {
      const have = escortsOf(e);
      names.filter(n => !have.has(n)).forEach(n => {
        if (!out.some(x => x.e.id === e.id && x.name === n)) out.push({ e, name: n, m });
      });
    }
  }
  return out;
}
function EscortSuggest({ list }) {
  const [on, setOn] = useState(list.map(() => true));
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true); let n = 0;
    try {
      const byEvent = new Map();
      list.forEach((x, i) => { if (on[i]) { if (!byEvent.has(x.e.id)) byEvent.set(x.e.id, []); byEvent.get(x.e.id).push(x); } });
      for (const [id, xs] of byEvent) {
        const e = store.get('events', id);
        const added = xs.map(x => `${x.name} (לפי ${x.m.kind === 'video' ? 'סרטון' : 'תמונה'} באלבום)`);
        const note = xs.map(x => `מלווה: ${x.name} – לפי ${x.m.kind === 'video' ? 'סרטון' : 'תמונה'} באלבום מאותו יום, בכיתוב "${x.m.caption.slice(0, 80)}".`).join('\n');
        await store.save('events', { escorts: [e.escorts, ...added].filter(Boolean).join(' + '), notes: [e.notes, note].filter(Boolean).join('\n') }, e);
        n += xs.length;
      }
      toast(n ? `נרשמו ${n} מלווים` : 'לא נרשם דבר'); closeModal();
    } catch (err) { toast('השמירה נכשלה: ' + errText(err), 'err'); }
    setBusy(false);
  }
  return html`<div>
    <p>בכיתוב מוזכרים בני משפחה, ובאותו יום יש אירוע בציר הזמן. לרשום אותם כמלווים של אבא?</p>
    <ul class="escort-suggest">${list.map((x, i) => html`<li><label class="check"><input type="checkbox" checked=${on[i]} onChange=${ev => setOn(o => o.map((v, j) => j === i ? ev.target.checked : v))} />
      <span><b>${x.name}</b> ליווה את אבא ב<b>${x.e.title}</b> (${fmtDate(x.e.event_date)})<br /><small class="muted">לפי הכיתוב: "${x.m.caption.slice(0, 80)}"${x.e.escorts ? ` · רשומים כבר: ${x.e.escorts}` : ''}</small></span></label></li>`)}</ul>
    <div class="form-actions"><button class="btn primary" disabled=${busy || !on.some(Boolean)} onClick=${save}>${busy ? 'שומר…' : 'רישום המלווים'}</button><button class="btn" onClick=${closeModal}>לא עכשיו</button></div>
  </div>`;
}
// נקרא אחרי שמירת תמונה/סרטון/כיתוב: אם יש מה להציע — פותח חלון אישור
export function offerEscorts(items) {
  if (!store.can('write')) return;
  const list = escortSuggestions(items);
  if (list.length) setTimeout(() => openModal('🤝 מי ליווה את אבא?', html`<${EscortSuggest} list=${list} />`), 300);
}
