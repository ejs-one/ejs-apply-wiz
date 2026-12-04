-- Harden the parent -> learner link flow.
--
-- 1. otp_hash leaves parent_link_requests. RLS is row level, and the parent
--    portal selects * from its own requests, so the hash of a six-digit code was
--    readable by whoever asked for it. Moving it to a table with RLS enabled and
--    no policies means only the SECURITY DEFINER functions can read it. The
--    portal's select * keeps working; it simply no longer receives the hash.
--
-- 2. Throttling moves to a ledger. The parent can delete its own pending request
--    (the portal does this when cancelling), and the old limits were counted from
--    those same rows, so delete-and-retry sent unlimited SMS at the school's
--    expense. The ledger is not deletable by the account holder.

create table if not exists public.parent_link_otp (
  request_id uuid primary key references public.parent_link_requests(id) on delete cascade,
  otp_hash   text not null,
  created_at timestamp with time zone not null default now()
);

alter table public.parent_link_otp enable row level security;
revoke all on public.parent_link_otp from anon, authenticated;

insert into public.parent_link_otp (request_id, otp_hash)
select r.id, r.otp_hash
from public.parent_link_requests r
where r.otp_hash is not null
on conflict (request_id) do update set otp_hash = excluded.otp_hash;

create table if not exists public.parent_link_request_log (
  id           bigserial primary key,
  parent_id    uuid not null,
  student_id   uuid not null,
  requested_at timestamp with time zone not null default now()
);

create index if not exists parent_link_request_log_parent_time_idx
  on public.parent_link_request_log (parent_id, requested_at desc);

alter table public.parent_link_request_log enable row level security;
revoke all on public.parent_link_request_log from anon, authenticated;
revoke all on sequence public.parent_link_request_log_id_seq from anon, authenticated;

insert into public.parent_link_request_log (parent_id, student_id, requested_at)
select r.parent_id, r.student_id, coalesce(r.otp_sent_at, r.created_at)
from public.parent_link_requests r
where r.otp_sent_at is not null;

-- The guard no longer has an otp_hash column to protect.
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
    if new.otp_sent_at is not null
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

  if new.otp_sent_at is distinct from old.otp_sent_at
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
  v_req_id uuid;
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

  perform set_config('app.parent_link_write', '1', true);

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

  -- Counted from the ledger, not from the request rows the account holder can
  -- delete, so cancelling a request does not reset the cooldown.
  if exists (select 1 from public.parent_link_request_log l
             where l.parent_id = acting_user
               and l.student_id = target_student
               and l.requested_at > now() - interval '5 minutes') then
    raise exception 'Please wait a few minutes before asking for another code';
  end if;

  if (select count(*) from public.parent_link_request_log l
      where l.parent_id = acting_user
        and l.requested_at > now() - interval '1 hour') >= 3 then
    raise exception 'Too many codes requested. Please try again later';
  end if;

  select r.* into existing_request
  from public.parent_link_requests r
  where r.parent_id = acting_user
    and r.student_id = target_student
    and r.status = 'pending'
  order by r.created_at desc
  limit 1
  for update;

  new_code := lpad(floor(random() * 1000000)::int::text, 6, '0');

  if found then
    update public.parent_link_requests
    set otp_sent_at    = now(),
        otp_expires_at = now() + interval '10 minutes',
        otp_attempts   = 0
    where id = existing_request.id
    returning id into request_id;
  else
    insert into public.parent_link_requests
      (parent_id, student_id, evidence_phone, otp_sent_at, otp_expires_at)
    values
      (acting_user, target_student, claimed_phone, now(), now() + interval '10 minutes')
    returning id into request_id;
  end if;

  v_req_id := request_id;
  delete from public.parent_link_otp o where o.request_id = v_req_id;
  insert into public.parent_link_otp (request_id, otp_hash)
  values (v_req_id, extensions.crypt(new_code, extensions.gen_salt('bf', 12)));

  insert into public.parent_link_request_log (parent_id, student_id)
  values (acting_user, target_student);

  -- The code is handed back exactly once, to the service role, for the SMS. The
  -- browser never receives it: this function is not executable by authenticated.
  code          := new_code;
  destination   := learner_phone;
  expires_at    := now() + interval '10 minutes';
  masked_number := left(learner_phone, 3) || '****' || right(learner_phone, 3);

  return next;
