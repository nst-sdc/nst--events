-- Phase E Slice 2: Clubs & Memberships

-- name: CreateClub :one
INSERT INTO clubs (id, name, description, banner_url, status, updated_at)
VALUES (gen_random_uuid(), $1, $2, $3, 'ACTIVE', now())
RETURNING id, name, status::text AS status;

-- The AFTER trigger invalidates the affected member's sessions before the
-- membership statement completes. Any trigger error aborts the mutation.
-- name: AddClubMembership :one
INSERT INTO club_memberships (id, club_id, user_id, role)
VALUES (gen_random_uuid(), $1, $2, $3::"ClubRole")
RETURNING id, user_id, role::text AS role;

-- name: IncrementUserSecurityVersion :exec
SELECT increment_user_security_version($1::uuid);

-- name: GetClubByID :one
SELECT id, name, description, banner_url, status::text AS status, created_at, deleted_at
FROM clubs
WHERE id = $1
LIMIT 1;

-- name: UpdateClubDetails :one
UPDATE clubs
SET name = COALESCE($2, name),
    description = CASE WHEN $3::boolean THEN $4 ELSE description END,
    banner_url = CASE WHEN $5::boolean THEN $6 ELSE banner_url END,
    updated_at = now()
WHERE id = $1
RETURNING id, name, description, banner_url, status::text AS status;

-- name: UpdateClubStatus :one
UPDATE clubs
SET status = $2::"ClubStatus",
    updated_at = now()
WHERE id = $1
RETURNING id, name, status::text AS status;

-- name: ListClubMembersWithProfile :many
SELECT
  cm.user_id,
  cm.role::text AS role,
  COALESCE(pp.full_name, 'Unknown') AS full_name,
  pp.avatar_url
FROM club_memberships cm
LEFT JOIN public_profiles pp ON pp.id = cm.user_id
WHERE cm.club_id = $1
  AND cm.deleted_at IS NULL;

-- name: CountClubEvents :one
SELECT COUNT(*)::bigint AS total
FROM event_clubs
WHERE club_id = $1;

-- name: GetActiveClubMembership :one
SELECT id, user_id, role::text AS role
FROM club_memberships
WHERE club_id = $1
  AND user_id = $2
  AND deleted_at IS NULL
LIMIT 1;

-- Check that the membership still matches the row authorized by the handler.
-- name: UpdateClubMembershipRole :one
UPDATE club_memberships
SET role = sqlc.arg(new_role)::"ClubRole"
WHERE id = sqlc.arg(id) AND role = sqlc.arg(expected_role)::"ClubRole"
  AND club_id = sqlc.arg(club_id) AND user_id = sqlc.arg(user_id) AND deleted_at IS NULL
RETURNING id, user_id, role::text AS role;

-- name: SoftDeleteClubMembership :execrows
UPDATE club_memberships
SET deleted_at = now()
WHERE id = sqlc.arg(id) AND role = sqlc.arg(expected_role)::"ClubRole"
  AND club_id = sqlc.arg(club_id) AND user_id = sqlc.arg(user_id) AND deleted_at IS NULL;

-- name: GetClubAnalyticsCounts :one
SELECT
  (SELECT COUNT(*)::bigint FROM event_clubs ec JOIN events e ON e.id = ec.event_id WHERE ec.club_id = $1 AND e.deleted_at IS NULL) AS total_events,
  (SELECT COUNT(*)::bigint FROM club_memberships cm WHERE cm.club_id = $1 AND cm.deleted_at IS NULL) AS member_count,
  (SELECT COUNT(*)::bigint FROM event_registrations er JOIN event_clubs ec ON ec.event_id = er.event_id WHERE ec.club_id = $1 AND er.deleted_at IS NULL AND er.registration_status = 'REGISTERED') AS total_registrations;

-- name: ListClubRecentEvents :many
SELECT e.id, e.title, e.state::text AS state, e.created_at
FROM event_clubs ec
JOIN events e ON e.id = ec.event_id
WHERE ec.club_id = $1
  AND e.deleted_at IS NULL
ORDER BY e.created_at DESC
LIMIT 10;

-- name: RequireClubSessionGuard :exec
SELECT public.require_club_session_guard();
