// ליווי: מי ליווה את אבא, באילו תאריכים, לאיזה אירוע — עם המסמכים והתמונות מאותו יום.
import { html, store, fmtDate, norm } from './lib.js';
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
