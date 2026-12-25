-- Phase 2A Audit Hardening Migration
-- Fixes:
--   #6  Atomic bedside ask rate-limit table & RPC (covers triage-answered requests too)
--   #8  Partial unique index on bedside_instructions(patient_id, language) where status = 'approved'
--   #9  Enforce patients.status = 'admitted' in create_order()
--   #10 Staff RPCs (save_instruction_draft, publish_instruction, reply_question) for AGENTS.md Rule 9
--   #13 Guard against silent 0-dose orders (e.g. late 1-day OD order past scheduled IST time)
--   #22 Hot-query indexes

-- 1. Hot-query & integrity indexes
create unique index if not exists bedside_instructions_one_approved_per_lang
  on bedside_instructions (patient_id, language)
  where status = 'approved';

create index if not exists medication_orders_patient_status_idx
  on medication_orders (patient_id, status);

create index if not exists dose_events_order_status_idx
  on dose_events (order_id, status);

create index if not exists bedside_links_active_patient_idx
  on bedside_links (patient_id)
  where revoked_at is null;

create index if not exists questions_patient_status_created_idx
  on questions (patient_id, status, created_at desc);

create index if not exists clinical_notes_patient_created_idx
  on clinical_notes (patient_id, created_at desc);

-- 2. Atomic rate-limit ledger for public /api/b/[token]/ask
create table if not exists bedside_ask_rate_limit (
  id bigserial primary key,
  link_token_hash text not null references bedside_links(token_hash) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists bedside_ask_rate_limit_token_created_idx
  on bedside_ask_rate_limit (link_token_hash, created_at desc);

alter table bedside_ask_rate_limit enable row level security;
-- No policies: server/service_role only.

create or replace function consume_bedside_ask_quota(
  p_token_hash text,
  p_limit int default 10,
  p_window_seconds int default 3600
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  -- Serialize per link token to prevent concurrent requests racing past p_limit.
  perform pg_advisory_xact_lock(hashtextextended(p_token_hash, 0));

  delete from bedside_ask_rate_limit
  where link_token_hash = p_token_hash
    and created_at < now() - make_interval(secs => p_window_seconds);

  select count(*) into v_count
  from bedside_ask_rate_limit
  where link_token_hash = p_token_hash
    and created_at >= now() - make_interval(secs => p_window_seconds);

  if v_count >= p_limit then
    return false;
  end if;

  insert into bedside_ask_rate_limit (link_token_hash)
  values (p_token_hash);

  return true;
end $$;

revoke execute on function consume_bedside_ask_quota(text, int, int) from public, anon, authenticated;
grant execute on function consume_bedside_ask_quota(text, int, int) to service_role;

-- 3. Harden create_order(): require admitted patient + guard against 0 generated dose_events
create or replace function create_order(
  p_patient uuid,
  p_drug text,
  p_dose text,
  p_route text,
  p_times text[],
  p_food text,
  p_days int
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_patient_status text;
  v_dose_count int;
begin
  if my_role() is distinct from 'doctor' then
    raise exception 'doctor only';
  end if;

  select status into v_patient_status
  from patients
  where id = p_patient;

  if v_patient_status is distinct from 'admitted' then
    raise exception 'patient is not admitted';
  end if;

  insert into medication_orders (patient_id, prescribed_by, drug_name, dose, route, times, food, days)
  values (p_patient, auth.uid(), p_drug, p_dose, p_route, p_times, p_food, p_days)
  returning id into v_id;

  insert into dose_events (order_id, due_at)
  select v_id, ((d.day + t.clock::time) at time zone 'Asia/Kolkata')
  from (select (now() at time zone 'Asia/Kolkata')::date + g as day
        from generate_series(0, p_days - 1) g) d
  cross join unnest(p_times) as t(clock)
  where ((d.day + t.clock::time) at time zone 'Asia/Kolkata') >= now()
  on conflict do nothing;

  get diagnostics v_dose_count = row_count;
  if v_dose_count = 0 then
    raise exception 'no upcoming dose times remain for this order; adjust times or extend duration';
  end if;

  return v_id;
end $$;

-- 4. Staff RPC: save_instruction_draft (replaces admin client insert in /api/instructions/draft)
create or replace function save_instruction_draft(
  p_patient uuid,
  p_language text,
  p_source_en text,
  p_translated text,
  p_back_translation text,
  p_checks jsonb,
  p_audio_path text
)
returns table (id uuid, version int, status text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_patient_status text;
  v_next_version int;
begin
  if my_role() is distinct from 'doctor' then
    raise exception 'doctor only';
  end if;

  select p.status into v_patient_status
  from patients p
  where p.id = p_patient;

  if v_patient_status is distinct from 'admitted' then
    raise exception 'patient is not admitted';
  end if;

  -- Serialize version numbering per patient + language.
  perform pg_advisory_xact_lock(hashtextextended(p_patient::text || ':' || p_language, 1));

  select coalesce(max(bi.version), 0) + 1 into v_next_version
  from bedside_instructions bi
  where bi.patient_id = p_patient
    and bi.language = p_language;

  return query
  insert into bedside_instructions (
    patient_id,
    version,
    language,
    source_en,
    translated,
    back_translation,
    checks,
    audio_path,
    status
  )
  values (
    p_patient,
    v_next_version,
    p_language,
    p_source_en,
    p_translated,
    p_back_translation,
    coalesce(p_checks, '{"ok": false}'::jsonb),
    coalesce(p_audio_path, ''),
    'draft'
  )
  returning bedside_instructions.id, bedside_instructions.version, bedside_instructions.status;
end $$;

-- 5. Staff RPC: publish_instruction (atomic supersede + approve; replaces admin client in /api/instructions/publish)
create or replace function publish_instruction(p_instruction uuid)
returns table (id uuid, status text, approved_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row bedside_instructions%rowtype;
  v_patient_status text;
  v_now timestamptz := now();
begin
  if my_role() is distinct from 'doctor' then
    raise exception 'doctor only';
  end if;

  select * into v_row
  from bedside_instructions bi
  where bi.id = p_instruction
  for update;

  if not found then
    raise exception 'instruction draft not found';
  end if;

  if v_row.status <> 'draft' then
    raise exception 'draft became stale or already published';
  end if;

  if coalesce((v_row.checks->>'ok')::boolean, false) is not true then
    raise exception 'safety checks must pass before publishing';
  end if;

  select p.status into v_patient_status
  from patients p
  where p.id = v_row.patient_id;

  if v_patient_status is distinct from 'admitted' then
    raise exception 'patient is not admitted';
  end if;

  -- Serialize approval per patient + language alongside partial unique index.
  perform pg_advisory_xact_lock(hashtextextended(v_row.patient_id::text || ':' || v_row.language, 2));

  update bedside_instructions bi
  set status = 'stale'
  where bi.patient_id = v_row.patient_id
    and bi.language = v_row.language
    and bi.status = 'approved'
    and bi.id <> v_row.id;

  return query
  update bedside_instructions bi
  set status = 'approved',
      approved_by = auth.uid(),
      approved_at = v_now
  where bi.id = v_row.id
    and bi.status = 'draft'
  returning bi.id, bi.status, bi.approved_at;
end $$;

-- 6. Staff RPC: reply_question (replaces admin client update in /api/questions/[id]/reply)
create or replace function reply_question(
  p_question uuid,
  p_reply_en text,
  p_reply_translated text,
  p_reply_back_translation text,
  p_reply_audio_path text
)
returns table (id uuid, status text, replied_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
begin
  if my_role() not in ('nurse', 'doctor') then
    raise exception 'nurse or doctor only';
  end if;

  if coalesce(btrim(p_reply_en), '') = '' then
    raise exception 'reply text required';
  end if;

  return query
  update questions q
  set status = 'answered',
      reply_en = p_reply_en,
      reply_translated = p_reply_translated,
      reply_back_translation = p_reply_back_translation,
      reply_audio_path = p_reply_audio_path,
      replied_by = auth.uid(),
      replied_at = v_now
  where q.id = p_question
  returning q.id, q.status, q.replied_at;

  if not found then
    raise exception 'question not found';
  end if;
end $$;

revoke execute on function
  save_instruction_draft(uuid, text, text, text, text, jsonb, text),
  publish_instruction(uuid),
  reply_question(uuid, text, text, text, text)
from public, anon;

grant execute on function
  save_instruction_draft(uuid, text, text, text, text, jsonb, text),
  publish_instruction(uuid),
  reply_question(uuid, text, text, text, text)
to authenticated;
