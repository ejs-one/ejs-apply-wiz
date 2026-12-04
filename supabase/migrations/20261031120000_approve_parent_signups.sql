-- Parents are approved when they sign up.
--
-- handle_new_user marked *every* account 'pending' as soon as the first admin
-- existed. That is the right default for staff (teacher / prefect), but it
-- dead-ended parents: find_learners_by_phone() and
-- start_parent_link_verification() both refuse a non-approved parent, and no
-- function or trigger in the schema ever set account_status back to 'approved'.
--
-- A parent's access is gated by the one-time code sent to the phone number
-- already recorded against the learner (students.parent_phone), not by this
-- flag, so approving the account at sign-up does not by itself expose learner
-- data. Staff accounts still require manual approval.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
DECLARE
  admin_exists boolean;
  signup_role text;
  assigned_role public.app_role;
  v_profile_role public.app_role;
BEGIN
  IF EXISTS (SELECT 1 FROM public.admin_whitelist WHERE email = NEW.email) THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin')
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;
  IF EXISTS (SELECT 1 FROM public.ces_accounts WHERE lower(trim(email)) = lower(NEW.email)) THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'ces')
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'admin') INTO admin_exists;
  signup_role := NEW.raw_user_meta_data->>'signup_role';

  IF NOT admin_exists THEN
    assigned_role := 'admin'::public.app_role;
  ELSIF signup_role = 'prefect' THEN
    assigned_role := 'prefect'::public.app_role;
  ELSIF lower(coalesce(NEW.raw_user_meta_data->>'role', '')) = 'parent'
     OR signup_role = 'parent' THEN
    assigned_role := 'parent'::public.app_role;
  ELSE
    assigned_role := 'teacher'::public.app_role;
  END IF;

  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, assigned_role)
  ON CONFLICT (user_id, role) DO NOTHING;

  SELECT ur.role INTO v_profile_role
  FROM public.user_roles ur
  WHERE ur.user_id = NEW.id
  ORDER BY CASE ur.role WHEN 'admin' THEN 0 WHEN 'teacher' THEN 1
                        WHEN 'prefect' THEN 2 WHEN 'parent' THEN 3 ELSE 4 END
  LIMIT 1;

  INSERT INTO public.profiles (id, user_id, email, full_name, account_status, role)
  VALUES (
    NEW.id, NEW.id, NEW.email,
    coalesce(NEW.raw_user_meta_data->>'full_name', ''),
    CASE
      WHEN NOT admin_exists THEN 'approved'
      WHEN v_profile_role = 'parent'::public.app_role THEN 'approved'
      ELSE 'pending'
    END,
    v_profile_role
  )
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$function$;

-- Backfill the parents already stranded in 'pending' so they can use the
-- portal without waiting for an administrator.
update public.profiles
set account_status = 'approved'
where role = 'parent'
  and account_status = 'pending';
