-- =====================================================================
-- מבנה מסד הנתונים של התיק הרפואי המשפחתי (PostgreSQL / Supabase)
-- זהו העתק מלא של כל ה-migrations שהוחלו על הפרויקט, לפי הסדר.
-- להקמת המערכת מחדש בפרויקט Supabase חדש: להריץ את הקובץ כולו ב-SQL Editor.
-- =====================================================================

-- ---------- 1. core_access_and_audit ----------
create table public.allowed_emails (
  email text primary key check (email = lower(trim(email)) and email like '%@%'),
  display_name text,
  role text not null default 'member' check (role in ('admin','member','viewer','limited')),
  active boolean not null default true,
  added_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- כתובת המייל של המשתמש המחובר — רק אם נכנס דרך Google (גרסה סופית, מתוך migration 4)
create or replace function public.my_email() returns text
language sql stable set search_path = public as $$
  select case
    when coalesce(auth.jwt()->'app_metadata'->'providers', '[]'::jsonb) ? 'google'
      or auth.jwt()->'app_metadata'->>'provider' = 'google'
    then lower(coalesce(auth.jwt()->>'email',''))
    else '' end
$$;

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.allowed_emails where email = public.my_email() and active
$$;

create or replace function public.can_read() returns boolean
language sql stable set search_path = public as $$
  select coalesce(public.my_role() in ('admin','member','viewer'), false)
$$;

create or replace function public.can_read_basic() returns boolean
language sql stable set search_path = public as $$
  select public.my_role() is not null
$$;

create or replace function public.can_write() returns boolean
language sql stable set search_path = public as $$
  select coalesce(public.my_role() in ('admin','member'), false)
$$;

create or replace function public.is_admin() returns boolean
language sql stable set search_path = public as $$
  select coalesce(public.my_role() = 'admin', false)
$$;

create or replace function public.whoami() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'email', public.my_email(),
    'role', (select role from public.allowed_emails where email = public.my_email() and active),
    'display_name', (select display_name from public.allowed_emails where email = public.my_email())
  )
$$;

alter table public.allowed_emails enable row level security;
create policy allowed_select on public.allowed_emails for select to authenticated using (public.can_read_basic());
create policy allowed_insert on public.allowed_emails for insert to authenticated with check (public.is_admin());
create policy allowed_update on public.allowed_emails for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy allowed_delete on public.allowed_emails for delete to authenticated using (public.is_admin());

create or replace function public.keep_one_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.allowed_emails where role = 'admin' and active) then
    raise exception 'חייב להישאר לפחות מנהל פעיל אחד';
  end if;
  return null;
end $$;
create constraint trigger allowed_keep_admin after update or delete on public.allowed_emails
  deferrable initially deferred for each row execute function public.keep_one_admin();

create or replace function public.allowed_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  new.email := lower(trim(new.email));
  new.updated_at := now();
  if tg_op = 'INSERT' then new.added_by := public.my_email(); end if;
  return new;
end $$;
create trigger allowed_touch before insert or update on public.allowed_emails
  for each row execute function public.allowed_touch();

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor text,
  table_name text not null,
  row_id text,
  action text not null,
  changed_fields text[],
  old_data jsonb,
  new_data jsonb
);
create index audit_log_at_idx on public.audit_log (at desc);
create index audit_log_row_idx on public.audit_log (table_name, row_id);
alter table public.audit_log enable row level security;
create policy audit_select on public.audit_log for select to authenticated using (public.can_read());

create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_action text := lower(tg_op);
  v_old jsonb; v_new jsonb; v_fields text[];
begin
  if tg_op in ('UPDATE','DELETE') then v_old := to_jsonb(old); end if;
  if tg_op in ('INSERT','UPDATE') then v_new := to_jsonb(new); end if;
  if tg_op = 'UPDATE' then
    select array_agg(k) into v_fields from jsonb_object_keys(v_new) k
      where k not in ('updated_at','updated_by','version') and v_new->k is distinct from v_old->k;
    if v_fields is null then return null; end if;
    if (v_old ? 'deleted_at') then
      if v_old->>'deleted_at' is null and v_new->>'deleted_at' is not null then v_action := 'soft_delete';
      elsif v_old->>'deleted_at' is not null and v_new->>'deleted_at' is null then v_action := 'restore';
      end if;
    end if;
  end if;
  insert into public.audit_log(actor, table_name, row_id, action, changed_fields, old_data, new_data)
  values (nullif(public.my_email(),''), tg_table_name, coalesce(v_new->>'id', v_old->>'id', v_new->>'email', v_old->>'email'),
          v_action, v_fields, v_old, v_new);
  return null;
