create type user_role as enum ('doctor','nurse','dispensary');

create table staff_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role user_role not null
);

create table patients (
  id uuid primary key default gen_random_uuid(),
  uhid text unique not null,
  full_name text not null,
  age int not null,
  bed_number text not null,
  language text not null check (language in ('hi-IN','en-IN','bn-IN','gu-IN','kn-IN','ml-IN','mr-IN','od-IN','pa-IN','ta-IN','te-IN')),
  allergies text[] not null default '{}',
  admission_diagnosis text,
  status text not null default 'admitted' check (status in ('admitted','discharged'))
);
create unique index one_patient_per_bed on patients(bed_number) where status = 'admitted';

create table medication_orders (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references patients(id),
  prescribed_by uuid not null references staff_profiles(id),
  drug_name text not null check (btrim(drug_name) <> ''),
  dose text not null check (btrim(dose) <> ''),
  route text not null,
  times text[] not null check (cardinality(times) > 0),
  food text not null default 'any' check (food in ('before','after','any')),
  days int not null check (days between 1 and 90),
  status text not null default 'prescribed' check (status in ('prescribed','dispensed','stopped')),
  dispensed_by uuid references staff_profiles(id),
  dispensed_at timestamptz,
  collected_by_name text,
  created_at timestamptz not null default now()
);

create table dose_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references medication_orders(id),
  due_at timestamptz not null,
  status text not null default 'due' check (status in ('due','given','held','missed','cancelled')),
  recorded_by uuid references staff_profiles(id),
  recorded_at timestamptz,
  reason text,
  unique (order_id, due_at)
);

create table clinical_notes (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references patients(id),
  author_id uuid not null default auth.uid() references staff_profiles(id),
  bp_systolic int, bp_diastolic int, pulse int, temp_c numeric(4,1), spo2 int,
  raw_transcript text,
  note_text text,
  created_at timestamptz not null default now()
);

create table bedside_instructions (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references patients(id),
  version int not null,
  language text not null,
  source_en text not null,
  translated text not null,
  back_translation text not null,
  checks jsonb not null default '{"ok": false}',
  audio_path text not null,
  status text not null default 'draft' check (status in ('draft','approved','stale')),
  approved_by uuid references staff_profiles(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (patient_id, language, version),
  check (status <> 'approved' or (approved_by is not null and (checks->>'ok') = 'true'))
);

create table bedside_links (
  token_hash text primary key,
  patient_id uuid not null references patients(id),
  expires_at timestamptz not null,
  revoked_at timestamptz
);

create table questions (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references patients(id),
  original_text text not null,
  english_text text not null,
  urgent boolean not null default false,
  status text not null default 'open' check (status in ('open','answered')),
  reply_en text,
  reply_translated text,
  reply_audio_path text,
  replied_by uuid references staff_profiles(id),
  created_at timestamptz not null default now()
);

-- Role of the signed-in user (null for anyone who is not staff)
create function my_role() returns user_role
language sql stable security definer set search_path = public as
$$ select role from staff_profiles where id = auth.uid() $$;

create function create_order(p_patient uuid, p_drug text, p_dose text, p_route text,
                             p_times text[], p_food text, p_days int)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if my_role() is distinct from 'doctor' then raise exception 'doctor only'; end if;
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
  return v_id;
end $$;

create function stop_order(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if my_role() is distinct from 'doctor' then raise exception 'doctor only'; end if;
  update medication_orders set status = 'stopped' where id = p_order;
  update dose_events set status = 'cancelled' where order_id = p_order and status = 'due';
end $$;

create function dispense_order(p_order uuid, p_collector text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if my_role() is distinct from 'dispensary' then raise exception 'dispensary only'; end if;
  if coalesce(btrim(p_collector), '') = '' then raise exception 'collector name required'; end if;
  update medication_orders
  set status = 'dispensed', dispensed_by = auth.uid(), dispensed_at = now(), collected_by_name = p_collector
  where id = p_order and status = 'prescribed';
  if not found then raise exception 'order is not waiting to be dispensed'; end if;
end $$;

create function record_dose(p_dose uuid, p_status text, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if my_role() is distinct from 'nurse' then raise exception 'nurse only'; end if;
  if p_status is null or p_status not in ('given','held','missed') then raise exception 'bad status'; end if;
  if p_status <> 'given' and coalesce(btrim(p_reason), '') = '' then raise exception 'reason required'; end if;
  update dose_events e
  set status = p_status, reason = p_reason, recorded_by = auth.uid(), recorded_at = now()
  from medication_orders o
  where e.id = p_dose and e.status = 'due' and o.id = e.order_id and o.status = 'dispensed';
  if not found then raise exception 'dose is not ready to record'; end if;
end $$;

-- Any change to what the family should do makes existing instructions stale.
-- Dispensing does not.
create function mark_instructions_stale() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status = 'stopped'
     or (new.drug_name, new.dose, new.route, new.times, new.food, new.days)
        is distinct from (old.drug_name, old.dose, old.route, old.times, old.food, old.days) then
    update bedside_instructions set status = 'stale'
    where patient_id = new.patient_id and status in ('draft','approved');
  end if;
  return new;
end $$;
create trigger orders_stale after insert or update on medication_orders
for each row execute function mark_instructions_stale();

alter table staff_profiles enable row level security;
alter table patients enable row level security;
alter table medication_orders enable row level security;
alter table dose_events enable row level security;
alter table clinical_notes enable row level security;
alter table bedside_instructions enable row level security;
alter table bedside_links enable row level security;   -- no policies: server only
alter table questions enable row level security;

create policy staff_read on staff_profiles for select to authenticated using (my_role() is not null);
create policy staff_read on patients for select to authenticated using (my_role() is not null);
create policy staff_read on medication_orders for select to authenticated using (my_role() is not null);
create policy staff_read on dose_events for select to authenticated using (my_role() is not null);
create policy staff_read on clinical_notes for select to authenticated using (my_role() is not null);
create policy staff_read on bedside_instructions for select to authenticated using (my_role() is not null);
create policy care_read on questions for select to authenticated using (my_role() in ('doctor','nurse'));
create policy care_write on clinical_notes for insert to authenticated
  with check (author_id = auth.uid() and my_role() in ('doctor','nurse'));

revoke execute on function my_role(), create_order(uuid,text,text,text,text[],text,int),
  stop_order(uuid), dispense_order(uuid,text), record_dose(uuid,text,text),
  mark_instructions_stale() from public, anon;
grant execute on function my_role(), create_order(uuid,text,text,text,text[],text,int),
  stop_order(uuid), dispense_order(uuid,text), record_dose(uuid,text,text) to authenticated;

insert into storage.buckets (id, name, public) values ('bedside-audio', 'bedside-audio', false)
on conflict (id) do nothing;

alter publication supabase_realtime add table
  medication_orders, dose_events, clinical_notes, bedside_instructions, questions;
