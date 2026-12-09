// חוות דעת של מודלי AI (ג'מיני, ChatGPT, Claude…) על מצב נתון – מקושרות לאירוע בציר הזמן ו/או למסמך.
// טבלה חדשה ai_opinions (לא נוגעת בטבלאות הקיימות). מוצגות תמיד עם הסתייגות: זו לא חוות דעת של רופא.
import { html, useState, useEffect, store, useStore, sb, fmtDate, toast, errText } from './lib.js';
import { openModal, closeModal, PageHead, Empty, AddBtn } from './components.js';

export const AI_MODELS = ['Gemini', 'ChatGPT', 'Claude', 'אחר'];
const MODEL_ICON = { Gemini: '✨', ChatGPT: '🟢', Claude: '🤖' };
export const modelIcon = m => MODEL_ICON[m] || '🧠';

const st = { rows: [], loaded: false, listeners: new Set() };
const emit = () => st.listeners.forEach(f => f());
const upsert = r => { st.rows = [r, ...st.rows.filter(x => x.id !== r.id)].filter(x => !x.deleted_at); };

export async function startAi() {
  if (!store.me || st.loaded || !store.can('read')) return;
  st.loaded = true;
  const { data } = await sb.from('ai_opinions').select('*').is('deleted_at', null).order('opinion_date', { ascending: false }).limit(500);
  st.rows = data || []; emit();
  sb.channel('ai-opinions').on('postgres_changes', { event: '*', schema: 'public', table: 'ai_opinions' }, p => {
    if (p.eventType === 'DELETE') st.rows = st.rows.filter(r => r.id !== p.old.id); else upsert(p.new);
    emit();
  }).subscribe();
}
export function useAi() {
  const [, setN] = useState(0);
  useEffect(() => { startAi(); const f = () => setN(n => n + 1); st.listeners.add(f); return () => st.listeners.delete(f); }, []);
  return st.rows;
}

const Disclaimer = () => html`<p class="ai-warn">⚠ פרשנות של מודל בינה מלאכותית – לא חוות דעת של רופא. ייתכנו בה טעויות. כל החלטה רפואית – רק מול הרופא המטפל.</p>`;

