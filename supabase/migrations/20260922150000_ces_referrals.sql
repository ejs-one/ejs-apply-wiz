-- CES (Community Engagement Specialists / referring officials) referral capture
-- Admins create CES accounts from the Admin > CES Access tab. CES log in with the
-- provided credentials at /ces/login and capture learner referrals for admission.
-- Referrals are stored as applications with application_type = 'referred' and appear
-- as a dedicated scope on the admin dashboard.

-- 1) CES accounts table (credential sheet for the admin tab)
CREATE TABLE IF NOT EXISTS public.ces_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  password text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.ces_accounts ENABLE ROW LEVEL SECURITY;

-- Admins can read the CES list (it holds the credential sheet); the login gate
-- check_ces_account is SECURITY DEFINER and bypasses RLS, so no need to expose it publicly
CREATE POLICY "Admins can read ces accounts" ON public.ces_accounts
  FOR SELECT TO authenticated USING (public.is_admin(auth.uid()));

CREATE POLICY "Admins can insert ces accounts" ON public.ces_accounts
  FOR INSERT TO authenticated WITH CHECK (public.is_admin(auth.uid()));

-- 2) is_ces RPC — user has the 'ces' role
CREATE OR REPLACE FUNCTION public.is_ces(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = 'ces'
  );
$$;

-- 3) check_ces_account RPC — login gate for /ces/login
CREATE OR REPLACE FUNCTION public.check_ces_account(_email text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.ces_accounts
    WHERE lower(trim(email)) = lower(trim(_email))
  );
$$;

-- 4) Auto-assign 'ces' role to emailed users on signup (future-proofing; admin-created
--    accounts insert the role directly)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.admin_whitelist WHERE email = NEW.email) THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin')
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;
  IF EXISTS (SELECT 1 FROM public.ces_accounts WHERE lower(trim(email)) = lower(NEW.email)) THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'ces')
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

-- 5) create_ces_account RPC — admin creates a CES auth account + role + credential sheet
CREATE OR REPLACE FUNCTION public.create_ces_account(p_name text, p_email text, p_password text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_email text;
  v_name text;
  v_password text;
  v_credential_id uuid;
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN
    RETURN jsonb_build_object('error', 'Not authorised');
  END IF;

  v_name := nullif(btrim(p_name), '');
  v_email := lower(btrim(coalesce(p_email, '')));
  v_password := p_password;

  IF v_name IS NULL THEN
    RETURN jsonb_build_object('error', 'Name is required');
  END IF;
  IF v_email = '' OR position('@' in v_email) = 0 THEN
    RETURN jsonb_build_object('error', 'A valid email is required');
  END IF;
  IF length(coalesce(v_password, '')) < 6 THEN
    RETURN jsonb_build_object('error', 'Password must be at least 6 characters');
  END IF;
  IF EXISTS (SELECT 1 FROM public.ces_accounts WHERE lower(trim(email)) = v_email) THEN
    RETURN jsonb_build_object('error', 'Email already has a CES account');
  END IF;

  -- Create the auth user directly (email confirmed so they can sign in immediately)
  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token
  ) VALUES (
    '00000000-0000-0000-0000-000000000000',
    gen_random_uuid(),
    'authenticated',
    'authenticated',
    v_email,
    extensions.crypt(v_password, extensions.gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('name', v_name),
    now(), now(),
    '', '', '', ''
  )
  RETURNING id INTO v_user_id;

  -- Link an email identity so sign-in resolves the account
  INSERT INTO auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  VALUES (gen_random_uuid(), v_user_id, v_user_id::text,
          jsonb_build_object('sub', v_user_id::text, 'email', v_email, 'email_verified', true),
          'email', now(), now(), now());

  -- Assign the CES role and record the credential sheet for the admin tab
  INSERT INTO public.user_roles (user_id, role) VALUES (v_user_id, 'ces')
  ON CONFLICT (user_id, role) DO NOTHING;

  INSERT INTO public.ces_accounts (name, email, password)
  VALUES (v_name, v_email, v_password)
  RETURNING id INTO v_credential_id;

  RETURN jsonb_build_object(
    'success', true,
    'id', v_credential_id,
    'name', v_name,
    'email', v_email,
    'password', v_password,
    'user_id', v_user_id
  );
END;
$$;

-- 6) delete_ces_account RPC — admin permanently removes a CES account (auth user, roles)
CREATE OR REPLACE FUNCTION public.delete_ces_account(p_account_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_email text;
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN
    RETURN jsonb_build_object('error', 'Not authorised');
  END IF;

  SELECT a.email INTO v_email FROM public.ces_accounts WHERE id = p_account_id;

  IF v_email IS NULL THEN
    RETURN jsonb_build_object('error', 'Account not found');
  END IF;

  SELECT u.id INTO v_user_id FROM auth.users u WHERE lower(u.email) = lower(v_email) LIMIT 1;

  DELETE FROM public.ces_accounts WHERE id = p_account_id;

  IF v_user_id IS NOT NULL THEN
    DELETE FROM auth.users WHERE id = v_user_id;
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- 7) create_referral RPC — CES (or admin) captures a referral for admission
CREATE OR REPLACE FUNCTION public.create_referral(
  p_learner jsonb,
  p_parent1 jsonb,
  p_referral jsonb,
  p_siblings jsonb DEFAULT '[]'::jsonb,
  p_parent2 jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_reference text;
  v_existing record;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('error', 'Sign in required');
  END IF;
  IF NOT (public.is_ces(auth.uid()) OR public.is_admin(auth.uid())) THEN
    RETURN jsonb_build_object('error', 'Not authorised');
  END IF;

  IF p_learner IS NULL OR jsonb_typeof(p_learner) <> 'object' OR p_learner->>'fullName' IS NULL OR p_learner->>'fullName' = '' THEN
    RETURN jsonb_build_object('error', 'Learner full name is required');
  END IF;
  IF p_learner->>'idNumber' IS NULL OR p_learner->>'idNumber' = '' THEN
    RETURN jsonb_build_object('error', 'Learner ID number is required');
  END IF;
  IF p_parent1 IS NULL OR jsonb_typeof(p_parent1) <> 'object' OR p_parent1->>'contactName' IS NULL OR p_parent1->>'contactName' = '' THEN
    RETURN jsonb_build_object('error', 'Parent/guardian contact name is required');
  END IF;

  -- One application per learner: block if an active (non-rejected) application exists
  SELECT a.reference_number, a.status::text AS status
  INTO v_existing
  FROM public.applications a
  WHERE a.learner->>'idNumber' = p_learner->>'idNumber'
    AND a.deleted_at IS NULL
    AND a.status <> 'rejected'
  ORDER BY a.submitted_at DESC
  LIMIT 1;

  IF v_existing.reference_number IS NOT NULL THEN
    RETURN jsonb_build_object(
      'error', 'duplicate',
      'reference_number', v_existing.reference_number,
      'status', v_existing.status
    );
  END IF;

  INSERT INTO public.applications (
    application_type, status, learner, siblings, parent1, parent2,
    file_paths, declaration, referral, submitted_at
  ) VALUES (
    'referred', 'standard', p_learner, coalesce(p_siblings, '[]'::jsonb),
    p_parent1, coalesce(p_parent2, '{}'::jsonb), '{}'::jsonb,
    true, coalesce(p_referral, '{}'::jsonb), now()
  )
  RETURNING id INTO v_id;

  SELECT reference_number INTO v_reference FROM public.applications WHERE id = v_id;

  RETURN jsonb_build_object('success', true, 'reference_number', v_reference);
END;
$$;

-- 8) Extend allowed application types to include 'referred'
ALTER TABLE public.applications DROP CONSTRAINT IF EXISTS applications_application_type_check;
ALTER TABLE public.applications ADD CONSTRAINT applications_application_type_check
  CHECK (application_type = ANY (ARRAY['new'::text, 'reapplication'::text, 'late'::text, 'referred'::text]));