end $$;

create trigger audit_allowed after insert or update or delete on public.allowed_emails
  for each row execute function public.audit_row();

create or replace function public.touch_row() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.created_by := nullif(public.my_email(),'');
    new.updated_at := now();
    new.updated_by := new.created_by;
    new.version := 1;
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.updated_at := now();
    new.updated_by := nullif(public.my_email(),'');
    new.version := old.version + 1;
    if new.deleted_at is not null and old.deleted_at is null then
      new.deleted_by := new.updated_by;
    elsif new.deleted_at is null then
      new.deleted_by := null;
    end if;
  end if;
  return new;
end $$;

-- ---------- 2. medical_tables ----------
create table public.patient_profile (
  id uuid primary key default gen_random_uuid(),
  singleton boolean not null default true unique check (singleton),
  full_name text, birth_date date, id_number text, hmo text default 'כללית',
  diagnosis text, diagnosis_date date, diagnosis_details text,
  allergies text, blood_type text, background_conditions text,
  current_status text, open_questions text, notes text
);

create table public.institutions (
  id uuid primary key default gen_random_uuid(),
  name text not null, kind text, address text, phone text, email text, website text, notes text
);

create table public.doctors (
  id uuid primary key default gen_random_uuid(),
  full_name text not null, specialty text, institution_id uuid references public.institutions(id),
  is_private boolean not null default false, is_key boolean not null default false,
  phone text, email text, address text, notes text
);

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  name text not null, category text, organization text, phone text, phone2 text,
  email text, address text, notes text
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  event_date date not null, event_time time, event_type text not null, title text,
  doctor_id uuid references public.doctors(id), institution_id uuid references public.institutions(id),
  purpose text, what_done text, doctor_said text, summary text, conclusions text,
  recommendations text, tests_required text, treatments_recommended text, followup_due date,
  escorts text, notes text,
  source_type text not null default 'family' check (source_type in ('document','family','ai','doctor')),
  verification text not null default 'verified' check (verification in ('verified','pending','uncertain','conflicting','missing'))
);
create index events_date_idx on public.events (event_date desc);

create table public.treatment_lines (
  id uuid primary key default gen_random_uuid(),
  name text not null, treatment_type text, protocol text, start_date date, end_date date,
  status text not null default 'active' check (status in ('planned','active','completed','stopped')),
  intent text, doctor_id uuid references public.doctors(id), institution_id uuid references public.institutions(id),
  notes text
);

create table public.treatment_cycles (
  id uuid primary key default gen_random_uuid(),
  line_id uuid not null references public.treatment_lines(id),
  cycle_number int not null check (cycle_number > 0),
  planned_date date, actual_date date,
  status text not null default 'planned' check (status in ('planned','given','postponed','cancelled')),
  postpone_reason text, pre_tests text, side_effects text, post_instructions text,
  next_planned_date date, escorts text, event_id uuid references public.events(id), notes text,
  source_type text not null default 'family' check (source_type in ('document','family','ai','doctor')),
  verification text not null default 'verified' check (verification in ('verified','pending','uncertain','conflicting','missing'))
);

create table public.cycle_drugs (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references public.treatment_cycles(id),
  drug_name text not null, dose text, unit text, route text, notes text
);

create table public.medications (
  id uuid primary key default gen_random_uuid(),
  name text not null, purpose text, dose text, frequency text, route text,
  start_date date, end_date date,
  status text not null default 'active' check (status in ('active','stopped','planned')),
  prescribed_by uuid references public.doctors(id), dose_changes text, notes text,
  source_type text not null default 'family' check (source_type in ('document','family','ai','doctor')),
  verification text not null default 'verified' check (verification in ('verified','pending','uncertain','conflicting','missing'))
);

