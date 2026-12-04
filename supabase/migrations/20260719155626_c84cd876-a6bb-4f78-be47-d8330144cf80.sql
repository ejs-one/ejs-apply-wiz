
-- 1) Application type column
ALTER TABLE public.applications
  ADD COLUMN IF NOT EXISTS application_type text NOT NULL DEFAULT 'new'
    CHECK (application_type IN ('new','reapplication'));

-- 2) Re-application sequence
CREATE SEQUENCE IF NOT EXISTS public.reapplication_ref_seq START WITH 1 INCREMENT BY 1;

-- 3) Update reference number trigger to branch by type
CREATE OR REPLACE FUNCTION public.generate_reference_number()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  seq_val integer;
  ref_year text;
BEGIN
  ref_year := to_char(now(), 'YYYY');
  IF NEW.application_type = 'reapplication' THEN
    seq_val := nextval('public.reapplication_ref_seq');
    NEW.reference_number := 'SDS-R-' || ref_year || '-' || lpad(seq_val::text, 4, '0');
  ELSE
    seq_val := nextval('public.application_ref_seq');
    NEW.reference_number := 'SDS-' || ref_year || '-' || lpad(seq_val::text, 4, '0');
  END IF;
  RETURN NEW;
END;
$$;

-- 4) Enrolled learners table
CREATE TABLE IF NOT EXISTS public.enrolled_learners (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  id_number text NOT NULL UNIQUE,
  surname text NOT NULL,
  first_name text NOT NULL,
  current_grade text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.enrolled_learners TO authenticated;
GRANT ALL ON public.enrolled_learners TO service_role;

ALTER TABLE public.enrolled_learners ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can read enrolled_learners"
  ON public.enrolled_learners FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid()));

CREATE POLICY "Admins can insert enrolled_learners"
  ON public.enrolled_learners FOR INSERT TO authenticated
  WITH CHECK (public.is_admin(auth.uid()));

CREATE POLICY "Admins can update enrolled_learners"
  ON public.enrolled_learners FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid()));

CREATE POLICY "Admins can delete enrolled_learners"
  ON public.enrolled_learners FOR DELETE TO authenticated
  USING (public.is_admin(auth.uid()));

CREATE TRIGGER update_enrolled_learners_updated_at
  BEFORE UPDATE ON public.enrolled_learners
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 5) Public verification RPC — used by anon on the re-application form
CREATE OR REPLACE FUNCTION public.verify_enrolled_learner(_id_number text, _surname text)
RETURNS json
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT json_build_object(
    'id_number', el.id_number,
    'surname', el.surname,
    'first_name', el.first_name,
    'current_grade', el.current_grade
  )
  FROM public.enrolled_learners el
  WHERE lower(trim(el.id_number)) = lower(trim(_id_number))
    AND lower(trim(el.surname)) = lower(trim(_surname))
  LIMIT 1
$$;

GRANT EXECUTE ON FUNCTION public.verify_enrolled_learner(text, text) TO anon, authenticated;

-- 6) Extend lookup_application_status to include application_type
CREATE OR REPLACE FUNCTION public.lookup_application_status(_reference_number text)
RETURNS json
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT json_build_object(
    'reference_number', a.reference_number,
    'learner_name', (a.learner->>'fullName'),
    'status', a.status::text,
    'application_type', a.application_type,
    'submitted_at', a.submitted_at,
    'decision_note', a.decision_note
  )
  FROM public.applications a
  WHERE a.reference_number = _reference_number
  LIMIT 1
$$;

-- 7) Seed SMS templates for re-applications
INSERT INTO public.sms_templates (sms_type, template_text, description) VALUES
  ('reapp_submission',
   'Sunnydale Secondary: Re-application received for {{learnerName}}. Ref: {{refNumber}}. Bring proof of R2700 deposit on registration day. Enquiries: 035 474 1236',
   'Sent when a re-application is submitted'),
  ('reapp_approved',
   'Sunnydale Secondary: Re-registration APPROVED for {{learnerName}} (Ref {{refNumber}}). {{decisionNote}}See you next year. Enquiries: 035 474 1236',
   'Sent when a re-application is approved'),
  ('reapp_rejected',
   'Sunnydale Secondary: Re-registration for {{learnerName}} (Ref {{refNumber}}) was not approved. {{decisionNote}}Please contact the school: 035 474 1236',
   'Sent when a re-application is rejected')
ON CONFLICT DO NOTHING;
