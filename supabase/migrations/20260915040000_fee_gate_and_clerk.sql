-- Fee-gated reapplications + clerk dashboard (Sunnydale 2026/2027)
-- Parents with outstanding fees (balance > R0.00) or no fee record are blocked
-- from reapplying. Admins/clerks can override blocks and capture payments.
--
-- NOTE: This was applied as two migrations due to PostgreSQL enum transaction
-- restrictions. The clerk enum value was added first, then this file's contents.

-- 1) Add override flag to enrolled_learners
ALTER TABLE public.enrolled_learners
  ADD COLUMN IF NOT EXISTS override_fee_block boolean DEFAULT false;

-- 2) Stamp account_no from learner_balances onto enrolled_learners (one-time)
UPDATE public.enrolled_learners el
SET account_no = lb.account_no
FROM public.learner_balances lb
WHERE lower(trim(el.surname)) = lower(trim(lb.surname))
  AND lower(trim(el.first_name)) = lower(trim(lb.first_name))
  AND ltrim(el.current_grade, '0') = ltrim(lb.grade, '0')
  AND el.account_no IS NULL;

-- 3) is_clerk RPC — checks if a user has the 'clerk' role
CREATE OR REPLACE FUNCTION public.is_clerk(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = 'clerk'
  );
$$;

-- 4) capture_fee_payment RPC — admin/clerk records a payment
CREATE OR REPLACE FUNCTION public.capture_fee_payment(
  p_account_no text,
  p_amount numeric,
  p_notes text DEFAULT NULL
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.learner_balances%ROWTYPE;
  v_existing RECORD;
BEGIN
  SELECT balance, total_owing, total_paid, as_of_date
  INTO v_existing
  FROM public.learner_balances
  WHERE account_no = p_account_no
  ORDER BY as_of_date DESC
  LIMIT 1;

  IF v_existing IS NULL THEN
    INSERT INTO public.learner_balances (account_no, surname, first_name, grade, total_owing, total_paid, balance, as_of_date, source_file)
    VALUES (p_account_no, 'UNKNOWN', 'UNKNOWN', NULL, 0, p_amount, -p_amount, CURRENT_DATE, 'manual-payment')
    RETURNING * INTO v_row;
  ELSE
    UPDATE public.learner_balances
    SET total_paid = v_existing.total_paid + p_amount,
        balance = v_existing.total_owing - (v_existing.total_paid + p_amount),
        as_of_date = CURRENT_DATE,
        updated_at = now()
    WHERE account_no = p_account_no
      AND as_of_date = v_existing.as_of_date
    RETURNING * INTO v_row;
  END IF;

  RETURN json_build_object(
    'account_no', v_row.account_no,
    'balance', v_row.balance,
    'total_paid', v_row.total_paid,
    'total_owing', v_row.total_owing,
    'as_of_date', v_row.as_of_date
  );
END;
$$;

-- 5) toggle_fee_block_override RPC — admin/clerk toggles the override
CREATE OR REPLACE FUNCTION public.toggle_fee_block_override(
  p_enrolled_learner_id uuid,
  p_override boolean
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.enrolled_learners
  SET override_fee_block = p_override
  WHERE id = p_enrolled_learner_id;
$$;

-- 6) Extend verify_enrolled_learner to return override_fee_block + enrolled_learner_id
CREATE OR REPLACE FUNCTION public.verify_enrolled_learner(_id_number text, _surname text)
RETURNS json
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT json_build_object(
    'id_number', el.id_number,
    'account_no', el.account_no,
    'surname', el.surname,
    'first_name', el.first_name,
    'current_grade', el.current_grade,
    'enrolled_learner_id', el.id,
    'override_fee_block', el.override_fee_block,
    'balance', lb.balance,
    'balance_total_owing', lb.total_owing,
    'balance_total_paid', lb.total_paid,
    'balance_as_of', lb.as_of_date
  )
  FROM public.enrolled_learners el
  LEFT JOIN LATERAL (
    SELECT lb.balance, lb.total_owing, lb.total_paid, lb.as_of_date
    FROM public.learner_balances lb
    WHERE lb.account_no = el.account_no
    ORDER BY lb.as_of_date DESC
    LIMIT 1
  ) lb ON true
  WHERE lower(trim(el.id_number)) = lower(trim(_id_number))
    AND lower(trim(el.surname)) = lower(trim(_surname))
  LIMIT 1;
$$;

-- 7) RLS: allow admins and clerks to update enrolled_learners (override toggle)
CREATE POLICY "Admins and clerks can update enrolled_learners"
  ON public.enrolled_learners FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid()) OR public.is_clerk(auth.uid()));

-- 8) RLS: allow admins and clerks to insert/update learner_balances (payment capture)
CREATE POLICY "Admins and clerks can insert learner_balances"
  ON public.learner_balances FOR INSERT TO authenticated
  WITH CHECK (public.is_admin(auth.uid()) OR public.is_clerk(auth.uid()));

CREATE POLICY "Admins and clerks can update learner_balances"
  ON public.learner_balances FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid()) OR public.is_clerk(auth.uid()));
