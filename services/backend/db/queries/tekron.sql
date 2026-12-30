-- Tekron 3.0 sqlc queries

-- name: GetAppConfigByKey :one
SELECT key, value, updated_at FROM app_configs WHERE key = $1 LIMIT 1;

-- name: UpsertAppConfig :one
INSERT INTO app_configs (key, value, updated_at)
VALUES ($1, $2, NOW())
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
RETURNING key, value, updated_at;

-- name: GetFestBySlug :one
SELECT id, slug, name, starts_at, ends_at, venue, status, theme, about, contact_email, contact_phone, created_at, updated_at
FROM fests WHERE slug = $1 LIMIT 1;

-- name: ListFestDepartments :many
SELECT id, fest_id, name, slug, archived, created_at, updated_at
FROM departments WHERE fest_id = $1 AND archived = false ORDER BY name ASC;

-- name: CreateFestDepartment :one
INSERT INTO departments (fest_id, name, slug)
VALUES ($1, $2, $3)
RETURNING id, fest_id, name, slug, archived, created_at, updated_at;

-- name: ListFestSponsors :many
SELECT id, fest_id, name, logo_url, link, tier, sort_order, visible, created_at, updated_at
FROM sponsors WHERE fest_id = $1 AND visible = true ORDER BY sort_order ASC, name ASC;

-- name: ListFestSchedule :many
SELECT id, fest_id, event_id, title, starts_at, ends_at, venue, sort_order, visible, created_at, updated_at
FROM schedule_items WHERE fest_id = $1 AND visible = true ORDER BY starts_at ASC, sort_order ASC;

-- name: ListFestFAQs :many
SELECT id, fest_id, question, answer, sort_order, visible, created_at, updated_at
FROM faq_items WHERE fest_id = $1 AND visible = true ORDER BY sort_order ASC;

-- name: ListFestEvents :many
SELECT id, title, description, start_time, end_time, location_name, slug, fest_id, department_id,
       fest_visibility, is_paid, price_paise, currency, refund_cutoff_at, max_capacity, max_participants,
       registration_count, waitlist_enabled, public.tekron_effective_state(registration_state,fest_visibility,registration_start_time,registration_end_time,end_time)::"TekronRegState" AS registration_state, registration_start_time, registration_end_time,
       registration_type, team_min, team_max, has_results, cert_enabled, points_config,
       award_participation_points, content, version
FROM events
WHERE fest_id = $1 AND deleted_at IS NULL
ORDER BY start_time ASC, title ASC;

-- name: GetFestEventBySlug :one
SELECT id, title, description, start_time, end_time, location_name, slug, fest_id, department_id,
       fest_visibility, is_paid, price_paise, currency, refund_cutoff_at, max_capacity, max_participants,
       registration_count, waitlist_enabled, public.tekron_effective_state(registration_state,fest_visibility,registration_start_time,registration_end_time,end_time)::"TekronRegState" AS registration_state, registration_start_time, registration_end_time,
       registration_type, team_min, team_max, has_results, cert_enabled, points_config,
       award_participation_points, content, version
FROM events
WHERE fest_id = $1 AND slug = $2 AND deleted_at IS NULL
LIMIT 1;

-- name: GetEventLiveStatus :one
SELECT id, fest_visibility, public.tekron_effective_state(registration_state,fest_visibility,registration_start_time,registration_end_time,end_time)::"TekronRegState" AS registration_state, max_capacity, max_participants, registration_count, is_paid, price_paise
FROM events WHERE id = $1 AND deleted_at IS NULL LIMIT 1;

-- name: LinkFestMembersByEmail :exec
UPDATE fest_members
SET user_id = $1, updated_at = NOW()
WHERE LOWER(email) = LOWER($2) AND user_id IS NULL AND active = true;

-- name: ListUserFestRoles :many
SELECT fm.id, fm.fest_id, fm.fest_role, fm.department_id, fm.active
FROM fest_members fm
WHERE fm.user_id = $1 AND fm.active = true;

-- name: ListFestRoster :many
SELECT fm.id, fm.fest_id, fm.email, fm.user_id, fm.fest_role, fm.department_id, fm.phone_visible, fm.active,
       u.full_name, d.name AS department_name
FROM fest_members fm
LEFT JOIN users u ON u.id = fm.user_id
LEFT JOIN departments d ON d.id = fm.department_id
WHERE fm.fest_id = $1
ORDER BY fm.fest_role ASC, fm.email ASC;

-- name: UpsertFestMember :one
INSERT INTO fest_members (fest_id, email, user_id, fest_role, department_id, phone_visible, active)
VALUES ($1, LOWER($2), NULL, $3, $4, $5, true)
ON CONFLICT (fest_id, email, fest_role, department_id) DO UPDATE SET active = true, updated_at = NOW()
RETURNING id, fest_id, email, user_id, fest_role, department_id, phone_visible, active;

-- name: DeactivateFestMember :exec
UPDATE fest_members SET active = false, updated_at = NOW() WHERE id = $1 AND fest_id = $2;

-- name: SearchOrganisations :many
SELECT id, name, normalized_name, use_count
FROM organisations
WHERE hidden = false AND alias_of_id IS NULL AND normalized_name LIKE '%' || LOWER($1) || '%'
ORDER BY use_count DESC, name ASC
LIMIT 15;

-- name: GetParticipantProfile :one
SELECT pp.id, pp.user_id, pp.organisation_id, pp.organisation_raw, pp.phone, pp.year_or_role,
       pp.terms_version, pp.terms_accepted_at, pp.is_internal, o.name AS organisation_name
FROM participant_profiles pp
LEFT JOIN organisations o ON o.id = pp.organisation_id
WHERE pp.user_id = $1 LIMIT 1;