create table public.side_effects (
  id uuid primary key default gen_random_uuid(),
  report_date date not null, description text not null, severity text, duration text,
  reported_to_doctor boolean not null default false, doctor_response text,
  cycle_id uuid references public.treatment_cycles(id), medication_id uuid references public.medications(id),
  notes text
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  title text not null, doc_date date, category text,
  doctor_id uuid references public.doctors(id), institution_id uuid references public.institutions(id),
  event_id uuid references public.events(id), cycle_id uuid references public.treatment_cycles(id),
  storage_path text not null unique, file_name text not null, mime_type text, size_bytes bigint,
  sha256 text, notes text
);
create index documents_sha_idx on public.documents (sha256);
create index documents_date_idx on public.documents (doc_date desc);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'task', title text not null,
  start_at timestamptz, all_day boolean not null default false, due_date date,
  location text, doctor_id uuid references public.doctors(id), institution_id uuid references public.institutions(id),
  responsible text, escort text, needs_prep boolean not null default false,
  prep_instructions text, bring_documents text,
  status text not null default 'pending' check (status in ('pending','scheduled','done','postponed','cancelled')),
  remind_days int[] not null default '{3,1,0}', related_event_id uuid references public.events(id),
  done_at timestamptz, notes text
);
create index tasks_start_idx on public.tasks (start_at);

create table public.daily_logs (
  id uuid primary key default gen_random_uuid(),
  log_date date not null, feeling text, energy smallint check (energy between 1 and 5),
  appetite text, sleep text, symptoms text, pain text, notes text
);

do $$
declare t text;
  basic text[] := array['institutions','doctors','contacts','tasks'];
begin
  foreach t in array array['patient_profile','institutions','doctors','contacts','events','treatment_lines',
    'treatment_cycles','cycle_drugs','medications','side_effects','documents','tasks','daily_logs'] loop
    execute format('alter table public.%I
      add column created_at timestamptz not null default now(),
      add column created_by text,
      add column updated_at timestamptz not null default now(),
      add column updated_by text,
      add column version int not null default 1,
      add column deleted_at timestamptz,
      add column deleted_by text', t);
    execute format('create trigger touch before insert or update on public.%I for each row execute function public.touch_row()', t);
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function public.audit_row()', t);
    execute format('alter table public.%I enable row level security', t);
    if t = any(basic) then
      execute format('create policy sel on public.%I for select to authenticated using (public.can_read_basic())', t);
    else
      execute format('create policy sel on public.%I for select to authenticated using (public.can_read())', t);
    end if;
    execute format('create policy ins on public.%I for insert to authenticated with check (public.can_write())', t);
    execute format('create policy upd on public.%I for update to authenticated using (public.can_write()) with check (public.can_write())', t);
    execute format('create policy del on public.%I for delete to authenticated using (public.is_admin())', t);
    execute format('alter publication supabase_realtime add table public.%I', t);
  end loop;
end $$;

create unique index cycles_unique_num on public.treatment_cycles (line_id, cycle_number) where deleted_at is null;

create or replace function public.documents_protect() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.storage_path is distinct from old.storage_path or new.sha256 is distinct from old.sha256
     or new.size_bytes is distinct from old.size_bytes then
    raise exception 'אסור לשנות את הקובץ המקורי של מסמך';
  end if;
  return new;
end $$;
create trigger documents_protect before update on public.documents for each row execute function public.documents_protect();

alter publication supabase_realtime add table public.allowed_emails;

insert into storage.buckets (id, name, public, file_size_limit)
values ('documents','documents', false, 52428800)
on conflict (id) do nothing;

create policy docs_read on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.can_read());
create policy docs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.can_write());
create policy docs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and public.is_admin());

-- ---------- 3. tighten_function_grants ----------
revoke execute on function public.audit_row(), public.keep_one_admin(), public.touch_row(),
  public.allowed_touch(), public.documents_protect() from public, anon, authenticated;
revoke execute on function public.my_role(), public.whoami(), public.my_email(), public.can_read(),
  public.can_read_basic(), public.can_write(), public.is_admin() from public, anon;
grant execute on function public.my_role(), public.whoami(), public.my_email(), public.can_read(),
  public.can_read_basic(), public.can_write(), public.is_admin() to authenticated;

-- ---------- 4. require_google_identity ----------
-- (הוטמע בתחילת הקובץ: my_email מכירה רק זהויות שנכנסו דרך Google.)

-- ---------- הוספת המנהל הראשון (להריץ פעם אחת, עם כתובת ה-Gmail של המנהל) ----------
-- insert into public.allowed_emails (email, display_name, role) values ('your.name@gmail.com', 'השם שלך', 'admin');

