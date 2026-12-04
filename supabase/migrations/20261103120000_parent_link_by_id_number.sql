-- Parent -> learner links, confirmed by the learner's ID number.
--
-- The office-review route still exists (parent_link_requests +
-- decide_parent_link_request), but it has been unreachable since
-- 20261031140000_parent_link_bypass dropped the client INSERT policy and
-- revoked the grant. That was the right call -- the OTP hash used to live in
-- the same table a parent could write, so a parent could POST their own hash
-- and "verify" it with a code they chose. But the replacement, an SMS code
-- from start_parent_link_verification, was never wired up: no edge function
-- calls it, and it is service_role only, so no client could have. The result
-- was no route at all. parent_link_requests has held zero rows since, and a
-- parent tapping "Request link" got 42501 permission denied.
--
-- This is the route that replaces it, and the evidence is stronger than
-- either of the two that were considered:
--
--   * the phone number on file proves proximity to the household, but it is
--     shared with grandparents, aunts and stepparents, and a stale number in
--     the roll has since been recycled to a stranger;
--   * the learner's ID number is unique to the child, is never recycled, and
--     is not readable by parents or teachers -- enrolled_learners is admin and
--     clerk only, and students carries no ID number at all (its date_of_birth
--     is empty for all 522 rows, so that was never an option either).
--
-- Both are checked here, server-side. The ID number is never returned to the
-- client, never logged, and never compared in a browser: the client sends
-- what it wants checked, and this function decides.
--
-- Coverage is 434 of 522 learners -- enrolled_learners is 443 rows, all
-- carrying an ID, reaching 434 distinct students. The remainder have no ID on
-- file and go to the office, which links them directly: admins already bypass
-- check_parent_link_evidence, so no request row is needed for that path.
--
--
-- WHY THIS RETURNS TEXT INSTEAD OF RAISING
-- ----------------------------------------
-- The attempt counter has to survive the very refusal it is counting. A
-- RAISE EXCEPTION after the INSERT undoes that INSERT -- the exception
-- unwinds to the caller's subtransaction and rolls the write back -- so a
-- function that incremented and then raised would leave the counter empty
-- forever and the cap would never trip. Postgres has no autonomous
-- transaction to hide the write in, so the refusal travels back as a value:
-- '' means linked, anything else is the message to show the parent. The
-- caller must read it; a non-empty return means nothing was written except
-- the counter.
--
-- The one exception is authorization. A non-parent is refused with a real
-- 42501 because that is a security boundary and should fail loudly rather
-- than hand back a string the client could choose to ignore.
--
--
-- The attempt counter is scoped to the learner, not the account. Sign-up is
-- open and auto-approved, so an account-scoped counter is one throwaway
-- registration away from useless. An attempt only counts once the phone
-- matched, because until that point the ID number is never compared -- and
-- knowing the number on file is already the first gate.

create table if not exists public.parent_link_attempts (
  student_id       uuid primary key references public.students (id) on delete cascade,
  attempts         integer not null default 0 check (attempts >= 0),
  last_attempt_at  timestamptz not null default now()
);

-- No policies on purpose. Only the SECURITY DEFINER function below reads or
-- writes this table: a parent who could reset their own counter could grind
-- the ID space at leisure, and public sign-up makes "one account per try"
-- free.
alter table public.parent_link_attempts enable row level security;

revoke all on public.parent_link_attempts from anon, authenticated;
grant select, insert, update, delete on public.parent_link_attempts to service_role;

comment on table public.parent_link_attempts is
  'Failed ID-number confirmations per learner, capped before a link falls back to office review.';

create or replace function public.request_parent_link(
  p_student uuid,
  p_phone text,
  p_id_number text
)
returns text
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_parent    uuid := auth.uid();
  v_learner   public.students%rowtype;
  v_attempts  integer;
