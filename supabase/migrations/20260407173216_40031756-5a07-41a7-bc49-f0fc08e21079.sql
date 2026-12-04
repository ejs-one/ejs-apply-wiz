
-- ============================================
-- 1. FIX APPLICATIONS TABLE RLS
-- ============================================

-- Drop overly permissive policies
DROP POLICY IF EXISTS "Anyone can read applications" ON public.applications;
DROP POLICY IF EXISTS "Anyone can update applications" ON public.applications;

-- Admin-only SELECT
CREATE POLICY "Admins can read applications"
  ON public.applications FOR SELECT
  TO authenticated
  USING (public.is_admin(auth.uid()));

-- Admin-only UPDATE
CREATE POLICY "Admins can update applications"
  ON public.applications FOR UPDATE
  TO authenticated
  USING (public.is_admin(auth.uid()));

-- ============================================
-- 2. CREATE SECURE STATUS LOOKUP RPC
-- ============================================

CREATE OR REPLACE FUNCTION public.lookup_application_status(_reference_number text)
RETURNS json
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT json_build_object(
    'reference_number', a.reference_number,
    'learner_name', (a.learner->>'fullName'),
    'status', a.status::text,
    'submitted_at', a.submitted_at,
    'decision_note', a.decision_note
  )
  FROM public.applications a
  WHERE a.reference_number = _reference_number
  LIMIT 1
$$;

-- ============================================
-- 3. FIX SMS_LOG TABLE RLS
-- ============================================

-- Drop open insert/update policies
DROP POLICY IF EXISTS "Service can insert sms_log" ON public.sms_log;
DROP POLICY IF EXISTS "Service can update sms_log" ON public.sms_log;

-- No new anon/authenticated INSERT/UPDATE policies needed.
-- The edge function uses service_role_key which bypasses RLS.

-- ============================================
-- 4. FIX STORAGE BUCKET
-- ============================================

-- Make bucket private
UPDATE storage.buckets SET public = false WHERE id = 'documents';

-- Drop open storage policies
DROP POLICY IF EXISTS "Anyone can read documents" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can upload documents" ON storage.objects;

-- Admin-only read
CREATE POLICY "Admins can read documents"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'documents' AND public.is_admin(auth.uid()));

-- Allow anonymous uploads (needed for application submission form)
CREATE POLICY "Anyone can upload application documents"
  ON storage.objects FOR INSERT
  TO anon, authenticated
  WITH CHECK (bucket_id = 'documents');
