-- School fee balances for enrolled learners (Sunnydale 2026/2027)
-- Balances are imported from the school's fee ledger exports (per-grade .xls files)
-- via scripts/import-fee-balances.mjs. Parents see their learner's outstanding
-- balance on the re-application form (read-only, informational).

-- 1) Fee account number on the enrolled learner record (join key for the fee ledger)
ALTER TABLE public.enrolled_learners
  ADD COLUMN IF NOT EXISTS account_no text;

-- 2) Balances table (one row per learner per import, keyed by fee account no)
CREATE TABLE IF NOT EXISTS public.learner_balances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_no text NOT NULL,
  surname text NOT NULL,
  first_name text NOT NULL,
  grade text NOT NULL,
  class_name text,
  id_number text,
  enrolled_learner_id uuid REFERENCES public.enrolled_learners(id) ON DELETE CASCADE,
  total_owing numeric(14,2) NOT NULL DEFAULT 0,
  total_paid numeric(14,2) NOT NULL DEFAULT 0,
  balance numeric(14,2) NOT NULL DEFAULT 0,
  as_of_date date NOT NULL DEFAULT CURRENT_DATE,
  source_file text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_no, as_of_date)
);

CREATE INDEX IF NOT EXISTS idx_learner_balances_id_number ON public.learner_balances(id_number);
CREATE INDEX IF NOT EXISTS idx_learner_balances_grade ON public.learner_balances(grade);

-- 3) RLS — only admins can see/manage the balances table.
ALTER TABLE public.learner_balances ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can read learner_balances"
  ON public.learner_balances FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid()));

CREATE POLICY "Admins can insert learner_balances"
  ON public.learner_balances FOR INSERT TO authenticated
  WITH CHECK (public.is_admin(auth.uid()));

CREATE POLICY "Admins can update learner_balances"
  ON public.learner_balances FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid()));

CREATE POLICY "Admins can delete learner_balances"
  ON public.learner_balances FOR DELETE TO authenticated
  USING (public.is_admin(auth.uid()));

-- Anon/authenticated can only ever see their own learner's balance via
-- verify_enrolled_learner (SECURITY DEFINER), never direct table access.

-- 4) Trigger for updated_at
CREATE TRIGGER update_learner_balances_updated_at
  BEFORE UPDATE ON public.learner_balances
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 5) Extend verify_enrolled_learner to also return the learner's fee balance.
--    SECURITY DEFINER + join on account_no = the parent only sees the exact
--    learner they just verified (id_number + surname).
CREATE OR REPLACE FUNCTION public.verify_enrolled_learner(_id_number text, _surname text)
RETURNS json
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT json_build_object(
    'id_number', el.id_number,
    'account_no', el.account_no,
    'surname', el.surname,
    'first_name', el.first_name,
    'current_grade', el.current_grade,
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
  LIMIT 1
$$;
