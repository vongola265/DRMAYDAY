-- Preserve test rows for isolated QA while excluding them from the workspace.
ALTER TABLE public.hosobenhan ADD COLUMN IF NOT EXISTS du_lieu_kiem_thu BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.benhnhan ADD COLUMN IF NOT EXISTS du_lieu_kiem_thu BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.drmayday_templates ADD COLUMN IF NOT EXISTS du_lieu_kiem_thu BOOLEAN NOT NULL DEFAULT FALSE;