begin
  -- 1. Only an approved parent may ask. This gate is thin on its own -- public
  --    sign-up is auto-approved -- so it exists to keep staff and anon out,
  --    and the ID number below is the actual control. Raised, not returned:
  --    see the note at the top of this file.
  if v_parent is null
     or not public.has_role(v_parent, 'parent'::app_role)
     or not exists (
       select 1 from public.profiles p
       where p.id = v_parent and p.account_status = 'approved'
     ) then
    raise exception 'Only an approved parent account can request a learner link'
      using errcode = '42501';
  end if;

  -- 2. The learner has to exist.
  select * into v_learner from public.students s where s.id = p_student;
  if not found then
    return 'Learner not found';
  end if;

  -- 3. Already linked? Say so rather than adding a second row. This is also why
  --    a stale attempt counter is harmless once the office has linked them:
  --    the caller never gets past this point again.
  if exists (
    select 1 from public.parent_students ps
    where ps.parent_id = v_parent and ps.student_id = p_student
  ) then
    return '';
  end if;

  -- 4. The number on file. Same rule the office route enforces through
  --    check_parent_link_evidence, so both routes demand it, and the phone
  --    check is deliberately the one that runs first: it is what makes the
  --    attempt counter below affordable. It does not consume an attempt --
  --    the ID number is never compared until this passes, so a wrong phone
  --    tells an attacker nothing about the ID.
  if v_learner.parent_phone is null then
    return 'Learner not found';
  end if;

  if public.normalise_sa_phone(p_phone) is null then
    return 'A contact number is required to request a learner link';
  end if;

  if public.normalise_sa_phone(v_learner.parent_phone)
     is distinct from public.normalise_sa_phone(p_phone) then
    return 'That contact number does not match the number on file for this learner';
  end if;

  -- 5. Is there an ID on file at all? Answered before the cap, deliberately.
  --    A learner with no ID can never be confirmed here, so without this the
  --    parent would fail the comparison below, burn an attempt on every honest
  --    try, and after three be told they had been locked out instead of being
  --    told to phone the office. enrolled_learners reaches 434 of 522, so this
  --    is a real route for 88 learners rather than an edge case. It costs no
  --    attempt, because nothing was guessed at.
  if not exists (
    select 1 from public.enrolled_learners el
    where el.student_id = p_student
      and el.id_number is not null
      and el.id_number <> ''
  ) then
    return 'The school has no ID number on file for this learner, so the school office will need to confirm the link.';
  end if;

  -- 6. The cap. Reached only by someone who already knew the number on file
  --    and still did not know the ID -- which is exactly the person this is
  --    meant to stop. Failing here sends them to the office, not to another
  --    try, so the failure mode is friction rather than exposure. Checked
  --    before the ID is compared, so a capped learner cannot be ground
  --    further even by supplying the right number.
  select attempts into v_attempts
  from public.parent_link_attempts where student_id = p_student;

  if coalesce(v_attempts, 0) >= 3 then
    return 'This learner has had too many incorrect attempts, so the school office will need to confirm the link.';
  end if;

  -- 7. The ID number, compared here and nowhere else. Digits only on both
  --    sides so that "900101 5009 083" and "9001015009083" are the same value.
  if p_id_number is null
     or regexp_replace(p_id_number, '[^0-9]', '', 'g') = '' then
    return 'The learner''s ID number is required';
  end if;

  if not exists (
    select 1 from public.enrolled_learners el
    where el.student_id = p_student
      and el.id_number is not null
      and el.id_number <> ''
      and regexp_replace(el.id_number, '[^0-9]', '', 'g')
        = regexp_replace(p_id_number, '[^0-9]', '', 'g')
  ) then
    -- Count it and return, in that order, with no exception in between:
    -- a raise here would roll this insert back and the cap would never build.
    insert into public.parent_link_attempts (student_id, attempts, last_attempt_at)
    values (p_student, 1, now())
    on conflict (student_id) do update
      set attempts        = public.parent_link_attempts.attempts + 1,
          last_attempt_at = now();

    return 'That ID number does not match our records for this learner';
  end if;

  -- 7. Confirmed. Record the claim for the office to see, then make the link.
  --
  --    app.parent_link_write is the escape hatch protect_parent_link_otp_fields
  --    already offers to server functions: without it the trigger rejects the
  --    verified_at and decision_channel this row sets, which is precisely its
  --    job when the writer is a browser. set_config(..., true) is
  --    transaction-scoped, so it cannot leak into a pooled session and hand
  --    the next request a free pass.
  perform set_config('app.parent_link_write', '1', true);

  insert into public.parent_link_requests (
    parent_id,
    student_id,
    evidence_phone,
    evidence_student_number,
    learner_name,
    status,
    verified_at,
    decision_channel
  ) values (
    v_parent,
    p_student,
    p_phone,
    v_learner.student_number,
    v_learner.full_name,
    'approved',
    now(),
    'id_number'
  );

  insert into public.parent_students (parent_id, student_id)
  values (v_parent, p_student)
  on conflict do nothing;

  delete from public.parent_link_attempts where student_id = p_student;

  return '';
end
$function$;

comment on function public.request_parent_link(uuid, text, text) is
  'Links a learner to the calling parent once the phone on file and the learner''s ID number both match. Returns '' on success, otherwise the message to show the parent.';

-- The client needs to call it and nothing else on this table. anon is left
-- out entirely: there is no unauthenticated way to link a child.
revoke execute on function public.request_parent_link(uuid, text, text) from public, anon;
grant execute on function public.request_parent_link(uuid, text, text) to authenticated;
