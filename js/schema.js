// הגדרת השדות של כל סוג רשומה — משמשת את הטפסים, התצוגות והייצוא.
// type: text | textarea | date | time | datetime | select | bool | ref | number | email | tel | days

export const SOURCE_TYPES = [
  ['document', 'מסמך רפואי רשמי'],
  ['doctor', 'החלטה / דברי רופא'],
  ['family', 'דיווח משפחתי'],
  ['ai', 'ניתוח AI'],
];
export const VERIFICATION = [
  ['verified', 'מאומת'],
  ['pending', 'ממתין לאישור'],
  ['uncertain', 'לא ודאי'],
  ['conflicting', 'סותר'],
  ['missing', 'חסר מידע'],
];

export const EVENT_TYPES = [
  ['diagnosis', 'גילוי המחלה / אבחנה', '🩺'],
  ['oncologist', 'ביקור אונקולוג', '👨‍⚕️'],
  ['specialist', 'ביקור רופא מומחה', '👨‍⚕️'],
  ['private', 'ביקור רופא פרטי', '💼'],
  ['family_doctor', 'ביקור רופא משפחה', '🏥'],
  ['chemo', 'טיפול כימותרפיה', '💉'],
  ['immuno', 'טיפול אימונותרפיה', '💉'],
  ['other_treatment', 'טיפול אחר', '💊'],
  ['blood_test', 'בדיקת דם', '🧪'],
  ['pet_ct', 'בדיקת PET-CT', '🔬'],
  ['ct', 'בדיקת CT', '🔬'],
  ['imaging', 'בדיקת הדמיה אחרת', '🔬'],
  ['hospitalization', 'אשפוז', '🛏️'],
  ['er', 'ביקור במיון', '🚑'],
  ['phone_call', 'שיחת טלפון עם רופא', '📞'],
  ['consultation', 'ייעוץ רפואי', '🗣️'],
  ['results', 'קבלת תוצאות', '📄'],
  ['decision', 'החלטה רפואית', '⚖️'],
  ['recommendation', 'המלצה להמשך טיפול', '📌'],
  ['other', 'אירוע אחר', '•'],
];

export const TASK_KINDS = [
  ['doctor_appt', 'תור לרופא', '👨‍⚕️'],
  ['treatment', 'טיפול מתוכנן', '💉'],
  ['blood_test', 'בדיקת דם', '🧪'],
  ['pet_ct', 'PET-CT', '🔬'],
  ['ct', 'CT', '🔬'],
  ['followup', 'בדיקת מעקב', '🔁'],
  ['private', 'פגישה עם רופא פרטי', '💼'],
  ['results', 'קבלת תוצאות', '📄'],
  ['call', 'שיחה עם מרפאה', '📞'],
  ['get_document', 'השגת מסמך', '📁'],
  ['schedule', 'לקבוע תור / בדיקה', '📅'],
  ['question', 'שאלה לרופא', '❓'],
  ['task', 'משימה אחרת', '✔️'],
  ['notice', 'מידע חשוב / אזהרה (לא משימה)', '⚠️'],
];
export const TASK_STATUS = [
  ['pending', 'ממתין'],
  ['scheduled', 'נקבע'],
  ['done', 'בוצע'],
  ['postponed', 'נדחה'],
  ['cancelled', 'בוטל'],
];

export const CYCLE_STATUS = [
  ['planned', 'מתוכנן'],
  ['given', 'ניתן'],
  ['postponed', 'נדחה'],
  ['cancelled', 'בוטל'],
];
export const LINE_STATUS = [
  ['planned', 'מתוכנן'],
  ['active', 'פעיל'],
  ['completed', 'הסתיים'],
  ['stopped', 'הופסק'],
];
export const TREATMENT_TYPES = ['כימותרפיה', 'אימונותרפיה', 'טיפול ביולוגי / ממוקד', 'שילוב כימו + אימונו', 'הקרנות', 'ניתוח', 'טיפול הורמונלי', 'אחר'];
export const DOC_CATEGORIES = [
  'סיכום ביקור', 'סיכום אשפוז', 'מכתב רופא', 'בדיקות דם', 'PET-CT', 'CT', 'הדמיה אחרת', 'פתולוגיה / ביופסיה',
  'הפניה', 'מרשם', 'סיכום טיפול', 'חוות דעת פרטית', 'טופס / אישור (טופס 17 וכד׳)', 'ביטוח / זכויות', 'אחר',
];
export const INSTITUTION_KINDS = ['בית חולים', 'מרפאה / מכון', 'קופת חולים', 'מכון בדיקות', 'מרפאה פרטית', 'אחר'];
export const CONTACT_CATEGORIES = ['אונקולוג', 'רופא משפחה', 'רופא פרטי', 'אחות מתאמת', 'בית חולים', 'מכון בדיקות', 'מרפאה', 'מזכירות', 'ביטוח / זכויות', 'אחר'];
export const ROLES = [
  ['admin', 'מנהל מערכת – הרשאות מלאות'],
  ['member', 'בן משפחה מורשה – צפייה והוספה'],
  ['viewer', 'צפייה בלבד'],
  ['limited', 'מוגבל – יומן, משימות ורופאים בלבד'],
];

