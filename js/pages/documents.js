import { html, useState, useRef, useStore, store, sb, fmtDate, fmtSize, HEB_MONTHS, matches, toast, errText, todayISO, taskDate, downloadBlob } from '../lib.js';
import { DOC_CATEGORIES } from '../schema.js';
import { PageHead, editRecord, deleteRecord, refLabel, Empty, Search, openModal, closeModal, Field, confirmDialog } from '../components.js';

const BUCKET = 'documents';
const ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.rtf,.jpg,.jpeg,.png,.heic,.heif,.webp,.gif,.tif,.tiff,image/*,application/pdf';
const fileIcon = m => !m ? '📄' : m.includes('pdf') ? '📕' : m.startsWith('image/') ? '🖼️' : /word|document/.test(m) ? '📘' : /sheet|excel|csv/.test(m) ? '📗' : '📄';

async function sha256(file) {
  const buf = await file.arrayBuffer();
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// כיווץ צילום מהמצלמה (רק כשהמשתמש בחר בכך) — כדי לחסוך מקום באחסון החינמי
async function compressImage(file, maxSide = 2200, quality = 0.85) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 800 * 1024) return file;
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', quality));
  if (!blob || blob.size >= file.size) return file;
  return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
}

const guessCategory = name => {
  const n = name.toLowerCase();
  if (/pet/.test(n)) return 'PET-CT';
  if (/\bct\b|סי.?טי/.test(n)) return 'CT';
  if (/דם|blood|cbc|מעבדה|lab/.test(n)) return 'בדיקות דם';
  if (/אשפוז|שחרור/.test(n)) return 'סיכום אשפוז';
  if (/ביקור|visit/.test(n)) return 'סיכום ביקור';
  if (/הפני/.test(n)) return 'הפניה';
  if (/מרשם/.test(n)) return 'מרשם';
  if (/פתולוג|ביופסי/.test(n)) return 'פתולוגיה / ביופסיה';
  return null;
};
const guessDate = name => {
  let m = name.match(/(20\d\d)[-_.](\d\d)[-_.](\d\d)/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = name.match(/(\d\d)[-_.](\d\d)[-_.](20\d\d)/); if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  m = name.match(/(?:^|\D)(20\d\d)(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?:\D|$)/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
};

// שם קובץ שהטלפון נתן אוטומטית ולא אומר כלום על התוכן
const genericName = n => /^(img|image|dsc|pxl|photo|scan|screenshot|whatsapp|תמונה|סריקה|צילום מסך)?[\s_\-.()\d]*(wa\d+|at\s[\d.\s()]+)?$/i.test(n.replace(/\.[^.]+$/, '').replace(/^whatsapp image/i, 'whatsapp').trim());
// סוג המסמך כפי שמוצג: "אחר" מוחלף בפירוט שנכתב
export const docKind = d => d.category === 'אחר' && d.category_detail ? d.category_detail : d.category;

export async function openDoc(d, download = false) {
  const w = download ? null : window.open('', '_blank');
  try {
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(d.storage_path, 300, download ? { download: d.file_name } : undefined);
    if (error) throw error;
    if (w) w.location = data.signedUrl; else { const a = document.createElement('a'); a.href = data.signedUrl; a.click(); }
  } catch (e) { if (w) w.close(); toast('פתיחת המסמך נכשלה: ' + errText(e), 'err'); }
}

async function shareDoc(d) {
  const ok = await confirmDialog('שיתוף מסמך', `ייווצר קישור זמני למסמך "${d.title}", שתקף ל־7 ימים.\nכל מי שיקבל את הקישור יוכל לפתוח את המסמך הזה (ורק אותו) — מתאים לשליחה לרופא.\nבני משפחה מורשים לא צריכים קישור: הם רואים את המסמך באפליקציה.`, 'יצירת קישור');
  if (!ok) return;
  const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(d.storage_path, 7 * 86400);
  if (error) { toast(errText(error), 'err'); return; }
  try { await navigator.clipboard.writeText(data.signedUrl); toast('הקישור הועתק — אפשר להדביק במייל או בוואטסאפ'); }
  catch { openModal('קישור לשיתוף', html`<textarea readonly rows="4" dir="ltr" onFocus=${e => e.target.select()}>${data.signedUrl}</textarea>`); }
}

export const DocChip = ({ d, small }) => html`<button type="button" class=${'doc-chip ' + (small ? 'small' : '')} title=${d.file_name} onClick=${e => { e.stopPropagation(); openDoc(d); }}>
  ${fileIcon(d.mime_type)} ${d.title}${!small && d.doc_date ? html`<small> · ${fmtDate(d.doc_date)}</small>` : ''}</button>`;

// ---------- חלון העלאה ----------
function Uploader({ defaults }) {
  const [items, setItems] = useState([]);
  const [shared, setShared] = useState({ category: defaults.category || null, detail: '', doctor_id: defaults.doctor_id || null, institution_id: defaults.institution_id || null });
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef(); const camRef = useRef();

  async function addFiles(list, fromCamera = false) {
    const existing = store.rows('documents', { deleted: true });
    const added = [];
    let n = items.length;
    for (const file of list) {
      n++;
      const hash = await sha256(file);
      const dup = existing.find(d => d.sha256 === hash) || items.concat(added).find(i => i.hash === hash);
      added.push({
        key: Math.random(), file, hash, dup, compress: fromCamera,
        title: defaults.title && genericName(file.name) ? `${defaults.title} – מסמך ${n}` : file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'מסמך',
        doc_date: defaults.doc_date || guessDate(file.name) || (fromCamera ? todayISO() : null),
        category: guessCategory(file.name), detail: '', status: dup ? 'dup' : 'ready', skip: !!dup,
      });
    }
    setItems(x => [...x, ...added]);
  }
  const upd = (key, patch) => setItems(x => x.map(i => i.key === key ? { ...i, ...patch } : i));

  async function uploadAll() {
    if (!navigator.onLine) { toast('העלאת מסמכים דורשת חיבור לאינטרנט', 'err'); return; }
    setBusy(true); let ok = 0, fail = 0;
    for (const it of items) {
      if (it.skip || it.status === 'done') continue;
      upd(it.key, { status: 'uploading' });
      try {
        let file = it.file;
        if (it.compress) file = await compressImage(file);
        const id = crypto.randomUUID();
        const ext = (file.name.match(/\.([a-z0-9]{1,5})$/i) || [, 'bin'])[1].toLowerCase();
        const path = `${(it.doc_date || todayISO()).slice(0, 4)}/${id}.${ext}`;
        const { error: upErr } = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
        if (upErr) throw upErr;
        await store.save('documents', {
          id, title: it.title, doc_date: it.doc_date || null, category: it.category || shared.category,
          category_detail: (it.category === 'אחר' ? it.detail || shared.detail : !it.category && shared.category === 'אחר' ? shared.detail : '').trim() || null,
          doctor_id: shared.doctor_id, institution_id: shared.institution_id,
          event_id: defaults.event_id || null, task_id: defaults.task_id || null, cycle_id: defaults.cycle_id || null,
          storage_path: path, file_name: file.name, mime_type: file.type || null, size_bytes: file.size,
          sha256: file === it.file ? it.hash : await sha256(file), notes: it.compress && file !== it.file ? `צולם בטלפון וכווץ (המקור ${fmtSize(it.file.size)})` : null,
        });
        upd(it.key, { status: 'done' }); ok++;
      } catch (e) { upd(it.key, { status: 'error', err: errText(e) }); fail++; }
    }
    setBusy(false);
    if (ok) toast(`${ok} מסמכים הועלו בהצלחה`);
    if (fail) toast(`${fail} מסמכים נכשלו — אפשר לנסות שוב`, 'err');
    if (!fail) closeModal();
  }

  const todo = items.filter(i => !i.skip && i.status !== 'done').length;
  return html`<div class="uploader">
    ${defaults.task_id && html`<p class="note small">📅 המסמכים יקושרו לתור: <b>${defaults.title}</b>${defaults.doc_date ? ' · ' + fmtDate(defaults.doc_date) : ''}</p>`}
    <div class=${'dropzone ' + (drag ? 'over' : '')} onDragOver=${e => { e.preventDefault(); setDrag(true); }} onDragLeave=${() => setDrag(false)}
      onDrop=${e => { e.preventDefault(); setDrag(false); addFiles([...e.dataTransfer.files]); }}>
      <p><b>גוררים לכאן קבצים</b> מהמחשב, או:</p>
      <div class="form-actions center">
        <button type="button" class="btn primary" onClick=${() => fileRef.current.click()}>📂 בחירת קבצים</button>
        <button type="button" class="btn" onClick=${() => camRef.current.click()}>📷 צילום מסמך</button>
      </div>
      <p class="muted small">PDF, Word, Excel ותמונות · אפשר לבחור הרבה קבצים בבת אחת · עד 50MB לקובץ · הקובץ המקורי נשמר ללא שינוי</p>
      <input ref=${fileRef} type="file" multiple accept=${ACCEPT} hidden onChange=${e => { addFiles([...e.target.files]); e.target.value = ''; }} />
      <input ref=${camRef} type="file" accept="image/*" capture="environment" hidden onChange=${e => { addFiles([...e.target.files], true); e.target.value = ''; }} />
    </div>
    ${items.length > 0 && html`
      <fieldset class="shared"><legend>פרטים משותפים לכל הקבצים</legend><div class="form-grid">
        <${Field} f=${{ k: 'category', label: 'קטגוריה (אם לא זוהתה)', type: 'select', options: DOC_CATEGORIES }} value=${shared.category} onInput=${v => setShared({ ...shared, category: v })} />
        ${shared.category === 'אחר' && html`<${Field} f=${{ k: 'category_detail', label: 'מה זה בדיוק? (למשל: תוצאות בדיקת שיניים)', type: 'text' }} value=${shared.detail} onInput=${v => setShared({ ...shared, detail: v })} />`}
        <${Field} f=${{ k: 'doctor_id', label: 'רופא', type: 'ref', ref: 'doctors' }} value=${shared.doctor_id} onInput=${v => setShared({ ...shared, doctor_id: v })} />
        <${Field} f=${{ k: 'institution_id', label: 'מוסד', type: 'ref', ref: 'institutions' }} value=${shared.institution_id} onInput=${v => setShared({ ...shared, institution_id: v })} />
      </div></fieldset>
      <ul class="up-list">${items.map(it => html`<li class=${'up-item s-' + it.status}>
        <div class="up-name">${fileIcon(it.file.type)} <span dir="auto">${it.file.name}</span> <small class="muted">${fmtSize(it.file.size)}</small>
          ${it.status === 'done' && html`<b class="ok-text">✓ הועלה</b>`}${it.status === 'uploading' && html`<b>⏳ מעלה…</b>`}${it.status === 'error' && html`<b class="danger-text">✗ ${it.err}</b>`}</div>
        ${it.dup && html`<div class="note warn small">⚠️ נראה שהקובץ הזה כבר קיים במאגר${it.dup.title ? `: "${it.dup.title}"` : ''}. <label class="check inline"><input type="checkbox" checked=${!it.skip} onChange=${e => upd(it.key, { skip: !e.target.checked })} /> להעלות בכל זאת</label></div>`}
        ${it.status !== 'done' && html`<div class="up-fields">
          <input value=${it.title} onInput=${e => upd(it.key, { title: e.target.value })} aria-label="כותרת" placeholder="כותרת" />
          <input type="date" value=${it.doc_date || ''} onInput=${e => upd(it.key, { doc_date: e.target.value || null })} aria-label="תאריך המסמך" />
          <select value=${it.category || ''} onChange=${e => upd(it.key, { category: e.target.value || null })} aria-label="קטגוריה"><option value="">קטגוריה…</option>${DOC_CATEGORIES.map(c => html`<option>${c}</option>`)}</select>
          ${it.category === 'אחר' && html`<input class="up-detail" value=${it.detail} onInput=${e => upd(it.key, { detail: e.target.value })} aria-label="מה זה בדיוק" placeholder="מה זה בדיוק? למשל: תוצאות בדיקת שיניים" />`}
          ${it.file.type.startsWith('image/') && html`<label class="check inline small"><input type="checkbox" checked=${it.compress} onChange=${e => upd(it.key, { compress: e.target.checked })} /> כיווץ (חוסך מקום)</label>`}
          <button type="button" class="icon-btn" aria-label="הסרה" onClick=${() => setItems(x => x.filter(i => i.key !== it.key))}>✕</button>
        </div>`}
      </li>`)}</ul>
      <div class="form-actions sticky"><button class="btn primary" disabled=${busy || !todo} onClick=${uploadAll}>${busy ? 'מעלה…' : `העלאת ${todo} קבצים`}</button><button class="btn" onClick=${closeModal}>סגירה</button></div>`}
  </div>`;
}
export function uploadDialog(defaults = {}) {
  if (!store.can('write')) { toast('אין לך הרשאה להעלות מסמכים', 'warn'); return; }
  openModal('העלאת מסמכים', html`<${Uploader} defaults=${defaults} />`, { wide: true, sticky: true });
}

// ---------- מסמכים של תור ----------
export const apptDocs = t => store.rows('documents').filter(d => d.task_id === t.id);
export const uploadForAppt = t => uploadDialog({ task_id: t.id, event_id: t.related_event_id || null, title: t.title, doc_date: taskDate(t), doctor_id: t.doctor_id, institution_id: t.institution_id });

// ---------- מסך המסמכים ----------
export function Documents() {
  const s = useStore();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [doc, setDoc] = useState('');
  const [inst, setInst] = useState('');
  const [year, setYear] = useState('');
  const [group, setGroup] = useState('date');
  const [sel, setSel] = useState(new Set());
  const [zipping, setZipping] = useState(false);
  const [picking, setPicking] = useState(false);
  const [filt, setFilt] = useState(false);
  const all = s.rows('documents');
  const years = [...new Set(all.map(d => (d.doc_date || '').slice(0, 4)).filter(Boolean))].sort().reverse();
  const rows = all.filter(d => (!cat || d.category === cat) && (!doc || d.doctor_id === doc) && (!inst || d.institution_id === inst) && (!year || (d.doc_date || '').startsWith(year))
    && matches({ ...d, _d: refLabel('doctors', d.doctor_id), _i: refLabel('institutions', d.institution_id), _e: refLabel('events', d.event_id), _dt: fmtDate(d.doc_date), _t: d.task_id ? refLabel('tasks', d.task_id) : '' }, q))
    .sort((a, b) => (b.doc_date || '').localeCompare(a.doc_date || '') || b.created_at.localeCompare(a.created_at));
  const used = all.reduce((n, d) => n + (d.size_bytes || 0), 0);
  const toggle = id => setSel(x => { const n = new Set(x); n.has(id) ? n.delete(id) : n.add(id); return n; });

  async function zipSelected() {
    const list = rows.filter(d => sel.has(d.id)); if (!list.length) return;
    setZipping(true);
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip(); const names = new Set();
      for (const d of list) {
        const { data, error } = await sb.storage.from(BUCKET).download(d.storage_path); if (error) throw error;
        let n = `${d.doc_date || 'ללא-תאריך'} ${d.title}`.replace(/[\\/:*?"<>|]/g, '_') + (d.file_name.match(/\.[^.]+$/) || [''])[0];
        while (names.has(n)) n = n.replace(/(\.[^.]+)?$/, ' (2)$1'); names.add(n);
        zip.file(n, data);
      }
      downloadBlob(await zip.generateAsync({ type: 'blob' }), `מסמכים-${todayISO()}.zip`);
      toast(`${list.length} מסמכים הורדו`);
    } catch (e) { toast('ההורדה נכשלה: ' + errText(e), 'err'); }
    setZipping(false);
  }

  const monthName = d => d ? `${HEB_MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : 'ללא תאריך';
  const keyOf = d => group === 'date' ? monthName(d.doc_date) : group === 'category' ? (d.category || 'ללא קטגוריה') : group === 'doctor' ? (refLabel('doctors', d.doctor_id) || 'ללא רופא') : (refLabel('institutions', d.institution_id) || 'ללא מוסד');
  const groups = new Map();
  rows.forEach(d => { const k = keyOf(d); groups.has(k) ? groups.get(k).push(d) : groups.set(k, [d]); });
  const nFilt = [cat, doc, inst, year].filter(Boolean).length;
  const searching = !!q || nFilt > 0;
  const stopPicking = () => { setPicking(false); setSel(new Set()); };

  return html`
  <${PageHead} title="מאגר המסמכים" sub=${`${all.length} מסמכים · ${fmtSize(used)} מתוך 1GB באחסון החינמי`}>
    ${s.can('write') && html`<button class="btn primary" onClick=${() => uploadDialog()}>⬆ העלאת מסמכים</button>`}
  </${PageHead}>
  <div class="doc-bar">
    <${Search} value=${q} onInput=${setQ} placeholder="חיפוש מסמך…" />
    <button type="button" class=${'btn' + (nFilt ? ' primary' : '')} aria-expanded=${filt} onClick=${() => setFilt(!filt)}>סינון וסידור${nFilt ? ` (${nFilt})` : ''}</button>
    <button type="button" class="btn" onClick=${() => picking ? stopPicking() : setPicking(true)}>${picking ? 'ביטול בחירה' : 'בחירת כמה'}</button>
  </div>
  ${filt && html`<div class="filters">
    <select value=${cat} onChange=${e => setCat(e.target.value)} aria-label="קטגוריה"><option value="">כל הקטגוריות</option>${DOC_CATEGORIES.map(c => html`<option>${c}</option>`)}</select>
    <select value=${doc} onChange=${e => setDoc(e.target.value)} aria-label="רופא"><option value="">כל הרופאים</option>${s.rows('doctors').map(d => html`<option value=${d.id}>${d.full_name}</option>`)}</select>
    <select value=${inst} onChange=${e => setInst(e.target.value)} aria-label="מוסד"><option value="">כל המוסדות</option>${s.rows('institutions').map(d => html`<option value=${d.id}>${d.name}</option>`)}</select>
    <select value=${year} onChange=${e => setYear(e.target.value)} aria-label="שנה"><option value="">כל השנים</option>${years.map(y => html`<option>${y}</option>`)}</select>
    <select value=${group} onChange=${e => setGroup(e.target.value)} aria-label="קיבוץ"><option value="date">סידור לפי חודש</option><option value="category">לפי קטגוריה</option><option value="doctor">לפי רופא</option><option value="institution">לפי מוסד</option></select>
    ${nFilt > 0 && html`<button type="button" class="link small" onClick=${() => { setCat(''); setDoc(''); setInst(''); setYear(''); }}>ניקוי הסינון</button>`}
  </div>`}
  ${sel.size > 0 && html`<div class="selbar"><b>${sel.size} נבחרו</b><button class="btn small primary" disabled=${zipping} onClick=${zipSelected}>${zipping ? 'מכין…' : '⬇ הורדה כקובץ ZIP'}</button><button class="btn small" onClick=${() => setSel(new Set())}>ניקוי בחירה</button></div>`}
  ${rows.length ? [...groups].map(([g, list], i) => html`<${DocGroup} key=${group + g + searching + picking} title=${g} list=${list} startOpen=${searching || picking || i < 2 || groups.size < 4} picking=${picking} sel=${sel} toggle=${toggle}
      pickAll=${() => setSel(x => { const n = new Set(x); list.forEach(d => n.add(d.id)); return n; })} />`)
    : html`<${Empty}>${all.length ? 'לא נמצאו מסמכים שמתאימים לסינון' : 'עדיין לא הועלו מסמכים. אפשר לגרור לכאן קבצים מהמחשב או לצלם מסמך בטלפון.'}</${Empty}>`}`;
}

// קבוצה מתקפלת: רק הקבוצות החדשות פתוחות, השאר נפתחות בלחיצה
function DocGroup({ title, list, startOpen, picking, sel, toggle, pickAll }) {
  const [open, setOpen] = useState(startOpen);
  return html`<section class="doc-group">
    <h2><button type="button" class="dg-head" aria-expanded=${open} onClick=${() => setOpen(!open)}><i aria-hidden="true">${open ? '▾' : '◂'}</i> ${title} <small>${list.length === 1 ? 'מסמך אחד' : list.length + ' מסמכים'}</small></button>
      ${picking && open && html`<button type="button" class="link small" onClick=${pickAll}>בחירת כולם</button>`}</h2>
    ${open && html`<ul class="doc-list">${list.map(d => html`<${DocRow} key=${d.id} d=${d} picking=${picking} on=${sel.has(d.id)} toggle=${toggle} />`)}</ul>`}
  </section>`;
}

// שורה אחת נקייה: שם, תאריך וסוג. לחיצה פותחת את המסמך, ו"⋯" פותח את הפרטים והפעולות
function DocRow({ d, picking, on, toggle }) {
  const [more, setMore] = useState(false);
  const write = store.can('write');
  const task = d.task_id && store.get('tasks', d.task_id);
  const facts = [refLabel('doctors', d.doctor_id), refLabel('institutions', d.institution_id), fmtSize(d.size_bytes), 'הועלה ע״י ' + store.userName(d.created_by)].filter(Boolean).join(' · ');
  return html`<li class=${'doc-row' + (on ? ' sel' : '') + (more ? ' open' : '')}>
    <div class="dr-line">
      ${picking && html`<input type="checkbox" checked=${on} onChange=${() => toggle(d.id)} aria-label=${'בחירת ' + d.title} />`}
      <button type="button" class="dr-open" title="פתיחת המסמך" onClick=${() => picking ? toggle(d.id) : openDoc(d)}>
        <span class="doc-ic" aria-hidden="true">${fileIcon(d.mime_type)}</span>
        <span class="dr-t"><b>${d.title}</b><small>${d.doc_date ? fmtDate(d.doc_date) : 'ללא תאריך'}${docKind(d) ? html` <span class="dr-kind">${docKind(d)}</span>` : ''}</small></span></button>
      <button type="button" class="icon-btn dr-more" aria-expanded=${more} aria-label=${'פרטים ופעולות: ' + d.title} title="פרטים ופעולות" onClick=${() => setMore(!more)}>⋯</button>
    </div>
    ${more && html`<div class="dr-x">
      <small>${facts}</small>
      ${task && html`<small>📅 מהתור: ${task.title}</small>`}
      ${d.event_id && html`<small>🔗 <a href=${'#/timeline/' + d.event_id}>${refLabel('events', d.event_id)}</a></small>`}
      ${d.cycle_id && html`<small>💉 ${refLabel('treatment_cycles', d.cycle_id)}</small>`}
      ${d.notes && html`<small class="pre">${d.notes}</small>`}
      <div class="dr-acts">
        <button class="btn small primary" onClick=${() => openDoc(d)}>👁 פתיחה</button>
        <button class="btn small" onClick=${() => openDoc(d, true)}>⬇ הורדה</button>
        <button class="btn small" onClick=${() => shareDoc(d)}>🔗 שיתוף</button>
        ${write && html`<button class="btn small" onClick=${() => editRecord('documents', d)}>✎ עריכה</button>
        <button class="btn small" onClick=${() => deleteRecord('documents', d, d.title)}>🗑 לסל</button>`}
      </div></div>`}
  </li>`;
}
