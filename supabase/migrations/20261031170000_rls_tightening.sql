-- RLS tightening.
--
-- registrations carried three placeholder policies that were never scoped:
--
--   * SELECT using (true)  -> any signed-in account (a prefect, a parent) could
--                             read all 154 rows, including form_data with the
--                             learner's ID number and the parent's phone number
--   * UPDATE using (true)  -> any signed-in account could rewrite any row,
--                             e.g. flip status to 'printed'
--
-- The lookup page only ever needs reference_number, status and created_at for
-- the single reference that was typed in, so it gets a function that returns
-- exactly those three fields instead of the whole table.
--
-- get_whitelist_with_roles had no caller check at all and was executable by
-- anon, so the full list of admin e-mail addresses was public.

drop policy if exists "Public can lookup registration by reference" on public.registrations;
drop policy if exists "Public can lookup registration" on public.registrations;
drop policy if exists "Service can update registration" on public.registrations;

create or replace function public.lookup_registration(_reference_number text)
returns table(reference_number text, status text, created_at timestamp with time zone)
language sql
stable
security definer
set search_path to ''
as $function$
  select r.reference_number, r.status, r.created_at
  from public.registrations r
  where upper(btrim(r.reference_number)) = upper(btrim(coalesce(_reference_number, '')))
  limit 1;
$function$;

revoke all on function public.lookup_registration(text) from public;
grant execute on function public.lookup_registration(text) to anon, authenticated;

create or replace function public.get_whitelist_with_roles()
returns json
language sql
stable
security definer
set search_path to 'public'
as $function$
  select case
    when public.is_admin(auth.uid()) then (
      select json_agg(json_build_object(
        'id', w.id,
        'email', w.email,
        'created_at', w.created_at,
        'user_id', au.id,
        'role', ur.role
      ) order by w.created_at desc)
      from public.admin_whitelist w
      left join auth.users au on au.email = w.email
      left join public.user_roles ur on ur.user_id = au.id
    )
    else null
  end;
$function$;

-- TRUNCATE is not subject to row level security, and PostgREST never issues it.
-- Neither is REFERENCES or TRIGGER needed by the API roles, so drop them all.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;

notify pgrst, 'reload schema';