const verifFields = [
  { k: 'source_type', label: 'מקור המידע', type: 'select', options: SOURCE_TYPES, def: 'family' },
  { k: 'verification', label: 'סטטוס אימות', type: 'select', options: VERIFICATION, def: 'verified' },
];

export const TABLES = {
  patient_profile: {
    label: 'פרטי המטופל', fields: [
      { k: 'full_name', label: 'שם מלא', type: 'text' },
      { k: 'birth_date', label: 'תאריך לידה', type: 'date' },
      { k: 'id_number', label: 'מספר זהות', type: 'text' },
      { k: 'hmo', label: 'קופת חולים', type: 'text' },
      { k: 'diagnosis', label: 'האבחנה', type: 'text' },
      { k: 'diagnosis_date', label: 'תאריך גילוי המחלה', type: 'date' },
      { k: 'diagnosis_details', label: 'פרטי האבחנה (שלב, פתולוגיה, מיקום)', type: 'textarea' },
      { k: 'allergies', label: 'רגישויות ואלרגיות', type: 'textarea' },
      { k: 'blood_type', label: 'סוג דם', type: 'text' },
      { k: 'background_conditions', label: 'מחלות רקע', type: 'textarea' },
      { k: 'current_status', label: 'סיכום מצב נוכחי (כפי שתועד)', type: 'textarea' },
      { k: 'open_questions', label: 'שאלות פתוחות / דברים לבירור', type: 'textarea' },
      { k: 'notes', label: 'הערות', type: 'textarea' },
    ],
  },
  events: {
    label: 'אירוע רפואי', fields: [
      { k: 'event_date', label: 'תאריך', type: 'date', required: true },
      { k: 'event_time', label: 'שעה', type: 'time' },
      { k: 'event_type', label: 'סוג האירוע', type: 'select', options: EVENT_TYPES, required: true, def: 'oncologist' },
      { k: 'title', label: 'כותרת קצרה', type: 'text' },
      { k: 'doctor_id', label: 'רופא', type: 'ref', ref: 'doctors' },
      { k: 'institution_id', label: 'מוסד רפואי', type: 'ref', ref: 'institutions' },
      { k: 'purpose', label: 'מטרת הביקור / הטיפול', type: 'textarea' },
      { k: 'what_done', label: 'מה נעשה בפועל', type: 'textarea' },
      { k: 'doctor_said', label: 'מה אמר הרופא', type: 'textarea' },
      { k: 'summary', label: 'תמצית הדברים', type: 'textarea' },
      { k: 'conclusions', label: 'מסקנות', type: 'textarea' },
      { k: 'recommendations', label: 'המלצות', type: 'textarea' },
      { k: 'tests_required', label: 'בדיקות שנדרשו', type: 'textarea' },
      { k: 'treatments_recommended', label: 'טיפולים שהומלצו', type: 'textarea' },
      { k: 'followup_due', label: 'עד מתי לבצע את ההמלצות', type: 'date' },
      { k: 'escorts', label: 'מי ליווה את אבא', type: 'text' },
      { k: 'notes', label: 'הערות נוספות', type: 'textarea' },
      ...verifFields,
    ],
  },
  treatment_lines: {
    label: 'קו טיפול / פרוטוקול', fields: [
      { k: 'name', label: 'שם הטיפול / הפרוטוקול', type: 'text', required: true },
      { k: 'treatment_type', label: 'סוג הטיפול', type: 'select', options: TREATMENT_TYPES },
      { k: 'protocol', label: 'תיאור הפרוטוקול (תרופות, מרווח בין מחזורים)', type: 'textarea' },
      { k: 'status', label: 'סטטוס', type: 'select', options: LINE_STATUS, def: 'active' },
      { k: 'start_date', label: 'תאריך התחלה', type: 'date' },
      { k: 'end_date', label: 'תאריך סיום', type: 'date' },
      { k: 'intent', label: 'מטרת הטיפול כפי שתועדה', type: 'text' },
      { k: 'doctor_id', label: 'רופא אחראי', type: 'ref', ref: 'doctors' },
      { k: 'institution_id', label: 'מוסד', type: 'ref', ref: 'institutions' },
      { k: 'notes', label: 'הערות', type: 'textarea' },
    ],
  },
  treatment_cycles: {
    label: 'מחזור טיפול', fields: [
      { k: 'line_id', label: 'קו טיפול', type: 'ref', ref: 'treatment_lines', required: true },
      { k: 'cycle_number', label: 'מספר מחזור', type: 'number', required: true },
      { k: 'status', label: 'סטטוס', type: 'select', options: CYCLE_STATUS, def: 'planned' },
      { k: 'planned_date', label: 'תאריך מתוכנן', type: 'date' },
      { k: 'actual_date', label: 'תאריך ביצוע בפועל', type: 'date' },
      { k: 'postpone_reason', label: 'סיבת דחייה / ביטול', type: 'text' },
      { k: 'pre_tests', label: 'בדיקות לפני הטיפול', type: 'textarea' },
      { k: 'side_effects', label: 'תופעות לוואי שדווחו', type: 'textarea' },
      { k: 'post_instructions', label: 'הנחיות לאחר הטיפול', type: 'textarea' },
      { k: 'next_planned_date', label: 'תאריך הטיפול הבא', type: 'date' },
      { k: 'escorts', label: 'מי ליווה', type: 'text' },
      { k: 'notes', label: 'הערות', type: 'textarea' },
      ...verifFields,
    ],
  },
  cycle_drugs: {
    label: 'תרופה במחזור', fields: [
      { k: 'drug_name', label: 'שם התרופה', type: 'text', required: true },
      { k: 'dose', label: 'מינון', type: 'text' },
      { k: 'unit', label: 'יחידה', type: 'text' },
      { k: 'route', label: 'אופן מתן', type: 'text' },
      { k: 'notes', label: 'הערות', type: 'text' },
    ],
  },
  medications: {
    label: 'תרופה', fields: [
      { k: 'name', label: 'שם התרופה', type: 'text', required: true },
      { k: 'purpose', label: 'מטרת השימוש כפי שתועדה', type: 'text' },
      { k: 'dose', label: 'מינון', type: 'text' },
      { k: 'frequency', label: 'תדירות', type: 'text' },
      { k: 'route', label: 'אופן נטילה', type: 'text' },
      { k: 'status', label: 'סטטוס', type: 'select', options: [['active', 'נוטל כעת'], ['stopped', 'הופסקה'], ['planned', 'מתוכננת']], def: 'active' },
      { k: 'start_date', label: 'תאריך התחלה', type: 'date' },
      { k: 'end_date', label: 'תאריך הפסקה', type: 'date' },
      { k: 'prescribed_by', label: 'הרופא שנתן את ההנחיה', type: 'ref', ref: 'doctors' },
      { k: 'dose_changes', label: 'שינויים במינון (תאריך + שינוי)', type: 'textarea' },
      { k: 'notes', label: 'הערות', type: 'textarea' },
      ...verifFields,
    ],
  },
  side_effects: {
    label: 'תופעת לוואי', fields: [
      { k: 'report_date', label: 'תאריך', type: 'date', required: true },
      { k: 'description', label: 'תיאור', type: 'textarea', required: true },
      { k: 'severity', label: 'חומרה כפי שדווחה', type: 'select', options: ['קלה', 'בינונית', 'קשה'] },
      { k: 'duration', label: 'משך', type: 'text' },
      { k: 'cycle_id', label: 'קשור למחזור טיפול', type: 'ref', ref: 'treatment_cycles' },
      { k: 'medication_id', label: 'קשור לתרופה', type: 'ref', ref: 'medications' },
      { k: 'reported_to_doctor', label: 'דווח לרופא', type: 'bool' },
      { k: 'doctor_response', label: 'תגובת הרופא', type: 'textarea' },
      { k: 'notes', label: 'הערות', type: 'textarea' },
    ],
  },
  doctors: {
    label: 'רופא', fields: [
      { k: 'full_name', label: 'שם מלא', type: 'text', required: true },
      { k: 'specialty', label: 'התמחות', type: 'text' },
      { k: 'institution_id', label: 'מוסד רפואי', type: 'ref', ref: 'institutions' },
      { k: 'is_private', label: 'רופא פרטי', type: 'bool' },
      { k: 'is_key', label: 'רופא מרכזי בטיפול', type: 'bool' },
      { k: 'phone', label: 'טלפון', type: 'tel' },
      { k: 'email', label: 'מייל', type: 'email' },
      { k: 'address', label: 'כתובת', type: 'text' },
      { k: 'notes', label: 'הערות', type: 'textarea' },
    ],
  },
  institutions: {
    label: 'מוסד רפואי', fields: [
      { k: 'name', label: 'שם', type: 'text', required: true },
      { k: 'kind', label: 'סוג', type: 'select', options: INSTITUTION_KINDS },
      { k: 'address', label: 'כתובת', type: 'text' },
      { k: 'phone', label: 'טלפון', type: 'tel' },
      { k: 'email', label: 'מייל', type: 'email' },
      { k: 'website', label: 'אתר', type: 'text' },
      { k: 'notes', label: 'הערות', type: 'textarea' },
    ],
  },
  contacts: {
    label: 'איש קשר', fields: [
      { k: 'name', label: 'שם', type: 'text', required: true },
      { k: 'category', label: 'קטגוריה', type: 'select', options: CONTACT_CATEGORIES },
      { k: 'organization', label: 'מוסד / ארגון', type: 'text' },
      { k: 'phone', label: 'טלפון', type: 'tel' },
      { k: 'phone2', label: 'טלפון נוסף', type: 'tel' },
      { k: 'email', label: 'מייל', type: 'email' },
      { k: 'address', label: 'כתובת', type: 'text' },
      { k: 'notes', label: 'הערות', type: 'textarea' },
    ],
  },
  documents: {
    label: 'מסמך', fields: [
      { k: 'title', label: 'כותרת', type: 'text', required: true },
      { k: 'doc_date', label: 'תאריך המסמך', type: 'date' },
      { k: 'category', label: 'קטגוריה', type: 'select', options: DOC_CATEGORIES },
      { k: 'category_detail', label: 'מה זה בדיוק?', type: 'text', when: v => v.category === 'אחר' },
      { k: 'doctor_id', label: 'רופא', type: 'ref', ref: 'doctors' },
      { k: 'institution_id', label: 'מוסד רפואי', type: 'ref', ref: 'institutions' },
      { k: 'event_id', label: 'שייך לאירוע בציר הזמן', type: 'ref', ref: 'events' },
      { k: 'cycle_id', label: 'שייך למחזור טיפול', type: 'ref', ref: 'treatment_cycles' },
      { k: 'notes', label: 'הערות / תוכן עיקרי', type: 'textarea' },
    ],
  },
  tasks: {
    label: 'פעילות / משימה', fields: [
      { k: 'title', label: 'כותרת', type: 'text', required: true },
      { k: 'kind', label: 'סוג הפעילות', type: 'select', options: TASK_KINDS, def: 'doctor_appt' },
      { k: 'status', label: 'סטטוס', type: 'select', options: TASK_STATUS, def: 'pending' },
      { k: 'start_at', label: 'תאריך ושעה', type: 'datetime' },
      { k: 'all_day', label: 'השעה עדיין לא ידועה', type: 'bool' },
      { k: 'due_date', label: 'יעד לביצוע (אם אין עדיין מועד). במידע חשוב: בתוקף עד', type: 'date' },
      { k: 'location', label: 'מיקום', type: 'text' },
      { k: 'doctor_id', label: 'רופא', type: 'ref', ref: 'doctors' },
      { k: 'institution_id', label: 'מוסד', type: 'ref', ref: 'institutions' },
      { k: 'responsible', label: 'אחראי על המשימה', type: 'member' },
      { k: 'escort', label: 'מי מלווה את אבא', type: 'person' },
      { k: 'doctor_request', label: 'מה בדיוק הרופא ביקש (מהמסמך)', type: 'textarea' },
      { k: 'needs_prep', label: 'נדרשת הכנה מוקדמת', type: 'bool' },
      { k: 'prep_instructions', label: 'הנחיות הכנה מהרופא', type: 'textarea' },
      { k: 'bring_documents', label: 'מסמכים שצריך להביא', type: 'textarea' },
      { k: 'remind_days', label: 'תזכורת (ימים לפני, מופרד בפסיקים)', type: 'days', def: [3, 1, 0] },
      { k: 'related_event_id', label: 'נובע מאירוע / המלצה', type: 'ref', ref: 'events' },
      { k: 'source_document_id', label: 'המסמך שבו הרופא הורה על כך', type: 'ref', ref: 'documents' },
      { k: 'notes', label: 'הערות', type: 'textarea' },
    ],
  },
  memories: {
    label: 'פריט באלבום', fields: [
      { k: 'kind', label: 'סוג', type: 'select', options: [['photo', 'תמונה'], ['video', 'סרטון'], ['writing', 'כתבה / טור']], def: 'photo' },
      { k: 'item_date', label: 'תאריך', type: 'date' },
      { k: 'title', label: 'כותרת', type: 'text' },
      { k: 'caption', label: 'כיתוב מתחת לתמונה', type: 'textarea' },
      { k: 'author', label: 'מי כתב / צילם', type: 'text' },
      { k: 'video_url', label: 'קישור לסרטון (Google Drive / יוטיוב)', type: 'url' },
      { k: 'body', label: 'הטקסט המלא', type: 'textarea' },
      { k: 'event_id', label: 'קשור לאירוע בציר הזמן', type: 'ref', ref: 'events' },
      { k: 'notes', label: 'הערות', type: 'textarea' },
    ],
  },
  daily_logs: {
    label: 'דיווח מצב', fields: [
      { k: 'log_date', label: 'תאריך', type: 'date', required: true },
      { k: 'feeling', label: 'איך הוא מרגיש', type: 'select', options: ['טוב', 'סביר', 'לא טוב', 'רע'] },
      { k: 'energy', label: 'רמת אנרגיה (1–5)', type: 'number' },
      { k: 'appetite', label: 'תיאבון', type: 'select', options: ['טוב', 'חלקי', 'ירוד', 'כמעט ללא'] },
      { k: 'sleep', label: 'שינה', type: 'select', options: ['טובה', 'סבירה', 'גרועה'] },
      { k: 'symptoms', label: 'תופעות שדווחו', type: 'textarea' },
      { k: 'pain', label: 'כאבים שדווחו', type: 'textarea' },
      { k: 'notes', label: 'הערות בני המשפחה', type: 'textarea' },
    ],
  },
};

export const ALL_TABLES = ['patient_profile', 'institutions', 'doctors', 'contacts', 'events', 'treatment_lines',
  'treatment_cycles', 'cycle_drugs', 'medications', 'side_effects', 'documents', 'tasks', 'daily_logs', 'memories'];

export const TABLE_LABELS = {
  patient_profile: 'פרטי מטופל', institutions: 'מוסדות', doctors: 'רופאים', contacts: 'אנשי קשר',
  events: 'ציר זמן', treatment_lines: 'קווי טיפול', treatment_cycles: 'מחזורי טיפול', cycle_drugs: 'תרופות במחזור',
  medications: 'תרופות', side_effects: 'תופעות לוואי', documents: 'מסמכים', tasks: 'יומן ומשימות',
  daily_logs: 'יומן מצב', memories: 'אלבום וכתבים', allowed_emails: 'משתמשים מורשים',
};

export const label = (opts, v) => {
  if (v == null || v === '') return '';
  const o = opts.find(o => (Array.isArray(o) ? o[0] : o) === v);
  return o ? (Array.isArray(o) ? o[1] : o) : v;
};
export const icon = (opts, v) => {
  const o = opts.find(o => Array.isArray(o) && o[0] === v);
  return (o && o[2]) || '•';
};
