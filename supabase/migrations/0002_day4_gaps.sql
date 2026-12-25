-- Day 4 additive migration: bedside link audit/rate-limit & family reply tracking.

alter table bedside_links
  add column if not exists created_at timestamptz not null default now();

alter table questions
  add column if not exists link_token_hash text references bedside_links(token_hash) on delete set null,
  add column if not exists language text,
  add column if not exists reply_back_translation text,
  add column if not exists replied_at timestamptz;

create index if not exists questions_link_created_idx
  on questions (link_token_hash, created_at desc);

create or replace function stop_order(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if my_role() is distinct from 'doctor' then raise exception 'doctor only'; end if;
  update medication_orders set status = 'stopped' where id = p_order and status in ('prescribed','dispensed');
  if not found then raise exception 'order is not active'; end if;
  update dose_events set status = 'cancelled' where order_id = p_order and status = 'due';
end $$;
