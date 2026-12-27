-- Add optional free-form branch and lead title metadata to club memberships.
-- Permissions continue to be governed solely by ClubRole; updating only title
-- or branch does not fire the club_membership_sessions trigger.
ALTER TABLE public.club_memberships
  ADD COLUMN IF NOT EXISTS title text,
  ADD COLUMN IF NOT EXISTS branch text;
