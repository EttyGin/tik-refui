// Service Worker: שומר את קבצי האפליקציה במכשיר כדי שתיפתח גם בלי אינטרנט.
// הנתונים עצמם לא נשמרים כאן (הם נשמרים ב-IndexedDB ע"י האפליקציה). בקשות ל-Supabase לעולם לא נשמרות במטמון.
const VERSION = 'v0.1.0';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'icons/icon.svg', 'icons/icon-192.png',
  'js/app.js', 'js/lib.js', 'js/config.js', 'js/schema.js', 'js/components.js', 'js/derive.js', 'js/reminders.js',
  'js/pages/dashboard.js', 'js/pages/status.js', 'js/pages/timeline.js', 'js/pages/treatments.js', 'js/pages/medications.js',
  'js/pages/doctors.js', 'js/pages/documents.js', 'js/pages/calendar.js', 'js/pages/dailylog.js', 'js/pages/family.js',
  'js/pages/history.js', 'js/pages/settings.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.hostname.endsWith('supabase.co')) return; // נתונים רפואיים — לא במטמון
  const isLib = url.hostname === 'cdn.jsdelivr.net' || url.hostname.includes('fonts.g');
  if (isLib) {
    // ספריות עם גרסה קבועה: מהמטמון קודם
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => { const copy = res.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return res; })));
    return;
  }
  if (url.origin === location.origin) {
    // קבצי האפליקציה: מהרשת קודם (כדי לקבל עדכונים), ואם אין חיבור — מהמטמון
    e.respondWith(fetch(e.request).then(res => { const copy = res.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
  }
});
