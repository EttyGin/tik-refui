import { html, useState, useStore, store, sb, fmtDate, fmtDateTime, fmtSize, toast, errText, todayISO, downloadBlob } from '../lib.js';
import { ALL_TABLES, TABLES, TABLE_LABELS } from '../schema.js';
import { PageHead } from '../components.js';
import { refLabel } from '../components.js';
import { APP_VERSION } from '../config.js';

const csvCell = v => { if (v == null) return ''; const s = Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

// CSV עם כותרות בעברית ושמות במקום מזהים — נפתח ישר באקסל
function toCSV(table, rows) {
  const def = TABLES[table];
  const fields = def ? def.fields : [];
  const head = ['מזהה', ...fields.map(f => f.label), 'נוצר', 'נוצר ע״י', 'עודכן', 'עודכן ע״י', 'גרסה', 'נמחק'];
  const lines = [head.map(csvCell).join(',')];
  rows.forEach(r => lines.push([r.id, ...fields.map(f => f.type === 'ref' ? refLabel(f.ref, r[f.k]) : r[f.k]), r.created_at, r.created_by, r.updated_at, r.updated_by, r.version, r.deleted_at].map(csvCell).join(',')));
  return '﻿' + lines.join('\r\n');
}

export function Settings() {
  const s = useStore();
  const [busy, setBusy] = useState('');
  const [withFiles, setWithFiles] = useState(true);
  const docs = s.rows('documents', { deleted: true });
  const size = docs.reduce((n, d) => n + (d.size_bytes || 0), 0);

  async function fullExport() {
    setBusy('מכין גיבוי…');
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      const stamp = todayISO();
      const data = {};
      for (const t of ALL_TABLES) {
        // שליפה טרייה מהשרת, כולל רשומות בסל המחזור
        const out = []; for (let from = 0; ; from += 1000) { const { data: d, error } = await sb.from(t).select('*').range(from, from + 999); if (error) throw error; out.push(...d); if (d.length < 1000) break; }
        data[t] = out;
        zip.file(`טבלאות-CSV/${TABLE_LABELS[t]}.csv`, toCSV(t, out));
      }
      const { data: users } = await sb.from('allowed_emails').select('*');
      data.allowed_emails = users || [];
      setBusy('מוריד את יומן השינויים…');
      const audit = []; for (let from = 0; ; from += 1000) { const { data: d, error } = await sb.from('audit_log').select('*').order('id').range(from, from + 999); if (error) throw error; audit.push(...d); if (d.length < 1000) break; }
      data.audit_log = audit;
      zip.file('database.json', JSON.stringify({ format: 'family-medical-record', version: 1, exported_at: new Date().toISOString(), exported_by: s.me.email, tables: data }, null, 1));
      if (withFiles) {
        let i = 0;
        for (const d of data.documents) {
          setBusy(`מוריד מסמכים ${++i}/${data.documents.length}…`);
          const { data: blob, error } = await sb.storage.from('documents').download(d.storage_path);
          if (error) throw new Error(`המסמך "${d.title}": ${error.message}`);
          zip.file(`מסמכים-מקוריים/${d.storage_path}`, blob);
        }
        const mem = (data.memories || []).filter(m => m.storage_path);
        let j = 0;
        for (const m of mem) {
          setBusy(`מוריד תמונות וכתבים ${++j}/${mem.length}…`);
          const { data: blob, error } = await sb.storage.from('memories').download(m.storage_path);
          if (error) throw new Error(`"${m.title || m.file_name}": ${error.message}`);
          zip.file(`אלבום-וכתבים/${m.storage_path}`, blob);
        }
      }
      zip.file('קרא-אותי.txt', `גיבוי מלא של התיק הרפואי המשפחתי\nתאריך: ${fmtDateTime(new Date().toISOString())}\n\n• database.json – כל הנתונים במבנה מלא (לשחזור או להעברה למערכת אחרת)\n• טבלאות-CSV – כל טבלה כקובץ שנפתח באקסל\n• מסמכים-מקוריים – הקבצים המקוריים, לפי הנתיב שמופיע בעמודה storage_path\n\nמומלץ לשמור את הקובץ במקום מוגן (למשל תיקייה פרטית בגוגל דרייב) כי הוא מכיל מידע רפואי רגיש.`);
      setBusy('דוחס…');
      const blob = await zip.generateAsync({ type: 'blob' }, m => setBusy(`דוחס… ${Math.round(m.percent)}%`));
      downloadBlob(blob, `גיבוי-תיק-רפואי-${stamp}.zip`);
      localStorage.setItem('lastBackup', new Date().toISOString());
      toast('הגיבוי הורד בהצלחה');
    } catch (e) { toast('הגיבוי נכשל: ' + errText(e), 'err'); }
    setBusy('');
  }

  const last = localStorage.getItem('lastBackup');
  const daysSince = last ? Math.floor((Date.now() - new Date(last)) / 86400000) : null;
  return html`
  <${PageHead} title="גיבוי, ייצוא והגדרות" />
  <section class="card">
    <h2>💾 גיבוי מלא והורדת כל המאגר</h2>
    <p>יוצר קובץ ZIP אחד עם <b>כל</b> המידע: כל הטבלאות (JSON לשחזור + CSV לאקסל), יומן השינויים המלא, ו־(לבחירה) כל המסמכים המקוריים.
      כך המידע תמיד בידיים שלכם ואפשר להעביר אותו לכל מערכת אחרת.</p>
    <div class="note warn small">בתוכנית החינמית של Supabase <b>אין גיבוי אוטומטי בצד השרת</b>. לכן חשוב להוריד גיבוי מלא באופן קבוע — מומלץ פעם בשבוע, ותמיד אחרי הזנה גדולה של מידע.
      ${last ? html` הגיבוי האחרון מהמכשיר הזה: <b>${fmtDate(last)}</b> (לפני ${daysSince} ימים).` : ' עדיין לא בוצע גיבוי מהמכשיר הזה.'}</div>
    <label class="check"><input type="checkbox" checked=${withFiles} onChange=${e => setWithFiles(e.target.checked)} /> לכלול את המסמכים המקוריים (${docs.length} קבצים, ${fmtSize(size)})</label>
    <div class="form-actions"><button class="btn primary" disabled=${!!busy || !s.can('read')} onClick=${fullExport}>${busy || '⬇ הורדת גיבוי מלא'}</button></div>
  </section>
  <section class="card">
    <h2>📊 ייצוא טבלה בודדת לאקסל</h2>
    <div class="chips-btns">${ALL_TABLES.filter(t => t !== 'patient_profile').map(t => html`<button class="btn small" onClick=${() => downloadBlob(new Blob([toCSV(t, s.rows(t))], { type: 'text/csv;charset=utf-8' }), `${TABLE_LABELS[t]}-${todayISO()}.csv`)}>${TABLE_LABELS[t]} (${s.rows(t).length})</button>`)}</div>
    <p class="muted small">דוחות PDF מעוצבים (תיק רפואי מלא, סיכום טיפולים, הכנה לפגישה) יתווספו בשלב הבא.</p>
  </section>
  <section class="card">
    <h2>📱 התקנה כאפליקציה</h2>
    <ul>
      <li><b>במחשב (Windows):</b> פותחים את האתר בכרום או ב־Edge ← בשורת הכתובת לוחצים על סמל ההתקנה (מסך עם חץ) ← "התקנה". האפליקציה תיפתח בחלון משלה עם סמל בשולחן העבודה.</li>
      <li><b>בטלפון אנדרואיד:</b> פותחים את האתר בכרום ← תפריט ⋮ ← "התקנת אפליקציה" / "הוספה למסך הבית".</li>
    </ul>
  </section>
  <section class="card">
    <h2>ℹ️ מידע על המערכת</h2>
    <dl class="kv"><dt>גרסה</dt><dd>${APP_VERSION}</dd><dt>משתמש מחובר</dt><dd dir="ltr" class="ltr">${s.me.email}</dd><dt>הרשאה</dt><dd>${s.me.role}</dd>
      <dt>סנכרון אחרון</dt><dd>${fmtDateTime(s.lastSync)}</dd><dt>שינויים שממתינים במכשיר</dt><dd>${s.queue.length}</dd>
      <dt>מסמכים באחסון</dt><dd>${fmtSize(size)} מתוך 1GB</dd></dl>
    <div class="form-actions"><button class="btn" onClick=${async () => { await store.clearLocal(); location.reload(); }}>🔄 טעינה מחדש מהשרת</button></div>
  </section>`;
}
