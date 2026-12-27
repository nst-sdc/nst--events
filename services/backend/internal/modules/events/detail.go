package events

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
)

// Keep the original summary keys for older clients of GET /events/{id}.
type legacySummary struct {
	Start        time.Time `json:"start_time"`
	End          time.Time `json:"end_time"`
	Location     *string   `json:"location_name"`
	Type         string    `json:"event_type"`
	Registration string    `json:"registration_type"`
	Capacity     *int      `json:"max_capacity"`
	Count        int       `json:"registration_count"`
}

type eventCard struct {
	legacySummary
	ID                    uuid.UUID       `json:"id"`
	Title                 string          `json:"title"`
	Slug                  *string         `json:"slug"`
	Description           *string         `json:"description"`
	State                 string          `json:"state"`
	StartTime             time.Time       `json:"startTime"`
	EndTime               time.Time       `json:"endTime"`
	LocationName          *string         `json:"locationName"`
	EventType             string          `json:"eventType"`
	RegistrationType      string          `json:"registrationType"`
	RegistrationMode      string          `json:"registrationMode"`
	RegistrationStartTime *time.Time      `json:"registrationStartTime"`
	RegistrationEndTime   *time.Time      `json:"registrationEndTime"`
	RegistrationStatus    string          `json:"registrationStatus"`
	MaxCapacity           *int            `json:"maxCapacity"`
	RegistrationCount     int             `json:"registrationCount"`
	IsLocked              bool            `json:"isLocked"`
	LockState             string          `json:"lock_state"`
	LockDeadline          time.Time       `json:"lock_deadline"`
	Metadata              json.RawMessage `json:"metadata"`
	EventClubs            json.RawMessage `json:"eventClubs"`
}

type eventDetail struct {
	eventCard
	MaxParticipants    *int            `json:"maxParticipants"`
	ParticipantCount   int             `json:"participantCount"`
	Visibility         *string         `json:"visibility"`
	Audience           string          `json:"audience"`
	AudienceBatchIDs   []uuid.UUID     `json:"audienceBatchIds"`
	AttendanceType     string          `json:"attendanceType"`
	AttendanceSessions json.RawMessage `json:"attendanceSessions"`
}

func (e *eventCard) applySchedule(now time.Time) {
	e.StartTime, e.EndTime = e.StartTime.UTC(), e.EndTime.UTC()
	e.legacySummary = legacySummary{e.StartTime, e.EndTime, e.LocationName, e.EventType, e.RegistrationType, e.MaxCapacity, e.RegistrationCount}
	e.LockDeadline = e.EndTime.Add(24 * time.Hour)
	switch {
	case !now.Before(e.LockDeadline):
		e.LockState = "PERMANENTLY_LOCKED"
	case e.IsLocked:
		e.LockState = "MANUALLY_LOCKED"
	default:
		e.LockState = "UNLOCKED"
	}
	switch {
	case e.State != "PUBLISHED" || e.LockState != "UNLOCKED" || e.RegistrationMode != "REQUIRED" ||
		e.RegistrationStartTime == nil || e.RegistrationEndTime == nil || !now.Before(*e.RegistrationEndTime) || !now.Before(e.EndTime):
		e.RegistrationStatus = "CLOSED"
	case now.Before(*e.RegistrationStartTime):
		e.RegistrationStatus = "UPCOMING"
	default:
		e.RegistrationStatus = "OPEN"
	}
}

// Project only student-facing session fields. Never serialize entire attendance rows.
func loadEventDetail(ctx context.Context, tx pgx.Tx, id uuid.UUID, e *eventDetail) error {
	var now time.Time
	err := tx.QueryRow(ctx, `
        SELECT e.id, e.title, e.slug, e.description, e.state::text, e.start_time, e.end_time,
               e.location_name, e.event_type::text, e.registration_type::text, e.registration_mode::text,
               e.registration_start_time, e.registration_end_time, e.max_capacity, e.registration_count,
               e.max_participants, public.get_event_participant_count(e.id), e.is_locked,
               e.visibility::text, e.audience::text,
               ARRAY(SELECT batch_id FROM event_audience_batches WHERE event_id = e.id ORDER BY batch_id),
               e.metadata,
               COALESCE((SELECT jsonb_agg(jsonb_build_object(
                   'clubId', c.id, 'isPrimary', ec.is_primary,
                   'club', jsonb_build_object('id',c.id,'name',c.name,'bannerUrl',c.banner_url)
               ) ORDER BY ec.is_primary DESC, c.id)
               FROM event_clubs ec JOIN clubs c ON c.id = ec.club_id
               WHERE ec.event_id = e.id AND c.deleted_at IS NULL), '[]'::jsonb),
               e.attendance_type::text,
               COALESCE((SELECT jsonb_agg(jsonb_build_object(
                   'id',s.id,'eventId',s.event_id,'title',s.title,'startTime',s.start_time,
                   'endTime',s.end_time,'openAt',s.open_at,'closeAt',s.close_at,'geofenceRadius',s.geofence_radius
               ) ORDER BY s.start_time,s.id)
               FROM attendance_sessions s WHERE s.event_id = e.id AND s.deleted_at IS NULL), '[]'::jsonb),
               now()
        FROM events e WHERE e.id = $1 AND e.deleted_at IS NULL
    `, id).Scan(&e.ID, &e.Title, &e.Slug, &e.Description, &e.State, &e.StartTime, &e.EndTime,
		&e.LocationName, &e.EventType, &e.RegistrationType, &e.RegistrationMode,
		&e.RegistrationStartTime, &e.RegistrationEndTime, &e.MaxCapacity, &e.RegistrationCount,
		&e.MaxParticipants, &e.ParticipantCount, &e.IsLocked, &e.Visibility, &e.Audience,
		&e.AudienceBatchIDs, &e.Metadata, &e.EventClubs, &e.AttendanceType, &e.AttendanceSessions, &now)
	if errors.Is(err, pgx.ErrNoRows) {
		return httputil.NotFound("Event not found")
	}
	if err != nil {
		return fmt.Errorf("load event detail: %w", err)
	}
	e.applySchedule(now)
	return nil
}
