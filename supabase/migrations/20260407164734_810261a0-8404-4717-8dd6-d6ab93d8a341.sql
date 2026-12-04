-- Add new status values to the app_status enum
ALTER TYPE public.app_status ADD VALUE IF NOT EXISTS 'approved';
ALTER TYPE public.app_status ADD VALUE IF NOT EXISTS 'rejected';

-- Create a sequence for reference numbers
CREATE SEQUENCE IF NOT EXISTS public.application_ref_seq START WITH 1 INCREMENT BY 1;

-- Add reference_number and decision_note columns
ALTER TABLE public.applications 
  ADD COLUMN IF NOT EXISTS reference_number text UNIQUE,
  ADD COLUMN IF NOT EXISTS decision_note text;

-- Create function to auto-generate reference numbers
CREATE OR REPLACE FUNCTION public.generate_reference_number()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  seq_val integer;
  ref_year text;
BEGIN
  seq_val := nextval('public.application_ref_seq');
  ref_year := to_char(now(), 'YYYY');
  NEW.reference_number := 'SDS-' || ref_year || '-' || lpad(seq_val::text, 4, '0');
  RETURN NEW;
END;
$$;

-- Create trigger to auto-assign reference number on insert
CREATE TRIGGER set_reference_number
  BEFORE INSERT ON public.applications
  FOR EACH ROW
  WHEN (NEW.reference_number IS NULL)
  EXECUTE FUNCTION public.generate_reference_number();