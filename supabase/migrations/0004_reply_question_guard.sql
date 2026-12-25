-- Prevent concurrent nurse/doctor replies from overwriting an already-answered question.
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
  v_exists boolean;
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
    and q.status = 'open'
  returning q.id, q.status, q.replied_at;

  if not found then
    select exists(select 1 from questions q where q.id = p_question) into v_exists;
    if v_exists then
      raise exception 'question already answered';
    end if;
    raise exception 'question not found';
  end if;
end $$;

revoke execute on function
  reply_question(uuid, text, text, text, text)
from public, anon;

grant execute on function
  reply_question(uuid, text, text, text, text)
to authenticated;
