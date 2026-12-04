
ALTER TABLE public.enrolled_learners
  ADD COLUMN IF NOT EXISTS dob date,
  ADD COLUMN IF NOT EXISTS gender text,
  ADD COLUMN IF NOT EXISTS home_language text,
  ADD COLUMN IF NOT EXISTS religion text,
  ADD COLUMN IF NOT EXISTS boarding_status text,
  ADD COLUMN IF NOT EXISTS transport text,
  ADD COLUMN IF NOT EXISTS learner_cell text,
  ADD COLUMN IF NOT EXISTS learner_email text,
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS emergency_name text,
  ADD COLUMN IF NOT EXISTS emergency_phone text,
  ADD COLUMN IF NOT EXISTS medical_aid text,
  ADD COLUMN IF NOT EXISTS medical_aid_number text,
  ADD COLUMN IF NOT EXISTS doctor_name text,
  ADD COLUMN IF NOT EXISTS doctor_contact text,
  ADD COLUMN IF NOT EXISTS medical_conditions text,
  ADD COLUMN IF NOT EXISTS dexterity text,
  ADD COLUMN IF NOT EXISTS social_grant text;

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
    'current_grade', el.current_grade,
    'dob', el.dob,
    'gender', el.gender,
    'home_language', el.home_language,
    'religion', el.religion,
    'boarding_status', el.boarding_status,
    'transport', el.transport,
    'learner_cell', el.learner_cell,
    'learner_email', el.learner_email,
    'address', el.address,
    'emergency_name', el.emergency_name,
    'emergency_phone', el.emergency_phone,
    'medical_aid', el.medical_aid,
    'medical_aid_number', el.medical_aid_number,
    'doctor_name', el.doctor_name,
    'doctor_contact', el.doctor_contact,
    'medical_conditions', el.medical_conditions,
    'dexterity', el.dexterity,
    'social_grant', el.social_grant
  )
  FROM public.enrolled_learners el
  WHERE lower(trim(el.id_number)) = lower(trim(_id_number))
    AND lower(trim(el.surname)) = lower(trim(_surname))
  LIMIT 1
$$;