function Form({ row, defaults }) {
  const v0 = row || { model: 'Gemini', opinion_date: new Date().toISOString().slice(0, 10), ...defaults };
  const [v, setV] = useState({ model: v0.model, title: v0.title || '', body: v0.body || '', question: v0.question || '', opinion_date: v0.opinion_date, event_id: v0.event_id || '', document_id: v0.document_id || '' });
  const [busy, setBusy] = useState(false);
  const set = k => e => setV({ ...v, [k]: e.target.value });
  const events = store.rows('events').slice().sort((a, b) => b.event_date.localeCompare(a.event_date));
  const docs = store.rows('documents').filter(d => !v.event_id || d.event_id === v.event_id);
  const ev = v.event_id && store.get('events', v.event_id);
  // דוגמאות שמתאימות לאירוע שנבחר – אפשר להכניס בלחיצה במקום להקליד
  const exTitle = ev ? `פרשנות ${v.model || 'AI'}: ${ev.title || 'אירוע'} (${fmtDate(ev.event_date)})` : 'למשל: השוואת MRI מוח 12/2026 מול 06/2026';
  const exQuestion = ev ? `תסביר לי בשפה פשוטה את התוצאות של "${ev.title || 'הבדיקה'}" מ־${fmtDate(ev.event_date)}, ותשווה לבדיקה הקודמת מאותו סוג. מה השתנה ומה נשאר יציב?` : 'תסביר לי בשפה פשוטה את התוצאות, ותשווה לבדיקה הקודמת מאותו סוג. מה השתנה ומה נשאר יציב?';
  const ExBtn = ({ k, text }) => html`<button type="button" class="btn small ex-btn" onClick=${() => setV({ ...v, [k]: text.replace(/^למשל:\s*/, '') })}>⤵ להכניס את הדוגמה</button>`;
  async function save(e) {
    e.preventDefault();
    if (!v.title.trim() || !v.body.trim()) { toast('צריך כותרת ותוכן', 'err'); return; }
    setBusy(true);
    const vals = { ...v, title: v.title.trim(), model: v.model.trim() || 'אחר', question: v.question.trim() || null, event_id: v.event_id || null, document_id: v.document_id || null };
    const q = row ? sb.from('ai_opinions').update({ ...vals, updated_at: new Date().toISOString(), updated_by: store.me.email }).eq('id', row.id)
      : sb.from('ai_opinions').insert({ ...vals, created_by: store.me.email });
    const { data, error } = await q.select().single();
    setBusy(false);
    if (error) { toast(errText(error), 'err'); return; }
    upsert(data); emit(); closeModal(); toast('חוות הדעת נשמרה ✓');
    location.hash = '#/ai/' + data.id;
  }
  return html`<form class="ai-form" onSubmit=${save}>
    <div class="form-grid">
      <label class="field"><span>מודל</span><input list="ai-models" value=${v.model} onInput=${set('model')} /></label>
      <datalist id="ai-models">${AI_MODELS.map(m => html`<option value=${m} />`)}</datalist>
      <label class="field"><span>תאריך</span><input type="date" value=${v.opinion_date} onInput=${set('opinion_date')} /></label>
      <label class="field span2"><span>כותרת<b class="req"> *</b></span><input value=${v.title} onInput=${set('title')} placeholder=${exTitle} /></label>
      ${!v.title && html`<div class="span2 ex-row"><${ExBtn} k="title" text=${exTitle} /></div>`}
      <label class="field span2"><span>קשור לאירוע בציר הזמן</span><select value=${v.event_id} onChange=${e => setV({ ...v, event_id: e.target.value, document_id: '' })}>
        <option value="">— ללא —</option>${events.map(x => html`<option value=${x.id}>${fmtDate(x.event_date)} · ${x.title || ''}</option>`)}</select></label>
      <label class="field span2"><span>קשור למסמך</span><select value=${v.document_id} onChange=${set('document_id')}>
        <option value="">— ללא —</option>${docs.map(x => html`<option value=${x.id}>${x.title}</option>`)}</select></label>
      <label class="field span2"><span>מה שאלנו את המודל (לא חובה)</span><textarea rows="2" value=${v.question} onInput=${set('question')} placeholder=${exQuestion}></textarea></label>
      ${!v.question && html`<div class="span2 ex-row"><${ExBtn} k="question" text=${exQuestion} /><button type="button" class="btn small ex-btn" onClick=${() => { navigator.clipboard?.writeText(exQuestion).then(() => toast('השאלה הועתקה – אפשר להדביק אותה בג׳מיני 📋')); }}>📋 העתקה לשאול את ג׳מיני</button></div>`}
      <label class="field span2"><span>חוות הדעת – הדביקו כאן את התשובה<b class="req"> *</b></span><textarea rows="12" value=${v.body} onInput=${set('body')}></textarea></label>
    </div>
    <div class="form-actions"><button class="btn primary" disabled=${busy}>${busy ? 'שומר…' : 'שמירה'}</button><button type="button" class="btn" onClick=${closeModal}>ביטול</button></div>
  </form>`;
}
export const editAi = (row, defaults = {}) => openModal(row ? 'עריכת חוות דעת AI' : '🧠 חוות דעת AI חדשה', html`<${Form} row=${row} defaults=${defaults} />`, { wide: true });

async function remove(r) {
  if (!confirm(`להעביר את "${r.title}" לסל המחזור?`)) return;
  const { error } = await sb.from('ai_opinions').update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString(), updated_by: store.me.email }).eq('id', r.id);
  if (error) { toast(errText(error), 'err'); return; }
  st.rows = st.rows.filter(x => x.id !== r.id); emit(); location.hash = '#/ai';
}

// קישור קטן – מוצג באירוע, ליד המסמכים
export const AiChip = ({ r }) => html`<a class="ai-chip" href=${'#/ai/' + r.id} onClick=${e => e.stopPropagation()}>${modelIcon(r.model)} ${r.model}: ${r.title}</a>`;