-- ---------- 5. memories_album: אלבום תמונות וכתבים מהתקופה ----------
create table public.memories (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'photo' check (kind in ('photo','writing')),
  item_date date,
  title text,
  caption text,
  body text,
  author text,
  storage_path text unique, thumb_path text,
  file_name text, mime_type text, size_bytes bigint, sha256 text,
  event_id uuid references public.events(id),
  notes text,
  created_at timestamptz not null default now(), created_by text,
  updated_at timestamptz not null default now(), updated_by text,
  version int not null default 1, deleted_at timestamptz, deleted_by text
);
create index memories_date_idx on public.memories (item_date);
create index memories_sha_idx on public.memories (sha256);
create trigger touch before insert or update on public.memories for each row execute function public.touch_row();
create trigger audit after insert or update or delete on public.memories for each row execute function public.audit_row();
alter table public.memories enable row level security;
create policy sel on public.memories for select to authenticated using (public.can_read());
create policy ins on public.memories for insert to authenticated with check (public.can_write());
create policy upd on public.memories for update to authenticated using (public.can_write()) with check (public.can_write());
create policy del on public.memories for delete to authenticated using (public.is_admin());
alter publication supabase_realtime add table public.memories;

create or replace function public.memories_protect() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.storage_path is not null and (new.storage_path is distinct from old.storage_path or new.sha256 is distinct from old.sha256) then
    raise exception 'אסור לשנות את הקובץ המקורי';
  end if;
  return new;
end $$;
create trigger memories_protect before update on public.memories for each row execute function public.memories_protect();
revoke execute on function public.memories_protect() from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit)
values ('memories','memories', false, 52428800) on conflict (id) do nothing;
create policy mem_read on storage.objects for select to authenticated using (bucket_id = 'memories' and public.can_read());
create policy mem_insert on storage.objects for insert to authenticated with check (bucket_id = 'memories' and public.can_write());
create policy mem_delete on storage.objects for delete to authenticated using (bucket_id = 'memories' and public.is_admin());

-- ---------- 6. tasks_source_document: קישור ממשימה למסמך שבו הרופא הורה עליה ----------
alter table public.tasks add column source_document_id uuid references public.documents(id);
create index tasks_source_doc_idx on public.tasks (source_document_id);

-- ---------- 7. tasks_doctor_request: מה בדיוק הרופא ביקש ----------
alter table public.tasks add column doctor_request text;

-- ---------- 8. memories_video: סרטונים באלבום (קובץ עד 50MB, או קישור חיצוני לסרטון ארוך) ----------
alter table public.memories drop constraint memories_kind_check;
alter table public.memories add constraint memories_kind_check check (kind in ('photo','writing','video'));
alter table public.memories add column if not exists video_url text check (video_url is null or video_url ~* '^https://');
alter table public.memories add column if not exists duration_sec int;

-- ---------- 9. login_log_owner_only: יומן כניסות. רק יחזקאל (y9744605@gmail.com) יכול לקרוא ----------
create or replace function public.is_owner() returns boolean
language sql stable set search_path = public as $$
  select public.my_email() = 'y9744605@gmail.com'
$$;
create table public.login_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  email text not null default public.my_email(),
  device text
);
create index login_log_email_at_idx on public.login_log (email, at desc);
alter table public.login_log enable row level security;
create policy login_insert on public.login_log for insert to authenticated
  with check (email = public.my_email() and public.my_role() is not null);
create policy login_select on public.login_log for select to authenticated using (public.is_owner());
create or replace function public.owner_sign_ins() returns table(email text, first_sign_in timestamptz, last_sign_in timestamptz)
language sql stable security definer set search_path = public, auth as $$
  select lower(u.email), u.created_at, u.last_sign_in_at from auth.users u where public.is_owner()
$$;
revoke execute on function public.owner_sign_ins() from public, anon;
grant execute on function public.owner_sign_ins() to authenticated;

-- ---------- 10. family_chat: צ'אט משפחתי + סימון הודעות שנקראו (טבלאות חדשות בלבד) ----------
create table public.family_chat (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  email text not null default public.my_email(),
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  reply_to uuid references public.family_chat(id),
  edited_at timestamptz,
  deleted_at timestamptz
);
create index family_chat_created_idx on public.family_chat (created_at desc);
alter table public.family_chat enable row level security;
create policy chat_select on public.family_chat for select to authenticated using (public.my_role() is not null);
create policy chat_insert on public.family_chat for insert to authenticated
  with check (email = public.my_email() and public.my_role() is not null);
