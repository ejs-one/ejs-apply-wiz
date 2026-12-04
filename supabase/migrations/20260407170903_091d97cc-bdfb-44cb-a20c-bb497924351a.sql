CREATE TABLE public.sms_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sms_type text NOT NULL UNIQUE,
  template_text text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.sms_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can read sms_templates"
  ON public.sms_templates FOR SELECT
  TO authenticated
  USING (public.is_admin(auth.uid()));

CREATE POLICY "Admins can update sms_templates"
  ON public.sms_templates FOR UPDATE
  TO authenticated
  USING (public.is_admin(auth.uid()));

CREATE POLICY "Admins can insert sms_templates"
  ON public.sms_templates FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin(auth.uid()));

CREATE POLICY "Admins can delete sms_templates"
  ON public.sms_templates FOR DELETE
  TO authenticated
  USING (public.is_admin(auth.uid()));

CREATE TRIGGER update_sms_templates_updated_at
  BEFORE UPDATE ON public.sms_templates
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.sms_templates (sms_type, template_text, description) VALUES
  ('submission', 'Sunnydale Secondary: Application received for {{learnerName}}. Your reference number is {{refNumber}}. Keep this for future enquiries. Feedback from 1 August 2026.', 'Sent when a new application is submitted'),
  ('approved', 'Sunnydale Secondary: Application {{refNumber}} for {{learnerName}} has been APPROVED. Please visit the school to collect the final registration form. Tel: 035 474 1236.', 'Sent when an application is approved'),
  ('rejected', 'Sunnydale Secondary: Application {{refNumber}} for {{learnerName}} has not been successful. {{decisionNote}}For enquiries, Tel: 035 474 1236.', 'Sent when an application is rejected');