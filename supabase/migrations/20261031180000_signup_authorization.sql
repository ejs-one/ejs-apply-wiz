-- 20261031180000_signup_authorization.sql
--
-- Public sign-up must never mint a staff identity.
--
-- Before this migration any anonymous caller could POST /auth/v1/signup with
--   { "data": { "signup_role": "prefect" } }
-- and receive a prefect account. `handle_new_user` trusted user-controlled
-- metadata, and no RLS policy consulted `account_status`, so the account could
-- read every learner's parent phone number and date of birth while "pending".
--
-- Rules now:
--   * A public sign-up is always a parent account.
--   * teacher / prefect is only assigned when the account was provisioned by an
--     administrator. `create-teacher` sets app_metadata.staff_provisioned and
--     confirms the e-mail at insert; user-controlled metadata alone is ignored.
--   * teacher / prefect table access additionally requires
--     account_status = 'approved' (enforced in has_role), so a pending staff
--     row can read nothing.
--   * The first-user bootstrap only applies to a completely empty install.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  admin_exists boolean;
  signup_role text;
  staff_provisioned boolean;
  assigned_role public.app_role;
  v_profile_role public.app_role;
BEGIN
  signup_role := NEW.raw_user_meta_data->>'signup_role';

  -- Only an administrator provisioning an account may set a staff role.
  -- app_metadata is not writable by the public sign-up endpoint. The
  -- e-mail-confirmed clause keeps older admin tooling working: create-teacher
  -- creates users with email_confirm = true, while public sign-ups are always
  -- inserted unconfirmed because mailer_autoconfirm is off.
  staff_provisioned :=
    coalesce(NEW.raw_app_meta_data->>'staff_provisioned', 'false') = 'true'
    OR (NEW.email_confirmed_at IS NOT NULL AND signup_role IN ('teacher', 'prefect'));

  IF EXISTS (SELECT 1 FROM public.admin_whitelist WHERE email = NEW.email) THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin')
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;

  IF EXISTS (SELECT 1 FROM public.ces_accounts WHERE lower(trim(email)) = lower(NEW.email)) THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'ces')
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE role IN ('admin', 'super_admin')
  ) INTO admin_exists;

  -- Bootstrap only on a genuinely empty install. Previously "no admin" was
  -- enough, so deleting the last admin made the next public sign-up an admin.
  IF NOT admin_exists AND NOT EXISTS (SELECT 1 FROM public.user_roles) THEN
    assigned_role := 'admin'::public.app_role;
  ELSIF staff_provisioned AND signup_role = 'prefect' THEN
    assigned_role := 'prefect'::public.app_role;
  ELSIF staff_provisioned AND signup_role = 'teacher' THEN
    assigned_role := 'teacher'::public.app_role;
  ELSE
    assigned_role := 'parent'::public.app_role;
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
      WHEN v_profile_role IN ('parent', 'admin', 'super_admin', 'ces') THEN 'approved'
      WHEN staff_provisioned THEN 'approved'
      ELSE 'pending'
    END,
    v_profile_role
  )
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$function$;

-- Staff / prefect roles are inert until an administrator approves the account.
-- Admin, clerk, CES, and parent roles are unaffected: admins created through the
-- whitelist are trusted, and parents are the public sign-up role.
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE ur.user_id = _user_id
      AND (ur.role = _role OR (ur.role = 'super_admin' AND _role = 'admin'))
      AND (
        ur.role NOT IN ('teacher'::public.app_role, 'prefect'::public.app_role)
        OR EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.user_id = _user_id
            AND p.account_status = 'approved'
        )
      )
  );
$function$;