create policy chat_update_own on public.family_chat for update to authenticated
  using (email = public.my_email()) with check (email = public.my_email());
create trigger audit after insert or update or delete on public.family_chat for each row execute function public.audit_row();
alter publication supabase_realtime add table public.family_chat;
create table public.chat_reads (
  email text primary key default public.my_email(),
  last_read_at timestamptz not null default now()
);
alter table public.chat_reads enable row level security;
create policy reads_own_select on public.chat_reads for select to authenticated using (email = public.my_email());
create policy reads_own_insert on public.chat_reads for insert to authenticated with check (email = public.my_email() and public.my_role() is not null);
create policy reads_own_update on public.chat_reads for update to authenticated using (email = public.my_email()) with check (email = public.my_email());

-- ---------- 11. memory_reactions + memory_views: לייקים וצפיות באלבום (טבלאות חדשות בלבד) ----------
create table public.memory_reactions (
  memory_id uuid not null references public.memories(id) on delete cascade,
  email text not null default public.my_email(),
  kind text not null default 'like' check (kind in ('like', 'heart', 'pray')),
  created_at timestamptz not null default now(),
  primary key (memory_id, email, kind)
);
alter table public.memory_reactions enable row level security;
create policy react_select on public.memory_reactions for select to authenticated using (public.my_role() is not null);
create policy react_insert on public.memory_reactions for insert to authenticated
  with check (email = public.my_email() and public.my_role() is not null);
create policy react_delete_own on public.memory_reactions for delete to authenticated using (email = public.my_email());
alter publication supabase_realtime add table public.memory_reactions;
-- צפיות: כל אחד רושם רק את הצפיות של עצמו; רק בעל המערכת (is_owner) יכול לקרוא.
create table public.memory_views (
  id bigint generated always as identity primary key,
  memory_id uuid not null references public.memories(id) on delete cascade,
  email text not null default public.my_email(),
  at timestamptz not null default now()
);
create index memory_views_memory_idx on public.memory_views (memory_id);
alter table public.memory_views enable row level security;
create policy views_insert_own on public.memory_views for insert to authenticated
  with check (email = public.my_email() and public.my_role() is not null);
create policy views_owner_select on public.memory_views for select to authenticated using (public.is_owner());

-- ---------- 12. med_shopping (רשימת קניות – תרופות שנגמרו) + chat_reactions (תגובות אימוג'י בצ'אט). טבלאות חדשות בלבד ----------
create table public.med_shopping (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by text not null default public.my_email(),
  medication_id uuid references public.medications(id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 200),
  qty text,
  note text,
  status text not null default 'needed' check (status in ('needed', 'bought')),
  bought_at timestamptz,
  bought_by text,
  deleted_at timestamptz
);
create index med_shopping_created_idx on public.med_shopping (created_at desc);
alter table public.med_shopping enable row level security;
create policy shop_select on public.med_shopping for select to authenticated using (public.my_role() is not null);
create policy shop_insert on public.med_shopping for insert to authenticated with check (public.my_role() is not null and created_by = public.my_email());
create policy shop_update on public.med_shopping for update to authenticated using (public.my_role() is not null) with check (public.my_role() is not null);
create trigger audit after insert or update or delete on public.med_shopping for each row execute function public.audit_row();
alter publication supabase_realtime add table public.med_shopping;
create table public.chat_reactions (
  message_id uuid not null references public.family_chat(id) on delete cascade,
  email text not null default public.my_email(),
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, email)
);
alter table public.chat_reactions enable row level security;
create policy creact_select on public.chat_reactions for select to authenticated using (public.my_role() is not null);
create policy creact_insert on public.chat_reactions for insert to authenticated with check (email = public.my_email() and public.my_role() is not null);
create policy creact_update on public.chat_reactions for update to authenticated using (email = public.my_email()) with check (email = public.my_email());
create policy creact_delete on public.chat_reactions for delete to authenticated using (email = public.my_email());
alter publication supabase_realtime add table public.chat_reactions;

