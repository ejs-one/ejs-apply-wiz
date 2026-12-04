-- Create sms_log table
CREATE TABLE public.sms_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid REFERENCES public.applications(id) ON DELETE SET NULL,
  reference_number text,
  phone_number text NOT NULL,
  message text NOT NULL,
  sms_type text NOT NULL CHECK (sms_type IN ('submission', 'approved', 'rejected')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'delivered', 'failed', 'unknown')),
  external_message_id text,
  error_details text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.sms_log ENABLE ROW LEVEL SECURITY;

-- Only admins can read
CREATE POLICY "Admins can read sms_log"
  ON public.sms_log FOR SELECT
  TO authenticated
  USING (public.is_admin(auth.uid()));

-- System can insert (via service role from edge functions)
CREATE POLICY "Service can insert sms_log"
  ON public.sms_log FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

-- System can update delivery status
CREATE POLICY "Service can update sms_log"
  ON public.sms_log FOR UPDATE
  TO anon, authenticated
  USING (true);

-- Trigger for updated_at
CREATE TRIGGER update_sms_log_updated_at
  BEFORE UPDATE ON public.sms_log
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Index for phone number lookups
CREATE INDEX idx_sms_log_phone ON public.sms_log(phone_number);
CREATE INDEX idx_sms_log_reference ON public.sms_log(reference_number);