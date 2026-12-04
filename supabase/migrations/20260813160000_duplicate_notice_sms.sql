-- Seed SMS template for duplicate application notices.
-- Sent automatically by the send-sms edge function when a submission-type
-- notification is triggered for a learner who already has another application
-- on file. Uses {{refNumber}} (most recent / kept) and {{previousRefNumber}}
-- (earlier application reference number(s) that have been set aside).
INSERT INTO public.sms_templates (sms_type, template_text, description) VALUES
  ('duplicate_notice',
   'Sunnydale Secondary: Another application was found for {{learnerName}}. The most recent application (Ref: {{refNumber}}) will be taken into account. Earlier application(s) (Ref: {{previousRefNumber}}) have been set aside. Enquiries: 035 474 1236',
   'Sent when an application is submitted/updated and the learner already has another application on file')
ON CONFLICT (sms_type) DO NOTHING;