-- ---------- 13. ai_opinions (חוות דעת של מודלי AI – ג'מיני, ChatGPT וכו' – מקושרות לאירוע/מסמך). טבלה חדשה בלבד ----------
create table public.ai_opinions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by text not null default public.my_email(),
  updated_at timestamptz,
  updated_by text,
  model text not null default 'Gemini' check (char_length(btrim(model)) between 1 and 60),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  body text not null check (char_length(body) between 1 and 50000),
  question text,
  opinion_date date not null default current_date,
  event_id uuid references public.events(id) on delete set null,
  document_id uuid references public.documents(id) on delete set null,
  deleted_at timestamptz
);
create index ai_opinions_event_idx on public.ai_opinions (event_id);
alter table public.ai_opinions enable row level security;
create policy aiop_select on public.ai_opinions for select to authenticated using (public.can_read());
create policy aiop_insert on public.ai_opinions for insert to authenticated with check (public.can_write() and created_by = public.my_email());
create policy aiop_update on public.ai_opinions for update to authenticated using (public.can_write()) with check (public.can_write());
create trigger audit after insert or update or delete on public.ai_opinions for each row execute function public.audit_row();
alter publication supabase_realtime add table public.ai_opinions;

-- ---------- 14. אזור אישי, פתקים נעוצים, נוכחות, התראות (v0.9.0). טבלאות חדשות בלבד ----------
-- תמונות פרופיל. כל אחד מנהל את שלו; בעל המערכת יכול לקבוע תמונה רק למי שלא העלה בעצמו.
create table public.user_avatars (
  email text primary key default public.my_email(),
  path text not null check (path like 'avatars/%'),
  set_by text not null default public.my_email(),
  updated_at timestamptz not null default now()
);
alter table public.user_avatars enable row level security;
create policy av_select on public.user_avatars for select to authenticated using (public.my_role() is not null);
create policy av_insert on public.user_avatars for insert to authenticated
  with check (public.my_role() is not null and set_by = public.my_email() and (email = public.my_email() or public.is_owner()));
create policy av_update on public.user_avatars for update to authenticated
  using (public.my_role() is not null and (email = public.my_email() or (public.is_owner() and set_by <> email)))
  with check (set_by = public.my_email() and (email = public.my_email() or public.is_owner()));
create policy av_delete on public.user_avatars for delete to authenticated
  using (public.my_role() is not null and (email = public.my_email() or (public.is_owner() and set_by <> email)));

