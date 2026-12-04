-- Referral SMS flow + accepted-referral -> late application.
-- 1) Referrals capture SMS the parent immediately (referral_submission) with the
--    reference number issued by the trigger.
-- 2) When an admin approves a referred application, it is converted to a late
--    application (application_type = 'late') and the parent receives a
--    referral_accepted SMS pointing to the status lookup page, where they upload
--    the required documents to finalise the application.
-- 3) Reference numbers are already issued automatically for referred applications
--    by generate_reference_number (generic SDS-YYYY-NNNN branch).

-- 1) Allow the new SMS types in sms_log
ALTER TABLE public.sms_log DROP CONSTRAINT IF EXISTS sms_log_sms_type_check;
ALTER TABLE public.sms_log
  ADD CONSTRAINT sms_log_sms_type_check
  CHECK (sms_type IN (
    'submission',
    'approved',
    'rejected',
    'duplicate_notice',
    'late_submission',
    'reapp_approved',
    'reapp_rejected',
    'reapp_submission',
    'resubmitted',
    'referral_submission',
    'referral_accepted',
    'test'
  ));

-- 2) Seed the referral SMS templates (editable from Admin > SMS Templates)
INSERT INTO public.sms_templates (sms_type, template_text, description) VALUES
  ('referral_submission',
   'Sunnydale Secondary: {{learnerName}} has been referred for admission to the school. Your referral reference is {{refNumber}}. The school will contact you shortly. Enquiries: 035 474 1236',
   'Sent to the parent/guardian when a CES official captures a referral for admission'),
  ('referral_accepted',
   'Sunnydale Secondary: {{refNumber}} - {{learnerName}}''s referral has been ACCEPTED. Please complete the late application and upload the required documents here: {{applicationLink}}',
   'Sent to the parent/guardian when the school accepts (approves) a referral')
ON CONFLICT (sms_type) DO NOTHING;

-- 3) Backfill parent contact info on existing referrals so SMS and admin views work
UPDATE public.applications
SET parent1 = parent1 || jsonb_build_object(
      'cellPhone', coalesce(parent1->>'contactPhone', ''),
      'fullName', coalesce(parent1->>'contactName', '')
    )
WHERE application_type = 'referred'
  AND parent1 IS NOT NULL AND jsonb_typeof(parent1) = 'object'
  AND (parent1->>'cellPhone' IS NULL OR parent1->>'cellPhone' = '');

-- 4) create_referral: also record standard parent phone/name fields (used by the
--    send-sms edge function and admin detail view) and return the new app id.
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
  v_parent1 jsonb;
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

  -- Surface contact phone/name in the standard parent fields too (SMS uses
  -- parent1.cellPhone; admin views use parent1.fullName)
  v_parent1 := p_parent1 ||
    jsonb_build_object(
      'cellPhone', coalesce(p_parent1->>'contactPhone', ''),
      'fullName', coalesce(p_parent1->>'contactName', '')
    );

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
    v_parent1, coalesce(p_parent2, '{}'::jsonb), '{}'::jsonb,
    true, coalesce(p_referral, '{}'::jsonb), now()
  )
  RETURNING id INTO v_id;

  SELECT reference_number INTO v_reference FROM public.applications WHERE id = v_id;

  RETURN jsonb_build_object('success', true, 'id', v_id, 'reference_number', v_reference);
END;
$$;

-- 5) Document upload: approved applications remain finalised UNLESS they came from
--    an accepted referral (a late application still awaiting its required documents).
CREATE OR REPLACE FUNCTION public.attach_application_document(
  _reference_number text,
  _doc_key text,
  _storage_path text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  app public.applications;
BEGIN
  IF _doc_key NOT IN ('birthCertificate','term2Report','proofOfResidence','idDocuments','proofOfPayment') THEN
    RETURN jsonb_build_object('error', 'Unknown document type');
  END IF;

  SELECT * INTO app FROM public.applications
  WHERE reference_number = _reference_number LIMIT 1;

  IF app.id IS NULL THEN
    RETURN jsonb_build_object('error', 'Application not found');
  END IF;

  IF app.deleted_at IS NOT NULL THEN
    RETURN jsonb_build_object('error', 'This application is no longer on file');
  END IF;

  IF app.status = 'approved' AND app.referral IS NULL THEN
    RETURN jsonb_build_object('error', 'This application has already been approved and finalised');
  END IF;

  UPDATE public.applications
  SET file_paths = coalesce(file_paths, '{}'::jsonb) || jsonb_build_object(_doc_key, _storage_path),
      updated_at = now()
  WHERE id = app.id;

  RETURN jsonb_build_object('success', true);
END;
$function$;

-- 6) CES keeps reading their referrals after an accepted one moves to the late scope
DROP POLICY IF EXISTS "CES can read referred applications" ON public.applications;
CREATE POLICY "CES can read referred applications" ON public.applications
  FOR SELECT TO authenticated
  USING (public.is_ces(auth.uid()) AND (application_type = 'referred' OR referral IS NOT NULL));

-- 7) Status lookup surfaces referral info (and lets accepted-referral parents see who referred them)
CREATE OR REPLACE FUNCTION public.lookup_application_status(_reference_number text)
RETURNS json
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT json_build_object(
    'reference_number', a.reference_number,
    'learner_name', (a.learner->>'fullName'),
    'status', a.status::text,
    'application_type', a.application_type,
    'submitted_at', a.submitted_at,
    'decision_note', a.decision_note,
    'is_deleted', (a.deleted_at IS NOT NULL),
    'referral', COALESCE(a.referral, '{}'::jsonb),
    'has_referral', (a.referral IS NOT NULL),
    'documents', (
      SELECT coalesce(jsonb_object_agg(k, true), '{}'::jsonb)
      FROM jsonb_each_text(a.file_paths) AS t(k, v)
      WHERE v IS NOT NULL AND v <> ''
    ),
    'duplicates', CASE
      WHEN a.learner->>'idNumber' IS NOT NULL AND a.learner->>'idNumber' <> '' THEN (
        SELECT coalesce(
          jsonb_agg(jsonb_build_object(
            'id', b.id,
            'reference_number', b.reference_number,
            'submitted_at', b.submitted_at,
            'status', b.status::text,
            'is_most_recent', (b.submitted_at = (SELECT max(c.submitted_at) FROM public.applications c
                                                  WHERE c.learner->>'idNumber' = a.learner->>'idNumber'
                                                    AND c.deleted_at IS NULL))
          ) ORDER BY b.submitted_at DESC),
          '[]'::jsonb
        )
        FROM public.applications b
        WHERE b.learner->>'idNumber' = a.learner->>'idNumber'
          AND b.deleted_at IS NULL
      ) ELSE '[]'::jsonb
    END
  )
  FROM public.applications a
  WHERE a.reference_number = _reference_number
  LIMIT 1
$function$;

GRANT EXECUTE ON FUNCTION public.lookup_application_status(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_referral(jsonb, jsonb, jsonb, jsonb, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.attach_application_document(text, text, text) TO anon, authenticated;