end;
$function$;

create or replace function public.verify_parent_link_code(target_request uuid, code text)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  target public.parent_link_requests;
  v_otp_hash text;
  matched boolean := false;
begin
  select r.* into target
  from public.parent_link_requests r
  where r.id = target_request
  for update;

  if not found then
    raise exception 'No such link request';
  end if;

  if target.parent_id <> auth.uid() then
    raise exception 'That request belongs to someone else' using errcode = '42501';
  end if;

  if target.status <> 'pending' then
    if target.status = 'approved' then
      return true;   -- already done; idempotent rather than an error
    end if;
    raise exception 'That request has already been rejected';
  end if;

  select o.otp_hash into v_otp_hash
  from public.parent_link_otp o
  where o.request_id = target.id;

  if v_otp_hash is null then
    raise exception 'Request a code first';
  end if;

  if target.otp_expires_at is not null and target.otp_expires_at < now() then
    raise exception 'That code has expired. Please request a new one';
  end if;

  if target.otp_attempts >= 5 then
    raise exception 'Too many incorrect codes. Please request a new one';
  end if;

  matched := v_otp_hash = extensions.crypt(coalesce(code, ''), v_otp_hash);

  -- A wrong code returns false rather than raising, and that is load-bearing.
  -- Raising here would roll back the increment recorded just above it, so the
  -- attempt counter would stay at zero and a wrong code could be guessed forever.
  if not matched then
    perform set_config('app.parent_link_write', '1', true);
    update public.parent_link_requests
    set otp_attempts = otp_attempts + 1
    where id = target.id;
    return false;
  end if;

  perform set_config('app.parent_link_write', '1', true);
  delete from public.parent_link_otp o where o.request_id = target.id;

  insert into public.parent_students (parent_id, student_id)
  values (target.parent_id, target.student_id)
  on conflict (parent_id, student_id) do nothing;

  update public.parent_link_requests
  set status           = 'approved',
      decision_channel = 'sms',
      verified_at      = now(),
      reviewed_at      = now(),
      otp_expires_at   = null
  where id = target.id;

  return true;
end;
$function$;

create or replace function public.decide_parent_link_request(request_id uuid, decision text, reason text DEFAULT NULL::text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  target public.parent_link_requests;
begin
  if not public.has_role(auth.uid(), 'admin'::app_role) then
    raise exception 'Only an administrator can decide a learner link request'
      using errcode = '42501';
  end if;

  if decision not in ('approved', 'rejected') then
    raise exception 'decision must be approved or rejected';
  end if;

  select * into target
  from public.parent_link_requests r
  where r.id = request_id
  for update;

  if not found then
    raise exception 'No such link request';
  end if;

  if target.status <> 'pending' then
    raise exception 'That request has already been %', target.status;
  end if;

  if decision = 'rejected' and nullif(btrim(coalesce(reason, '')), '') is null then
    raise exception 'A reason is required when rejecting a request';
  end if;

  if decision = 'approved' then
    insert into public.parent_students (parent_id, student_id)
    values (target.parent_id, target.student_id)
    on conflict (parent_id, student_id) do nothing;
  end if;

  delete from public.parent_link_otp o where o.request_id = target.id;

  perform set_config('app.parent_link_write', '1', true);
  update public.parent_link_requests
  set status           = decision,
      decision_channel = case when decision = 'approved' then 'admin' else null end,
      rejection_reason = case when decision = 'rejected' then reason else null end,
      reviewed_by      = auth.uid(),
      reviewed_at      = now()
  where id = request_id;
end;
$function$;

alter table public.parent_link_requests drop column if exists otp_hash;

notify pgrst, 'reload schema';
