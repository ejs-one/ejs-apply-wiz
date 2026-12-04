-- 20261031181000_signup_roles_explicit.sql
--
-- Follow-up to 20261031180000_signup_authorization.
--
-- GoTrue's Admin API inserts auth.users first and attaches user_metadata /
-- app_metadata in a follow-up UPDATE, so an AFTER INSERT trigger cannot see
-- `signup_role` or `staff_provisioned` for admin-created accounts. Any
-- trigger-side "is this an admin provisioning?" check is therefore unreliable,
-- and the e-mail-confirmed clause would become a self-service staff hole again
-- if `mailer_autoconfirm` were ever enabled.
--
-- Final rule: handle_new_user never assigns teacher or prefect. Admin tooling
-- (create-teacher) grants those explicitly through the service role after the
-- account exists, and `has_role` requires account_status = 'approved'.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  admin_exists boolean;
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

  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE role IN ('admin', 'super_admin')
  ) INTO admin_exists;

  -- Bootstrap only on a genuinely empty install, never just because the last
  -- admin was removed.
  IF NOT admin_exists AND NOT EXISTS (SELECT 1 FROM public.user_roles) THEN
    assigned_role := 'admin'::public.app_role;
  ELSE
    -- Public sign-up is a parent account. teacher / prefect are granted by
    -- create-teacher, never from user-controlled metadata.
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
      ELSE 'pending'
    END,
    v_profile_role
  )
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$function$;
