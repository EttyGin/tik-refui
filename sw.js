// Service Worker: שומר את קבצי האפליקציה במכשיר כדי שתיפתח גם בלי אינטרנט, ומנסה שוב בקשות שנכשלו.
// הנתונים עצמם לא נשמרים כאן (הם נשמרים ב-IndexedDB ע"י האפליקציה). בקשות ל-Supabase לעולם לא נשמרות במטמון.
// לשנות את VERSION בכל עדכון של קבצי האפליקציה.
const VERSION = 'v0.10.1';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'icons/icon.svg', 'icons/icon-192.png',
  'js/app.js', 'js/lib.js', 'js/config.js', 'js/schema.js', 'js/components.js', 'js/derive.js', 'js/reminders.js',
  'js/pages/dashboard.js', 'js/pages/status.js', 'js/pages/timeline.js', 'js/pages/treatments.js', 'js/pages/medications.js',
  'js/pages/doctors.js', 'js/pages/documents.js', 'js/pages/calendar.js', 'js/pages/dailylog.js', 'js/pages/family.js',
  'js/pages/history.js', 'js/pages/settings.js', 'js/pages/review.js', 'js/pages/album.js', 'js/pages/about.js', 'js/pages/lookup.js', 'js/escorts.js', 'js/visits.js', 'js/pages/activity.js',
  'js/pages/home.js', 'js/pages/details.js', 'js/pages/chat.js', 'images/aba.jpg', 'js/reactions.js', 'js/comments.js', 'js/shopping.js', 'images/app-bg.jpg', 'js/ai.js',
  'js/people.js', 'js/notes.js', 'js/push.js', 'js/push-gate.js', 'js/pages/devices.js', 'js/gallery.js', 'js/family-corner.js', 'js/pages/me.js', 'images/watermark.svg'];

const sleep = ms => new Promise(r => setTimeout(r, ms));
// בקשה עם ניסיונות חוזרים כשהשרת מחזיר שגיאה זמנית (5xx) או כשאין תשובה
async function fetchRetry(req, tries = 4) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(req, i ? { cache: 'no-store' } : undefined);
      if (res.status < 500) return res;
      last = res;
    } catch (e) { last = e; }
    await sleep(400 * (i + 1));
  }
  if (last instanceof Response) return last;
  throw last;
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    // כל קובץ בנפרד, כדי שכישלון של קובץ אחד לא יבטל את כל ההתקנה
    await Promise.all(SHELL.map(async u => { try { const r = await fetchRetry(new Request(u, { cache: 'reload' })); if (r.ok) await c.put(u, r); } catch { } }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// ---------- התראות על הודעות (Web Push; הודעות data מהפונקציה chat-push) ----------
self.addEventListener('push', e => {
  let d = {}; try { const j = e.data.json(); d = j.data || j; } catch { }
  if (!d.title) return;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    if (cs.some(c => c.visibilityState === 'visible' && c.focused)) return; // האתר פתוח מול העיניים
    return self.registration.showNotification(d.title, { body: d.body || '', tag: d.tag || 'chat', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', lang: 'he', dir: 'rtl', data: { url: '#/chat' } });
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL('./' + ((e.notification.data && e.notification.data.url) || ''), self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async cs => {
    const c = cs[0]; if (!c) return self.clients.openWindow(url);
    await c.focus(); return c.navigate ? c.navigate(url) : undefined;
  }));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.hostname.endsWith('supabase.co')) return; // נתונים רפואיים — לא במטמון
  const isLib = url.hostname === 'cdn.jsdelivr.net' || url.hostname.includes('fonts.g');
  if (isLib) {
    // ספריות עם גרסה קבועה: מהמטמון קודם
    e.respondWith(caches.match(e.request).then(r => r || fetchRetry(e.request).then(res => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); } return res; })));
    return;
  }
  if (url.origin === location.origin) {
    // קבצי האפליקציה: מהרשת קודם (כדי לקבל עדכונים), ואם נכשל — מהמטמון
    e.respondWith(fetchRetry(e.request).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return res; }
      return caches.match(e.request).then(r => r || res);
    }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
  }
});
