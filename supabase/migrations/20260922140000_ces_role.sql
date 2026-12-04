-- Add 'ces' role to the app_role enum (kept separate so the ALTER TYPE runs
-- outside any transaction that later uses the value).
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'ces';