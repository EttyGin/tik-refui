// אזור אישי: תמונת הפרופיל, הפתק שלי והתראות. לבעל המערכת גם: תמונה למי שלא העלה בעצמו.
import { html, useEffect, useStore, store, toast, errText } from '../lib.js';
import { PageHead, confirmDialog } from '../components.js';
import { OWNER_EMAIL } from '../config.js';
import { Avatar, ImageButton, avatarOf, canSetAvatar, setAvatar, removeAvatar, usePeople } from '../people.js';
import { useNotes, myNote, editNote } from '../notes.js';
import { inApp, webReady, usePush, enableWeb, askApp, checkApp } from '../push.js';

const change = email => async f => { await setAvatar(email, f); toast('התמונה עודכנה'); };
const drop = async email => { if (!await confirmDialog('הסרת תמונה', 'להסיר את תמונת הפרופיל?', 'הסרה')) return; try { await removeAvatar(email); toast('התמונה הוסרה'); } catch (e) { toast(errText(e), 'err'); } };

export function Me() {
  const s = useStore(); usePeople(); useNotes();
  const push = usePush();
  useEffect(() => { checkApp(); }, []);
  const me = s.me.email; const note = myNote();
  const others = s.users.filter(u => u.active && u.email !== me);
  return html`<div class="me-page">
    <${PageHead} title="אזור אישי" />
    <section class="card me-card"><${Avatar} email=${me} size=${112} />
      <div><h2>${store.userName(me)}</h2><p class="muted small">התמונה מופיעה ליד ההודעות שלך בצ'אט.</p>
        <div class="form-actions"><${ImageButton} cls="btn primary" onFile=${change(me)}>📷 ${avatarOf(me) ? 'החלפת תמונה' : 'העלאת תמונה'}</${ImageButton}>
          ${avatarOf(me) && html`<button type="button" class="btn" onClick=${() => drop(me)}>הסרה</button>`}</div></div></section>
    <section class="card"><h2>📌 הפתק שלי במסך הבית</h2>
      <p class=${note ? 'pre' : 'muted'}>${note ? (note.body || 'תמונה בלי טקסט') : 'עוד לא נעצת פתק. מה שייכתב בו יופיע לכולם במסך הבית.'}</p>
      <button type="button" class="btn" onClick=${editNote}>${note ? 'עריכת הפתק' : 'לנעוץ פתק'}</button></section>
    <section class="card"><h2>🔔 התראות על הודעות בצ'אט</h2>
      ${push.status === 'on' && html`<p class="ok-text">✓ המכשיר הזה רשום לקבלת התראות.</p>`}
      ${inApp() && push.allowed === false ? html`<p class="warn-text">ההתראות לא מאושרות בטלפון, ולכן לא יוצגו.</p><button type="button" class="btn primary" onClick=${askApp}>אישור התראות בטלפון</button>`
        : push.status === 'on' ? (inApp() && push.allowed ? html`<p class="muted small">ההתראות מאושרות בטלפון.</p>` : '')
        : inApp() ? html`<p class="muted">${push.status === 'error' ? 'הרישום להתראות נכשל. אפשר לסגור ולפתוח שוב את האפליקציה.' : 'הרישום להתראות עוד לא הושלם. זה יכול לקחת כמה שניות.'}</p>`
        : !webReady() ? html`<p class="muted">התראות בדפדפן עדיין לא הופעלו באתר.</p>`
        : Notification.permission === 'denied' ? html`<p class="muted">ההתראות חסומות בהגדרות הדפדפן לאתר הזה.</p>`
        : html`<button type="button" class="btn primary" onClick=${() => enableWeb(true)}>הפעלת התראות במכשיר הזה</button>`}</section>
    ${me === OWNER_EMAIL && html`<section class="card"><h2>🖼️ תמונות של בני המשפחה</h2>
      <p class="muted small">אפשר לקבוע תמונה למי שלא העלה בעצמו.</p>
      <ul class="people manage">${others.map(u => html`<li key=${u.email}><${Avatar} email=${u.email} size=${46} />
        <div><b>${store.userName(u.email)}</b>${!canSetAvatar(u.email) && html`<small>העלה תמונה בעצמו</small>`}</div>
        ${canSetAvatar(u.email) && html`<span class="acts"><${ImageButton} cls="btn small" onFile=${change(u.email)}>${avatarOf(u.email) ? 'החלפה' : 'הוספת תמונה'}</${ImageButton}>
          ${avatarOf(u.email) && html`<button type="button" class="icon-btn" aria-label=${'הסרת התמונה של ' + store.userName(u.email)} onClick=${() => drop(u.email)}>✕</button>`}</span>`}</li>`)}</ul></section>`}
  </div>`;
}
