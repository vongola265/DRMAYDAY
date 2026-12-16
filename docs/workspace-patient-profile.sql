-- Add a separate contact address while preserving existing combined name/address values.
ALTER TABLE public.benhnhan ADD COLUMN IF NOT EXISTS nguoi_nha_dia_chi VARCHAR(255);