-- פתק נעוץ במסך הבית: פתק פעיל אחד לכל משתמש. הסרה = deleted_at.
create table public.home_notes (
  id uuid primary key default gen_random_uuid(),
  email text not null default public.my_email(),
  body text not null default '' check (char_length(body) <= 500),
  color text not null default 'yellow' check (color in ('yellow','pink','blue','green','purple')),
  image_path text check (image_path is null or image_path like 'notes/%'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index home_notes_one_active on public.home_notes (email) where deleted_at is null;
alter table public.home_notes enable row level security;
create policy note_select on public.home_notes for select to authenticated using (public.my_role() is not null);
create policy note_insert on public.home_notes for insert to authenticated with check (email = public.my_email() and public.my_role() is not null);
create policy note_update on public.home_notes for update to authenticated
  using (email = public.my_email() and public.my_role() is not null) with check (email = public.my_email());

-- נוכחות: מצב וזמן פעילות אחרונה. הזמן נקבע תמיד בשרת.
create table public.user_presence (
  email text primary key default public.my_email(),
  state text not null default 'online' check (state in ('online','offline')),
  last_active_at timestamptz not null default now()
);
alter table public.user_presence enable row level security;
create policy pres_select on public.user_presence for select to authenticated using (public.my_role() is not null);
create policy pres_insert on public.user_presence for insert to authenticated with check (email = public.my_email() and public.my_role() is not null);
create policy pres_update on public.user_presence for update to authenticated
  using (email = public.my_email() and public.my_role() is not null) with check (email = public.my_email());
create or replace function public.presence_touch() returns trigger language plpgsql set search_path = public as $$
begin new.last_active_at := now(); return new; end $$;
create trigger touch before insert or update on public.user_presence for each row execute function public.presence_touch();

-- טוקנים של התראות. רישום ומחיקה רק דרך פונקציות, כי טלפון יכול לעבור ממשתמש למשתמש.
create table public.push_tokens (
  token text primary key check (char_length(token) between 20 and 4096),
  email text not null,
  platform text not null default 'android' check (platform in ('android','web')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index push_tokens_email_idx on public.push_tokens (email);
alter table public.push_tokens enable row level security;
create policy push_select_own on public.push_tokens for select to authenticated using (email = public.my_email());
create or replace function public.register_push_token(p_token text, p_platform text default 'android', p_old text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() is null then raise exception 'permission denied'; end if;
  if p_old is not null and p_old <> p_token then delete from push_tokens where token = p_old and email = my_email(); end if;
  insert into push_tokens(token, email, platform) values (p_token, my_email(), p_platform)
  on conflict (token) do update set email = excluded.email, platform = excluded.platform, updated_at = now();
end $$;
create or replace function public.unregister_push_token(p_token text)
returns void language sql security definer set search_path = public as $$
  delete from push_tokens where token = p_token and email = my_email()
$$;
revoke execute on function public.register_push_token(text, text, text) from public, anon;
revoke execute on function public.unregister_push_token(text) from public, anon;
grant execute on function public.register_push_token(text, text, text) to authenticated;
grant execute on function public.unregister_push_token(text) to authenticated;

alter publication supabase_realtime add table public.user_avatars, public.home_notes, public.user_presence;

-- אחסון פרטי לתמונות פרופיל ולתמונות של פתקים (תמונות הגלריה נשארות ב-memories)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('family', 'family', false, 5242880, array['image/jpeg','image/png','image/webp']) on conflict (id) do nothing;
create policy fam_read on storage.objects for select to authenticated using (bucket_id = 'family' and public.my_role() is not null);
create policy fam_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'family' and public.my_role() is not null and (storage.foldername(name))[1] in ('avatars','notes'));

-- הודעה חדשה בצ'אט -> פונקציית השרת chat-push. הסוד נוצר כאן ונשמר ב-Vault בלבד.
create extension if not exists pg_net;
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'chat_push_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'chat_push_secret');
  end if;
end $$;
create or replace function public.check_push_secret(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(p = (select decrypted_secret from vault.decrypted_secrets where name = 'chat_push_secret'), false)
$$;
revoke execute on function public.check_push_secret(text) from public, anon, authenticated;
grant execute on function public.check_push_secret(text) to service_role;
create or replace function public.chat_push_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.deleted_at is null and exists (select 1 from push_tokens where email <> new.email) then
    perform net.http_post(
      url := 'https://xhjnxczsvopduttqlkqm.supabase.co/functions/v1/chat-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'chat_push_secret')),
      body := jsonb_build_object('message_id', new.id));
  end if;
  return null;
exception when others then
  return null; -- תקלה בהתראות לעולם לא תחסום הודעה בצ'אט
end $$;
revoke execute on function public.chat_push_notify() from public, anon, authenticated;
revoke execute on function public.presence_touch() from public, anon, authenticated;
create trigger push_notify after insert on public.family_chat for each row execute function public.chat_push_notify();

-- ---------- 15. gallery_seen: מתי כל משתמש פתח את הגלריה לאחרונה (v0.9.1). טבלה חדשה בלבד ----------
create table public.gallery_seen (
  email text primary key default public.my_email(),
  seen_at timestamptz not null default now()
);
alter table public.gallery_seen enable row level security;
create policy gseen_select on public.gallery_seen for select to authenticated using (email = public.my_email());
create policy gseen_insert on public.gallery_seen for insert to authenticated with check (email = public.my_email() and public.can_read());
create policy gseen_update on public.gallery_seen for update to authenticated using (email = public.my_email()) with check (email = public.my_email());
-- הזמן נקבע תמיד בשרת
create or replace function public.gallery_seen_touch() returns trigger language plpgsql set search_path = public as $$
begin new.seen_at := now(); return new; end $$;
revoke execute on function public.gallery_seen_touch() from public, anon, authenticated;
create trigger touch before insert or update on public.gallery_seen for each row execute function public.gallery_seen_touch();
alter publication supabase_realtime add table public.gallery_seen;

-- ---------- 16. last_visits (v0.9.2): מועד הכניסה האחרונה בלבד של כל משתמש פעיל, גלוי לכל המשפחה.
-- יומן הכניסות המלא (login_log: כל הכניסות והמכשירים) נשאר גלוי רק לבעל המערכת. ----------
create or replace function public.last_visits() returns table(email text, last_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.email, greatest((select max(l.at) from login_log l where l.email = a.email), (select p.last_active_at from user_presence p where p.email = a.email))
  from allowed_emails a where a.active and public.my_role() is not null
$$;
revoke execute on function public.last_visits() from public, anon;
grant execute on function public.last_visits() to authenticated;

-- ---------- 17. remind_visits (v0.9.6): המנהל בוחר לכל משתמש אם יופיע בקובייה "לא ביקרו באתר" ----------
alter table public.allowed_emails add column if not exists remind_visits boolean not null default true;
create or replace function public.last_visits() returns table(email text, last_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.email, greatest((select max(l.at) from login_log l where l.email = a.email), (select p.last_active_at from user_presence p where p.email = a.email))
  from allowed_emails a where a.active and a.remind_visits and public.my_role() is not null
$$;

-- ---------- 18. documents.task_id, documents.category_detail (v0.9.7): מסמך שהועלה מתוך תור, ופירוט חופשי כשסוג המסמך הוא "אחר" ----------
alter table public.documents add column if not exists task_id uuid references public.tasks(id);
alter table public.documents add column if not exists category_detail text;
create index if not exists documents_task_idx on public.documents (task_id);

-- ---------- 19. memory_comments (v0.9.8): תגובות כתובות על תמונות, סרטונים וכתבות. כולם כותבים; מוחק – הכותב או מנהל ----------
create table public.memory_comments (
  id uuid primary key default gen_random_uuid(),
  memory_id uuid not null references public.memories(id) on delete cascade,
  email text not null default public.my_email(),
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index memory_comments_memory_idx on public.memory_comments (memory_id, created_at);
alter table public.memory_comments enable row level security;
create policy mcomm_select on public.memory_comments for select to authenticated using (public.my_role() is not null);
create policy mcomm_insert on public.memory_comments for insert to authenticated with check (email = public.my_email() and public.my_role() is not null);
create policy mcomm_delete on public.memory_comments for delete to authenticated using ((email = public.my_email() and public.my_role() is not null) or public.is_admin());
revoke all on public.memory_comments from anon;
revoke all on public.memory_comments from authenticated;
grant select, delete on public.memory_comments to authenticated;
grant insert (id, memory_id, body) on public.memory_comments to authenticated;
alter publication supabase_realtime add table public.memory_comments;

-- ---------- 20. תמונות בצ'אט + device_status (v0.10.0): מצב ההתראות בכל מכשיר, למסך המנהל. שדות וטבלה חדשים בלבד ----------
-- קבצי התמונות באחסון הפרטי "family", בתיקייה chat
alter table public.family_chat add column if not exists image_path text check (image_path is null or image_path like 'chat/%');
alter table public.family_chat add column if not exists image_w integer check (image_w between 1 and 20000);
alter table public.family_chat add column if not exists image_h integer check (image_h between 1 and 20000);
create policy fam_insert_chat on storage.objects for insert to authenticated
  with check (bucket_id = 'family' and public.my_role() is not null and (storage.foldername(name))[1] = 'chat');
create table public.device_status (
  email text not null default public.my_email(),
  device_id text not null check (char_length(device_id) between 8 and 64),
  platform text not null default 'web' check (platform in ('app','web')),
  device text check (char_length(device) <= 120),
  notif text not null default 'unknown' check (notif in ('granted','denied','default','unsupported','unknown')),
  battery_ok boolean,
  push_registered boolean not null default false,
  app_version text check (char_length(app_version) <= 40),
  updated_at timestamptz not null default now(),
  primary key (email, device_id)
);
alter table public.device_status enable row level security;
create policy dev_select on public.device_status for select to authenticated using ((email = public.my_email() and public.my_role() is not null) or public.is_admin());
create policy dev_insert on public.device_status for insert to authenticated with check (email = public.my_email() and public.my_role() is not null);
create policy dev_update on public.device_status for update to authenticated
  using (email = public.my_email() and public.my_role() is not null) with check (email = public.my_email());
revoke all on public.device_status from anon;
create or replace function public.device_status_touch() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
revoke execute on function public.device_status_touch() from public, anon, authenticated;
create trigger touch before insert or update on public.device_status for each row execute function public.device_status_touch();
create or replace function public.admin_push_overview() returns table(email text, last_at timestamptz, tokens_android bigint, tokens_web bigint)
language sql stable security definer set search_path = public as $$
  select a.email,
    greatest((select max(l.at) from login_log l where l.email = a.email), (select p.last_active_at from user_presence p where p.email = a.email)),
    (select count(*) from push_tokens t where t.email = a.email and t.platform = 'android'),
    (select count(*) from push_tokens t where t.email = a.email and t.platform = 'web')
  from allowed_emails a where a.active and public.is_admin()
$$;
revoke execute on function public.admin_push_overview() from public, anon;
grant execute on function public.admin_push_overview() to authenticated;