// כרטיס בתוך מסך האירוע
export function AiForEvent({ eventId, docIds = [] }) {
  const rows = useAi().filter(r => r.event_id === eventId || (r.document_id && docIds.includes(r.document_id)));
  const s = useStore();
  return html`<section class="card ai-card">
    <div class="card-head"><h2>🧠 פרשנות AI (${rows.length})</h2>${s.can('write') && html`<button class="btn small" onClick=${() => editAi(null, { event_id: eventId })}>＋ הוספה</button>`}</div>
    ${rows.length ? html`<div class="doc-chips">${rows.map(r => html`<${AiChip} r=${r} />`)}</div>`
      : html`<p class="muted">אין עדיין. אפשר להדביק כאן מה ג'מיני או מודל אחר כתבו על האירוע הזה.</p>`}
  </section>`;
}
export const aiCountFor = id => st.rows.filter(r => r.event_id === id).length;

function View({ id }) {
  const s = useStore();
  const rows = useAi();
  const r = rows.find(x => x.id === id);
  if (!r) return html`<${Empty}>${st.loaded ? 'חוות הדעת לא נמצאה.' : 'טוען…'} <a href="#/ai">לכל חוות הדעת</a></${Empty}>`;
  const ev = r.event_id && s.get('events', r.event_id);
  const doc = r.document_id && s.get('documents', r.document_id);
  return html`
  <a href="#/ai" class="back">→ לכל חוות הדעת</a>
  <${PageHead} title=${`${modelIcon(r.model)} ${r.title}`} sub=${`${r.model} · ${fmtDate(r.opinion_date)} · הוכנס ע״י ${store.userName(r.created_by) || r.created_by}`}>
    ${s.can('write') && html`<button class="btn primary" onClick=${() => editAi(r)}>✎ עריכה</button><button class="btn" onClick=${() => remove(r)}>🗑</button>`}
  </${PageHead}>
  <${Disclaimer} />
  ${(ev || doc) && html`<div class="ai-links">${ev && html`<a class="doc-chip" href=${'#/timeline/' + ev.id}>📜 האירוע: ${fmtDate(ev.event_date)} · ${ev.title}</a>`}
    ${doc && html`<a class="doc-chip" href=${'#/documents'} onClick=${async e => { e.preventDefault(); (await import('./pages/documents.js')).openDoc(doc); }}>📎 המסמך: ${doc.title}</a>`}</div>`}
  ${r.question && html`<section class="card"><h3 class="sub">השאלה שנשאלה</h3><p class="pre">${r.question}</p></section>`}
  <section class="card ai-body"><p class="pre">${r.body}</p></section>`;
}

export function AiOpinions({ route }) {
  const rows = useAi();
  const s = useStore();
  if (route[1]) return html`<${View} id=${route[1]} />`;
  return html`
  <${PageHead} title="🧠 חוות דעת AI" sub="פרשנויות של ג'מיני, ChatGPT ומודלים אחרים על בדיקות ומצבים – מקושרות לאירוע ולמסמך המקורי">
    <${AddBtn} onClick=${() => editAi(null)}>חוות דעת</${AddBtn}>
  </${PageHead}>
  <${Disclaimer} />
  ${rows.length ? html`<ul class="list">${rows.map(r => { const ev = r.event_id && s.get('events', r.event_id); return html`
    <li class="row-item" onClick=${() => location.hash = '#/ai/' + r.id}><span class="ri-icon">${modelIcon(r.model)}</span>
      <div class="ri-main"><b>${r.title}</b><small>${[r.model, fmtDate(r.opinion_date), ev && '📜 ' + (ev.title || fmtDate(ev.event_date))].filter(Boolean).join(' · ')}</small>
      <p class="tl-snip">${r.body.slice(0, 180)}${r.body.length > 180 ? '…' : ''}</p></div></li>`; })}</ul>`
    : html`<${Empty}>${st.loaded ? 'עדיין אין חוות דעת. לחצו "＋ חוות דעת" והדביקו את מה שהמודל כתב.' : 'טוען…'}</${Empty}>`}`;
}