-- 9) Referral metadata column
ALTER TABLE public.applications ADD COLUMN IF NOT EXISTS referral jsonb;

-- 10) RLS: CES (and admins) can insert referred applications directly
CREATE POLICY "CES and admins can submit referred applications" ON public.applications
  FOR INSERT TO authenticated
  WITH CHECK (
    application_type = 'referred'
    AND (public.is_ces(auth.uid()) OR public.is_admin(auth.uid()))
    AND learner IS NOT NULL AND jsonb_typeof(learner) = 'object'
    AND parent1 IS NOT NULL AND jsonb_typeof(parent1) = 'object'
    AND status IN ('standard','flagged')
  );

-- 11) RLS: CES can read referred applications (their referral dashboard)
CREATE POLICY "CES can read referred applications" ON public.applications
  FOR SELECT TO authenticated
  USING (public.is_ces(auth.uid()) AND application_type = 'referred');

-- 12) RLS: admins can permanently delete applications (was missing — permanent delete
--     previously failed with an RLS error)
CREATE POLICY "Admins can delete applications" ON public.applications
  FOR DELETE TO authenticated
  USING (public.is_admin(auth.uid()));

-- 13) check_duplicate_application: referred / late applications count as doc-complete
--     (no documents are required for them initially)
CREATE OR REPLACE FUNCTION public.check_duplicate_application(_id_number text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  matches jsonb;
  most_recent jsonb;
BEGIN
  SELECT coalesce(
    jsonb_agg(r.j ORDER BY r.submitted_at DESC),
    '[]'::jsonb
  )
  FROM (
    SELECT jsonb_build_object(
      'id', a.id,
      'reference_number', a.reference_number,
      'submitted_at', a.submitted_at,
      'status', a.status::text,
      'application_type', a.application_type::text,
      'doc_complete',
        CASE
          WHEN a.application_type IN ('late','referred') THEN true
          WHEN a.application_type = 'reapplication' THEN
            COALESCE(a.file_paths->>'proofOfResidence', '') <> ''
          ELSE
            COALESCE(a.file_paths->>'birthCertificate', '') <> ''
            AND COALESCE(a.file_paths->>'term2Report', '') <> ''
            AND COALESCE(a.file_paths->>'proofOfResidence', '') <> ''
            AND COALESCE(a.file_paths->>'idDocuments', '') <> ''
        END,
      'is_most_recent', false
    ) AS j,
    a.submitted_at
    FROM public.applications a
    WHERE lower(a.learner->>'idNumber') = lower(_id_number)
      AND a.deleted_at IS NULL
  ) r
  INTO matches;

  IF matches IS NULL OR jsonb_array_length(matches) = 0 THEN
    RETURN jsonb_build_object('exists', false);
  END IF;

  matches = jsonb_set(matches, '{0,is_most_recent}', 'true');
  most_recent := matches->0;

  RETURN jsonb_build_object(
    'exists', true,
    'id', most_recent->>'id',
    'reference_number', most_recent->>'reference_number',
    'submitted_at', most_recent->>'submitted_at',
    'status', most_recent->>'status',
    'application_type', most_recent->>'application_type',
    'doc_complete', (most_recent->>'doc_complete')::boolean,
    'duplicates', matches
  );
END;
$$;

-- 14) Grants
REVOKE ALL ON FUNCTION public.is_ces(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.is_ces(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.check_ces_account(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_ces_account(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_ces_account(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_referral(jsonb, jsonb, jsonb, jsonb, jsonb) TO authenticated;