-- name: UpsertParticipantProfile :one
INSERT INTO participant_profiles (user_id, organisation_id, organisation_raw, phone, year_or_role, terms_version, terms_accepted_at, is_internal)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
ON CONFLICT (user_id) DO UPDATE SET
  organisation_id = EXCLUDED.organisation_id,
  organisation_raw = EXCLUDED.organisation_raw,
  phone = EXCLUDED.phone,
  year_or_role = EXCLUDED.year_or_role,
  terms_version = EXCLUDED.terms_version,
  terms_accepted_at = EXCLUDED.terms_accepted_at,
  updated_at = NOW()
RETURNING id, user_id, organisation_id, organisation_raw, phone, year_or_role, terms_version, terms_accepted_at, is_internal;

-- name: CreatePaymentOrder :one
INSERT INTO payments (registration_id, gateway, gateway_order_id, amount_paise, is_test, status, idempotency_key)
VALUES ($1, $2, $3, $4, $5, 'CREATED', $6)
RETURNING id, registration_id, gateway, gateway_order_id, gateway_payment_id, amount_paise, is_test, status, idempotency_key, created_at;

-- name: GetPaymentByOrderID :one
SELECT id, registration_id, gateway, gateway_order_id, gateway_payment_id, amount_paise, is_test, status, webhook_event_ids, created_at
FROM payments WHERE gateway_order_id = $1 LIMIT 1;

-- name: GetPaymentByID :one
SELECT id, registration_id, gateway, gateway_order_id, gateway_payment_id, amount_paise, is_test, status, webhook_event_ids, created_at
FROM payments WHERE id = $1 LIMIT 1;

-- name: MarkPaymentPaid :one
UPDATE payments
SET status = 'PAID', gateway_payment_id = $2, webhook_event_ids = $3, raw = $4, updated_at = NOW()
WHERE id = $1 AND status IN ('CREATED', 'FAILED')
RETURNING id, registration_id, status;

-- name: CreateCheckIn :one
INSERT INTO check_ins (event_id, user_id, registration_id, method, by_user_id, device_id, client_time, note)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
RETURNING id, event_id, user_id, registration_id, method, by_user_id, server_time;

-- name: GetCheckInStats :one
SELECT
  COUNT(*) FILTER (WHERE registration_status = 'REGISTERED')::bigint AS confirmed_count,
  COUNT(*) FILTER (WHERE registration_status = 'WAITLISTED')::bigint AS waitlisted_count,
  COUNT(*) FILTER (WHERE registration_status = 'PENDING_PAYMENT')::bigint AS pending_payment_count,
  COUNT(*) FILTER (WHERE checked_in_at IS NOT NULL)::bigint AS checked_in_count
FROM event_registrations
WHERE event_id = $1 AND deleted_at IS NULL;

-- name: GetCertificateByID :one
SELECT c.id, c.event_id, c.user_id, c.kind, c.placement_label, c.name_snapshot, c.issued_at, c.revoked_at,
       e.title AS event_title, e.start_time AS event_start_time
FROM certificates c
JOIN events e ON e.id = c.event_id
WHERE c.id = $1 LIMIT 1;

-- name: ListUserCertificates :many
SELECT c.id, c.event_id, c.user_id, c.kind, c.placement_label, c.name_snapshot, c.issued_at, c.revoked_at,
       e.title AS event_title, e.start_time AS event_start_time
FROM certificates c
JOIN events e ON e.id = c.event_id
WHERE c.user_id = $1
ORDER BY c.issued_at DESC;

-- name: CreateSupportTicket :one
INSERT INTO support_tickets (fest_id, user_id, event_id, email, phone, category, subject, body, access_token)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
RETURNING id, fest_id, user_id, event_id, email, category, subject, status, access_token, created_at;

-- name: GetSupportTicketByToken :one
SELECT id, fest_id, user_id, event_id, email, category, subject, body, status, thread, created_at, updated_at
FROM support_tickets WHERE access_token = $1 LIMIT 1;

-- name: ListFestSupportTickets :many
SELECT id, fest_id, user_id, event_id, email, category, subject, body, status, assigned_to, created_at, updated_at
FROM support_tickets WHERE fest_id = sqlc.arg(fest_id)
 AND (sqlc.arg(ticket_id)::text='' OR id::text=sqlc.arg(ticket_id))
 AND (sqlc.arg(status_filter)::text='' OR status::text=sqlc.arg(status_filter))
 AND (sqlc.arg(term)::text='' OR strpos(lower(concat_ws(' ',subject,email,category,body)),lower(sqlc.arg(term)))>0)
ORDER BY updated_at DESC,id LIMIT 200 OFFSET sqlc.arg(page_offset)::integer;

-- name: ListFestLeaderboardPeople :many
SELECT pl.user_id, u.full_name, COALESCE(o.name, pp.organisation_raw, 'Independent') AS organisation_name,
       COALESCE(pp.is_internal, false) AS is_internal,
       SUM(pl.points)::bigint AS total_points,
       COUNT(DISTINCT pl.event_id)::bigint AS events_entered
FROM points_ledger pl
JOIN users u ON u.id = pl.user_id
LEFT JOIN participant_profiles pp ON pp.user_id = u.id
LEFT JOIN organisations o ON o.id = pp.organisation_id
JOIN events e ON e.id = pl.event_id
WHERE e.fest_id = $1 AND u.deleted_at IS NULL
GROUP BY pl.user_id, u.full_name, o.name, pp.organisation_raw, pp.is_internal
ORDER BY total_points DESC, events_entered DESC, u.full_name ASC
LIMIT 100;

-- name: EnqueueJob :exec
INSERT INTO jobs (kind, payload, run_at)
VALUES (sqlc.arg(kind), sqlc.arg(payload)::text::jsonb, sqlc.arg(run_at));
