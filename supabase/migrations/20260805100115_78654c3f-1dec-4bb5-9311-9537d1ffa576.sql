ALTER TABLE public.applications DROP CONSTRAINT IF EXISTS applications_application_type_check;
ALTER TABLE public.applications ADD CONSTRAINT applications_application_type_check CHECK (application_type = ANY (ARRAY['new'::text, 'reapplication'::text, 'late'::text]));

CREATE POLICY "Anyone can replace application documents"
ON storage.objects FOR UPDATE
USING (bucket_id = 'documents')
WITH CHECK (bucket_id = 'documents');