-- Close the parent -> learner link bypass.
--
-- parent_link_requests carried a client-writable INSERT policy
-- (parent_link_requests_insert_self), while protect_parent_link_otp_fields only
-- fired BEFORE UPDATE. A parent could therefore POST a row of their own with an
-- otp_hash they had computed offline, never trigger an SMS at all, then call
-- verify_parent_link_code with the code they chose. That produced a genuine
-- parent_students link - confirmed against a synthetic learner on 2026-10-31.
--
-- The only legitimate writer is public.start_parent_link_verification(), which is
-- SECURITY DEFINER and not executable by authenticated. Clients need no INSERT
-- privilege on this table.

drop policy if exists parent_link_requests_insert_self on public.parent_link_requests;
revoke insert on public.parent_link_requests from anon, authenticated;

-- Defence in depth, in case an INSERT grant is ever put back.
create or replace function public.protect_parent_link_otp_fields()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if auth.uid() is null then
    return new;   -- migrations and maintenance, with no session attached
  end if;

  if coalesce(current_setting('app.parent_link_write', true), '') = '1' then
    return new;   -- a server function, in this same transaction
  end if;

  if public.has_role(auth.uid(), 'admin'::app_role) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.otp_hash is not null
       or new.otp_sent_at is not null
       or new.otp_expires_at is not null
       or new.verified_at is not null
       or new.decision_channel is not null
       or new.reviewed_by is not null
       or new.reviewed_at is not null
       or new.otp_attempts <> 0 then
      raise exception 'Verification fields are set by the server, not the account holder';
    end if;
    return new;
  end if;

  if new.otp_hash is distinct from old.otp_hash
     or new.otp_sent_at is distinct from old.otp_sent_at
     or new.otp_expires_at is distinct from old.otp_expires_at
     or new.otp_attempts is distinct from old.otp_attempts
     or new.verified_at is distinct from old.verified_at
     or new.decision_channel is distinct from old.decision_channel
     or new.reviewed_by is distinct from old.reviewed_by
     or new.reviewed_at is distinct from old.reviewed_at then
    raise exception 'Verification fields are set by the server, not the account holder';
  end if;

  return new;
end;
$function$;

drop trigger if exists protect_parent_link_otp_fields on public.parent_link_requests;
create trigger protect_parent_link_otp_fields
  before insert or update on public.parent_link_requests
  for each row execute function public.protect_parent_link_otp_fields();

-- The account holder can still read otp_hash on their own row: RLS is row level
-- and the client selects * from its own requests. At bcrypt cost 6 a six-digit
-- code is recoverable offline well inside the ten-minute window, which would
-- defeat the SMS just as surely as the INSERT hole did. Cost 12 puts a million
-- candidates out of reach before the code expires.
create or replace function public.start_parent_link_verification(claimed_phone text, target_student uuid, acting_user uuid)
returns table(request_id uuid, code text, destination text, masked_number text, expires_at timestamp with time zone)
language plpgsql
security definer
set search_path to ''
as $function$
declare
  learner_phone text;
  existing_request public.parent_link_requests;
  new_code text;
begin
  if acting_user is null then
    raise exception 'No acting user' using errcode = '42501';
  end if;

  if not (public.has_role(acting_user, 'parent'::public.app_role)
          and exists (select 1 from public.profiles p
                       where p.id = acting_user and p.account_status = 'approved')) then
    raise exception 'Only an approved parent account can request a learner link'
      using errcode = '42501';
  end if;

  -- Mark every write in this transaction as server-owned, so the OTP guards do
  -- not depend on how the caller's session happens to be authenticated.
  perform set_config('app.parent_link_write', '1', true);

  -- SECURITY DEFINER again: the learner is by definition not yet linked to this
  -- parent, so RLS hides the row we need to compare the number against.
  select s.parent_phone into learner_phone
  from public.students s
  where s.id = target_student;

  if learner_phone is null then
    raise exception 'Learner not found';
  end if;

  if public.normalise_sa_phone(claimed_phone) is null
     or public.normalise_sa_phone(learner_phone) is distinct from public.normalise_sa_phone(claimed_phone) then
    raise exception 'That contact number does not match the number on file for this learner';
  end if;

  -- Throttling. Without this the endpoint is a way to make the school pay for SMS
  -- messages: a caller could loop it against one household at will.
  select r.* into existing_request
  from public.parent_link_requests r
  where r.parent_id = acting_user
    and r.student_id = target_student
    and r.status = 'pending'
  order by r.created_at desc
  limit 1
  for update;

  if found then
    if existing_request.otp_sent_at is not null
       and existing_request.otp_sent_at > now() - interval '5 minutes' then
      raise exception 'Please wait a few minutes before asking for another code';
    end if;

    if (select count(*) from public.parent_link_requests r2
        where r2.parent_id = acting_user
          and r2.otp_sent_at is not null
          and r2.otp_sent_at > now() - interval '1 hour') >= 3 then
      raise exception 'Too many codes requested. Please try again later';
    end if;
  end if;

  new_code := lpad(floor(random() * 1000000)::int::text, 6, '0');

  -- gen_salt's two-argument form only accepts md5 and sha1; bcrypt is one-argument
  -- and defaults to cost 6. Cost 6 is deliberate nowhere: the hash is readable by
  -- the account holder, so it has to survive an offline attack for the life of the
  -- ten-minute code, not just five online attempts. Cost 12 does that; the attempt
  -- limit and expiry remain the primary controls.
  --
  -- Hence an empty search_path with everything qualified. pgcrypto lives in
  -- extensions, and the obvious fix - search_path = 'public, extensions' - is a
  -- trap: the quotes make Postgres read that as one schema literally named
  -- "public, extensions", so neither is found. Empty is also simply safer for a
  -- security definer function, since nothing on the path can be substituted.
  if found then
    update public.parent_link_requests
    set otp_hash       = extensions.crypt(new_code, extensions.gen_salt('bf', 12)),
        otp_sent_at    = now(),
        otp_expires_at = now() + interval '10 minutes',
        otp_attempts   = 0
    where id = existing_request.id
    returning id into request_id;
  else
    insert into public.parent_link_requests
      (parent_id, student_id, evidence_phone, otp_hash, otp_sent_at, otp_expires_at)
    values
      (acting_user, target_student, claimed_phone, extensions.crypt(new_code, extensions.gen_salt('bf', 12)),
       now(), now() + interval '10 minutes')
    returning id into request_id;
  end if;

  -- The code is handed back exactly once, to the service role, for the SMS. The
  -- browser never receives it: this function is not executable by authenticated.
  code         := new_code;
  destination  := learner_phone;
  expires_at   := now() + interval '10 minutes';
  masked_number := left(learner_phone, 3) || '****' || right(learner_phone, 3);

  return next;
end;
$function$;
