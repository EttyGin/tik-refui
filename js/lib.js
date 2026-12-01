import { h, render } from 'preact';
import { useState, useEffect, useMemo, useRef, useCallback } from 'preact/hooks';
import htm from 'htm';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { ALL_TABLES } from './schema.js';

export const html = htm.bind(h);
export { h, render, useState, useEffect, useMemo, useRef, useCallback };

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
});

// ---------- תאריכים בפורמט ישראלי ----------
const pad = n => String(n).padStart(2, '0');
export const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const toISODate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDate = s => { if (!s) return null; if (s.length === 10) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); } return new Date(s); };
export const fmtDate = s => { const d = parseDate(s); return d && !isNaN(d) ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` : ''; };
export const fmtTime = s => { if (!s) return ''; if (/^\d\d:\d\d/.test(s)) return s.slice(0, 5); const d = new Date(s); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const fmtDateTime = s => s ? `${fmtDate(s)} ${fmtTime(s)}` : '';
export const HEB_DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
export const HEB_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
export const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000);
// datetime-local <-> ISO
export const toLocalInput = iso => { if (!iso) return ''; const d = new Date(iso); return `${toISODate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const fromLocalInput = v => v ? new Date(v).toISOString() : null;
export const taskWhen = t => t.start_at ? (t.all_day ? fmtDate(toISODate(new Date(t.start_at))) + ' (שעה לא ידועה)' : fmtDateTime(t.start_at)) : '';
export const taskDate =t => t.start_at ? toISODate(new Date(t.start_at)) : t.due_date || null;
export const fmtSize = b => b == null ? '' : b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(1)} MB`;

// ---------- הודעות למשתמש ----------
const toastListeners = new Set();
export function toast(text, kind = 'ok') { toastListeners.forEach(f => f({ text, kind, id: Math.random() })); }
export function Toasts() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    const f = t => { setItems(x => [...x, t]); setTimeout(() => setItems(x => x.filter(i => i.id !== t.id)), t.kind === 'err' ? 8000 : 3500); };
    toastListeners.add(f); return () => toastListeners.delete(f);
  }, []);
  return html`<div class="toasts" role="status" aria-live="polite">${items.map(t => html`<div class=${'toast ' + t.kind} key=${t.id}>${t.text}</div>`)}</div>`;
}
export function errText(e) {
  const m = (e && (e.message || e.error_description || String(e))) || 'שגיאה לא ידועה';
  if (/row-level security|permission denied|violates row-level/i.test(m)) return 'אין לך הרשאה לבצע פעולה זו';
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'אין חיבור לאינטרנט';
  if (/duplicate key.*cycles_unique_num/i.test(m)) return 'כבר קיים מחזור עם המספר הזה בקו הטיפול';
  return m;
}

// ---------- אחסון מקומי (IndexedDB) לעבודה בלי אינטרנט ----------
const idb = (() => {
  let dbp;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('medical-record', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction('kv', mode); const s = t.objectStore('kv'); const r = fn(s); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); };
  return { get: k => tx('readonly', s => s.get(k)), set: (k, v) => tx('readwrite', s => s.put(v, k)), del: k => tx('readwrite', s => s.delete(k)) };
})();

// ---------- שכבת הנתונים: טעינה, סנכרון בזמן אמת, שמירה עם זיהוי התנגשויות ----------
export class ConflictError extends Error {
  constructor(table, mine, theirs) { super('התנגשות עריכה'); this.table = table; this.mine = mine; this.theirs = theirs; }
}

export const store = {
  t: Object.fromEntries(ALL_TABLES.map(n => [n, new Map()])),
  users: [],          // allowed_emails
  me: null,           // { email, role, display_name }
  online: navigator.onLine,
  loaded: false,
  lastSync: null,
  queue: [],          // פעולות שממתינות לשליחה (עבודה בלי אינטרנט)
  conflicts: [],      // התנגשויות שממתינות להחלטה
  listeners: new Set(),
  emit() { this.listeners.forEach(f => f()); },

  rows(table, { deleted = false } = {}) {
    const all = [...this.t[table].values()];
    return deleted ? all : all.filter(r => !r.deleted_at);
  },
  get(table, id) { return id ? this.t[table].get(id) : null; },
  can(level) {
    const r = this.me && this.me.role;
    if (level === 'admin') return r === 'admin';
    if (level === 'write') return r === 'admin' || r === 'member';
    if (level === 'read') return r === 'admin' || r === 'member' || r === 'viewer';
    return !!r;
  },
  userName(email) {
    if (!email) return '';
    const u = this.users.find(u => u.email === email);
    return (u && u.display_name) || email.split('@')[0];
  },

  async loadAll() {
    const cached = await idb.get('snapshot').catch(() => null);
    if (cached && !this.loaded) this.applySnapshot(cached);
    const q = await idb.get('queue').catch(() => null);
    if (q) this.queue = q;
    try {
      const snap = { tables: {}, users: [] };
      const readable = this.can('read') ? ALL_TABLES : ['institutions', 'doctors', 'contacts', 'tasks'];
      await Promise.all(readable.map(async name => { snap.tables[name] = await fetchAll(name); }));
      const { data: users, error } = await sb.from('allowed_emails').select('*').order('created_at');
      if (error) throw error;
      snap.users = users; snap.at = new Date().toISOString();
      this.applySnapshot(snap);
      await idb.set('snapshot', snap).catch(() => {});
      this.online = true;
    } catch (e) {
      this.online = false;
      if (!cached) throw e;
    }
    this.loaded = true;
    this.emit();
    this.flushQueue();
  },
  applySnapshot(snap) {
    for (const name of ALL_TABLES) {
      const m = new Map(); (snap.tables[name] || []).forEach(r => m.set(r.id, r)); this.t[name] = m;
    }
    this.users = snap.users || [];
    this.lastSync = snap.at;
    this.loaded = true;
    this.emit();
  },
  persistSoon() {
    clearTimeout(this._pt);
    this._pt = setTimeout(() => {
      const snap = { tables: Object.fromEntries(ALL_TABLES.map(n => [n, [...this.t[n].values()]])), users: this.users, at: this.lastSync };
      idb.set('snapshot', snap).catch(() => {});
    }, 800);
  },
  applyRow(table, row) {
    if (table === 'allowed_emails') {
      const i = this.users.findIndex(u => u.email === row.email);
      if (i >= 0) this.users[i] = row; else this.users.push(row);
    } else {
      const cur = this.t[table].get(row.id);
      if (!cur || !(cur.version > row.version)) this.t[table].set(row.id, row);
    }
    this.lastSync = new Date().toISOString();
    this.persistSoon(); this.emit();
  },

  subscribe() {
    if (this._ch) return;
    this._ch = sb.channel('family-db')
      .on('postgres_changes', { event: '*', schema: 'public' }, p => {
        if (p.eventType === 'DELETE') {
          if (p.table === 'allowed_emails') this.users = this.users.filter(u => u.email !== p.old.email);
          else if (this.t[p.table]) this.t[p.table].delete(p.old.id);
          this.persistSoon(); this.emit();
        } else if (this.t[p.table] || p.table === 'allowed_emails') {
          this.applyRow(p.table, p.new);
        }
      })
      .subscribe(status => { if (status === 'SUBSCRIBED') { this.online = true; this.emit(); } });
    addEventListener('online', () => { this.online = true; this.emit(); this.loadAll(); });
    addEventListener('offline', () => { this.online = false; this.emit(); });
  },

  // שמירה: יצירה או עדכון. בעדכון — נשלח מספר הגרסה, ואם מישהו אחר שינה בינתיים, נזרקת התנגשות.
  async save(table, values, original = null) {
    if (!this.can('write')) throw new Error('אין לך הרשאה לבצע פעולה זו');
    const clean = { ...values };
    ['created_at', 'created_by', 'updated_at', 'updated_by', 'version', 'deleted_by'].forEach(k => delete clean[k]);
    if (!original) clean.id = clean.id || crypto.randomUUID();
    if (!navigator.onLine) return this.enqueue(table, clean, original);
    try {
      if (original) {
        delete clean.id;
        const { data, error } = await sb.from(table).update(clean).eq('id', original.id).eq('version', original.version).select().maybeSingle();
        if (error) throw error;
        if (!data) {
          const { data: theirs } = await sb.from(table).select('*').eq('id', original.id).maybeSingle();
          if (theirs) this.applyRow(table, theirs);
          throw new ConflictError(table, { ...original, ...values }, theirs);
        }
        this.applyRow(table, data); return data;
      } else {
        const { data, error } = await sb.from(table).insert(clean).select().single();
        if (error) throw error;
        this.applyRow(table, data); return data;
      }
    } catch (e) {
      if (e instanceof ConflictError) throw e;
      if (/Failed to fetch|NetworkError/i.test(e.message || '')) return this.enqueue(table, clean, original);
      throw e;
    }
  },
  async enqueue(table, clean, original) {
    const local = original ? { ...original, ...clean, _pending: true } : { ...clean, version: 0, created_at: new Date().toISOString(), created_by: this.me.email, _pending: true };
    this.t[table].set(local.id, local);
    this.queue.push({ table, values: clean, id: local.id, baseVersion: original ? original.version : null });
    await idb.set('queue', this.queue).catch(() => {});
    this.persistSoon(); this.emit();
    toast('אין חיבור — השינוי נשמר במכשיר ויישלח כשהחיבור יחזור', 'warn');
    return local;
  },
  async flushQueue() {
    if (!this.queue.length || !navigator.onLine || this._flushing) return;
    this._flushing = true;
    const rest = [];
    for (const item of this.queue) {
      try {
        if (item.baseVersion == null) {
          const { data, error } = await sb.from(item.table).insert({ ...item.values, id: item.id }).select().single();
          if (error) throw error; this.applyRow(item.table, data);
        } else {
          const v = { ...item.values }; delete v.id;
          const { data, error } = await sb.from(item.table).update(v).eq('id', item.id).eq('version', item.baseVersion).select().maybeSingle();
          if (error) throw error;
          if (!data) {
            const { data: theirs } = await sb.from(item.table).select('*').eq('id', item.id).maybeSingle();
            if (theirs) this.applyRow(item.table, theirs);
            this.conflicts.push({ table: item.table, mine: { ...theirs, ...item.values }, theirs });
          } else this.applyRow(item.table, data);
        }
      } catch (e) {
        if (/Failed to fetch|NetworkError/i.test(e.message || '')) rest.push(item);
        else toast('שינוי שנשמר במכשיר לא נשלח: ' + errText(e), 'err');
      }
    }
    this.queue = rest; await idb.set('queue', rest).catch(() => {});
    this._flushing = false;
    if (!rest.length) toast('השינויים שנשמרו במכשיר סונכרנו לשרת');
    this.emit();
  },
  async softDelete(table, row) { return this.save(table, { deleted_at: new Date().toISOString() }, row); },
  async restore(table, row) { return this.save(table, { deleted_at: null }, row); },
  async clearLocal() { await idb.del('snapshot').catch(() => {}); await idb.del('queue').catch(() => {}); },
};

async function fetchAll(table) {
  const out = []; const step = 1000;
  for (let from = 0; ; from += step) {
    const { data, error } = await sb.from(table).select('*').range(from, from + step - 1);
    if (error) throw error;
    out.push(...data);
    if (data.length < step) break;
  }
  return out;
}

export function useStore() {
  const [, setN] = useState(0);
  useEffect(() => { const f = () => setN(n => n + 1); store.listeners.add(f); return () => store.listeners.delete(f); }, []);
  return store;
}

// ---------- ניתוב פשוט לפי # ----------
export function useRoute() {
  const get = () => (location.hash.replace(/^#\/?/, '') || 'dashboard').split('?')[0].split('/');
  const [r, setR] = useState(get());
  useEffect(() => { const f = () => { setR(get()); window.scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return r;
}
export const go = path => { location.hash = '#/' + path; };

// ---------- חיפוש עברית/אנגלית: התאמה של כל המילים, בלי תלות ברישיות ובניקוד ----------
export const norm = s => String(s ?? '').toLowerCase().replace(/[\u0591-\u05C7]/g, '').replace(/[״"׳']/g, '');
export function matches(obj, q, keys) {
  if (!q) return true;
  const hay = norm(keys ? keys.map(k => obj[k]).join(' ') : Object.values(obj).join(' '));
  return norm(q).split(/\s+/).filter(Boolean).every(w => hay.includes(w));
}

// ---------- הורדת קובץ ----------
export function downloadBlob(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
