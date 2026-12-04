CREATE TYPE public.app_status AS ENUM ('standard', 'flagged', 'verified');

CREATE TABLE public.applications (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  submitted_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  status app_status NOT NULL DEFAULT 'standard',
  flag_reasons TEXT[] DEFAULT '{}',
  resolve_note TEXT,
  resolved_at TIMESTAMP WITH TIME ZONE,
  verification_checklist JSONB NOT NULL DEFAULT '{"datesVerified": false, "authenticityVerified": false, "feesAcknowledged": false}',
  learner JSONB NOT NULL,
  siblings JSONB NOT NULL DEFAULT '[]',
  parent1 JSONB NOT NULL,
  parent2 JSONB,
  file_paths JSONB NOT NULL DEFAULT '{}',
  declaration BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can submit applications"
  ON public.applications FOR INSERT
  WITH CHECK (true);

CREATE POLICY "Anyone can read applications"
  ON public.applications FOR SELECT
  USING (true);

CREATE POLICY "Anyone can update applications"
  ON public.applications FOR UPDATE
  USING (true);

INSERT INTO storage.buckets (id, name, public)
VALUES ('documents', 'documents', true);

CREATE POLICY "Anyone can upload documents"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'documents');

CREATE POLICY "Anyone can read documents"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'documents');

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER update_applications_updated_at
  BEFORE UPDATE ON public.applications
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();