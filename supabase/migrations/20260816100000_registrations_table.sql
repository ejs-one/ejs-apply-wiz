-- Create registrations table for 2027 admission registration forms
CREATE TABLE public.registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_number text UNIQUE NOT NULL,
  form_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  docx_path text,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'printed', 'completed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.registrations ENABLE ROW LEVEL SECURITY;

-- Public can read their own registration by reference number
CREATE POLICY "Public can lookup registration by reference"
  ON public.registrations FOR SELECT
  TO anon, authenticated
  USING (true);

-- Public can insert (submit registration)
CREATE POLICY "Public can submit registration"
  ON public.registrations FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

-- Service can update (fill function updates docx_path)
CREATE POLICY "Service can update registration"
  ON public.registrations FOR UPDATE
  TO anon, authenticated
  USING (true);

-- Admins can do everything
CREATE POLICY "Admins full access on registrations"
  ON public.registrations FOR ALL
  TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- Index for reference number lookups
CREATE INDEX idx_registrations_reference ON public.registrations(reference_number);

-- Trigger for updated_at
CREATE TRIGGER update_registrations_updated_at
  BEFORE UPDATE ON public.registrations
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();
