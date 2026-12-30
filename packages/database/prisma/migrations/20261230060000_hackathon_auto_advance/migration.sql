-- Add zero-touch schedule automation toggle on hackathon editions.
ALTER TABLE public.hackathon_editions
  ADD COLUMN IF NOT EXISTS auto_advance boolean NOT NULL DEFAULT true;

