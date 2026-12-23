// שתי קוביות במסך הראשי: כיתובים מתחלפים על כיבוד הורים, ומי לא נכנס לאתר בארבעת הימים האחרונים.
import { html, useState, useEffect, store, sb } from './lib.js';
import { Avatar, usePeople } from './people.js';

// ---------- כיבוד הורים. לכל כיתוב מקור; להוסיף רק ציטוט שנבדק ----------
export const QUOTES = [
  ['כַּבֵּד אֶת אָבִיךָ וְאֶת אִמֶּךָ, לְמַעַן יַאֲרִכוּן יָמֶיךָ', 'שמות כ, יב'],
  ['למען יאריכון ימיך – לעולם שכולו ארוך', 'קידושין לט ע"ב'],
  ['השווה הכתוב כבוד אב ואם לכבוד המקום', 'קידושין ל ע"ב'],
  ['בזמן שאדם מכבד את אביו ואת אמו, אמר הקב"ה: מעלה אני עליהם כאילו דרתי ביניהם וכיבדוני', 'קידושין ל ע"ב'],
  ['אלו דברים שאדם אוכל פירותיהן בעולם הזה, והקרן קיימת לו לעולם הבא: כיבוד אב ואם…', 'משנה, פאה א, א'],
  ['שלושה שותפין הן באדם: הקב"ה, ואביו, ואמו', 'קידושין ל ע"ב'],
  ['איזהו כיבוד? מאכיל ומשקה, מלביש ומכסה, מכניס ומוציא', 'קידושין לא ע"ב'],
  ['אִישׁ אִמּוֹ וְאָבִיו תִּירָאוּ', 'ויקרא יט, ג'],
  ['מִפְּנֵי שֵׂיבָה תָּקוּם וְהָדַרְתָּ פְּנֵי זָקֵן', 'ויקרא יט, לב'],
  ['אַל תַּשְׁלִיכֵנִי לְעֵת זִקְנָה, כִּכְלוֹת כֹּחִי אַל תַּעַזְבֵנִי', 'תהלים עא, ט'],
  ['שְׁמַע בְּנִי מוּסַר אָבִיךָ, וְאַל תִּטֹּשׁ תּוֹרַת אִמֶּךָ', 'משלי א, ח'],
  ['עֲטֶרֶת זְקֵנִים בְּנֵי בָנִים, וְתִפְאֶרֶת בָּנִים אֲבוֹתָם', 'משלי יז, ו'],
  ['יִשְׂמַח אָבִיךָ וְאִמֶּךָ, וְתָגֵל יוֹלַדְתֶּךָ', 'משלי כג, כה'],
];
const EVERY = 12e3;
export function HonorQuote() {
  const [i, setI] = useState(() => Math.floor(Math.random() * QUOTES.length)); // בכל כניסה מתחיל מכיתוב אחר
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') setI(n => (n + 1) % QUOTES.length); }, EVERY);
    return () => clearInterval(t);
  }, []);
  const [text, src] = QUOTES[i];
  return html`<button type="button" class="honor" title="לכיתוב הבא" onClick=${() => setI((i + 1) % QUOTES.length)}>
    <span class="honor-in" key=${i}><b>${text}</b><small>${src}</small></span></button>`;
}

// ---------- מי לא נכנס לאחרונה ----------
const DAYS = 4;
let visits = null; const listeners = new Set();
export const _visitsDebug = { set: v => { visits = v; listeners.forEach(f => f()); } };
async function load() {
  if (!store.me) return;
  const { data, error } = await sb.rpc('last_visits');
  if (!error && data) _visitsDebug.set(data);
}
const ago = d => d === 0 ? 'עוד לא נכנסו' : d < 14 ? `${d} ימים` : d < 60 ? `${Math.floor(d / 7)} שבועות` : `${Math.floor(d / 30)} חודשים`;
export function MissingVisitors() {
  const people = usePeople();
  const [, setN] = useState(0);
  useEffect(() => {
    const f = () => setN(n => n + 1); listeners.add(f); load();
    const vis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', vis);
    return () => { listeners.delete(f); document.removeEventListener('visibilitychange', vis); };
  }, []);
  // המנהל קובע לכל משתמש אם להציג אותו כאן (בני משפחה והרשאות). שינוי נטען מחדש מיד
  const off = store.users.filter(u => u.remind_visits === false).map(u => u.email).sort().join();
  useEffect(() => { load(); }, [off]);
  if (!visits) return null;
  const list = visits.filter(v => v.email !== store.me.email && !off.split(',').includes(v.email)).map(v => {
    const p = people.presence.get(v.email); // נוכחות מתעדכנת בזמן אמת: מי שנכנס יורד מיד מהרשימה
    const at = Math.max(v.last_at ? +new Date(v.last_at) : 0, p ? +new Date(p.last_active_at) : 0);
    return { email: v.email, days: at ? Math.floor((Date.now() - at) / 864e5) : 0, at };
  }).filter(v => !v.at || v.days >= DAYS).sort((a, b) => a.at - b.at);
  return html`<section class=${'missing' + (list.length ? '' : ' all')}>
    ${list.length ? html`<div class="missing-h"><b>💙 מחכים לכם כאן, למען אבא</b><small>לא ביקרו באתר בארבעת הימים האחרונים:</small></div>
      <ul>${list.map(v => html`<li key=${v.email}><${Avatar} email=${v.email} size=${34} /><span>${store.userName(v.email)}<small>${ago(v.days)}</small></span></li>`)}</ul>`
    : html`<b>💙 תודה לכל מי שנכנס לאתר למען אבא. תזכו למצוות!</b>`}
  </section>`;
}
