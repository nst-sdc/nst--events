package fest

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
)

func TestGetEventLiveTeamAndParticipantCapacity(t *testing.T) {
	directURL := strings.TrimSpace(os.Getenv("DIRECT_DATABASE_URL"))
	appURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if directURL == "" || appURL == "" {
		t.Skip("DIRECT_DATABASE_URL or DATABASE_URL not set; skipping live capacity test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	adminPool, err := pgxpool.New(ctx, database.SanitizeDatabaseURL(directURL))
	if err != nil {
		t.Fatalf("connect admin db: %v", err)
	}
	defer adminPool.Close()
	if err := adminPool.Ping(ctx); err != nil {
		t.Skipf("postgres unreachable (%v); skipping live capacity test", err)
	}

	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(appURL, ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	h := NewHandler(appPool, config.Config{PaymentsMode: "test"})
	r := chi.NewRouter()
	h.MountPublicRoutes(r, func(next http.Handler) http.Handler { return next })

	festID := uuid.New()
	u1, u2, u3 := uuid.New(), uuid.New(), uuid.New()
	evTeam := uuid.New()
	evSolo := uuid.New()
	teamID := uuid.New()

	t.Cleanup(func() {
		cCtx, cCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cCancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_registrations WHERE event_id IN ($1, $2)`, evTeam, evSolo)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM teams WHERE id = $1`, teamID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id IN ($1, $2)`, evTeam, evSolo)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id IN ($1, $2, $3)`, u1, u2, u3)
	})

	mustExec := func(q string, args ...any) {
		t.Helper()
		if _, err := adminPool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("exec failed: %v\nquery: %s", err, q)
		}
	}

	mustExec(`INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1, $2, 'Live Fest', NOW(), NOW()+INTERVAL '3 days', 'Campus', 'PUBLISHED')`, festID, "livefest-"+uuid.NewString()[:8])
	for _, uid := range []uuid.UUID{u1, u2, u3} {
		mustExec(`INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1, $2, $3, 'Live User', 'PARTICIPANT')`,
			uid, "sub-"+uid.String()[:8], "lv-"+uid.String()[:8]+"@example.com")
	}
	mustExec(`INSERT INTO events (id, fest_id, slug, title, start_time, end_time, state, visibility, event_type, fest_visibility, max_capacity, max_participants, registration_state, registration_type, team_min, team_max, created_by) VALUES
		($1, $3, $4, 'Live Team', NOW()+INTERVAL '2 days', NOW()+INTERVAL '3 days', 'PUBLISHED', 'PUBLIC', 'HACKATHON', 'PUBLISHED', 10, 30, 'OPEN', 'TEAM', 2, 4, $6),
		($2, $3, $5, 'Live Solo', NOW()+INTERVAL '2 days', NOW()+INTERVAL '3 days', 'PUBLISHED', 'PUBLIC', 'COMPETITION', 'PUBLISHED', 20, NULL, 'OPEN', 'INDIVIDUAL', NULL, NULL, $6)`,
		evTeam, evSolo, festID, "lt-"+uuid.NewString()[:8], "ls-"+uuid.NewString()[:8], u1)
	mustExec(`INSERT INTO teams (id, event_id, name, normalized_name, leader_id, join_code, status) VALUES ($1, $2, 'LiveTeam', 'liveteam', $3, $4, 'REGISTERED')`,
		teamID, evTeam, u1, "LV"+strings.ToUpper(uuid.NewString()[:4]))
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, team_id, registration_status, participation_role, ticket_code) VALUES
		(gen_random_uuid(), $1, $2, $4, 'REGISTERED', 'ATTENDEE', $5),
		(gen_random_uuid(), $1, $3, $4, 'REGISTERED', 'ATTENDEE', $6)`,
		evTeam, u1, u2, teamID, "L1"+strings.ToUpper(uuid.NewString()[:6]), "L2"+strings.ToUpper(uuid.NewString()[:6]))
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, ticket_code) VALUES
		(gen_random_uuid(), $1, $2, 'REGISTERED', 'ATTENDEE', $3)`,
		evSolo, u3, "L3"+strings.ToUpper(uuid.NewString()[:6]))

	// 1. TEAM event: 1 active team (out of 10) => teamsLeft=9, seatsLeft=9; 2 active participants (out of 30) => participantsLeft=28.
	teamRec := httptest.NewRecorder()
	r.ServeHTTP(teamRec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/tekron/events/"+evTeam.String()+"/live", nil))
	if teamRec.Code != http.StatusOK {
		t.Fatalf("TEAM live = %d: %s", teamRec.Code, teamRec.Body.String())
	}
	var teamBody struct {
		RegistrationType   string `json:"registrationType"`
		ActiveTeams        int    `json:"activeTeams"`
		ActiveParticipants int    `json:"activeParticipants"`
		SeatsLeft          *int   `json:"seatsLeft"`
		TeamsLeft          *int   `json:"teamsLeft"`
		ParticipantsLeft   *int   `json:"participantsLeft"`
	}
	if err := json.Unmarshal(teamRec.Body.Bytes(), &teamBody); err != nil {
		t.Fatalf("decode TEAM live: %v", err)
	}
	if teamBody.RegistrationType != "TEAM" || teamBody.ActiveTeams != 1 || teamBody.ActiveParticipants != 2 {
		t.Fatalf("unexpected TEAM counts: %+v", teamBody)
	}
	if teamBody.SeatsLeft == nil || *teamBody.SeatsLeft != 9 || teamBody.TeamsLeft == nil || *teamBody.TeamsLeft != 9 {
		t.Fatalf("expected seatsLeft/teamsLeft=9, got %+v", teamBody)
	}
	if teamBody.ParticipantsLeft == nil || *teamBody.ParticipantsLeft != 28 {
		t.Fatalf("expected participantsLeft=28, got %+v", teamBody)
	}

	// 2. INDIVIDUAL event: 1 active participant (out of 20) => seatsLeft=19, participantsLeft=nil.
	soloRec := httptest.NewRecorder()
	r.ServeHTTP(soloRec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/tekron/events/"+evSolo.String()+"/live", nil))
	if soloRec.Code != http.StatusOK {
		t.Fatalf("INDIVIDUAL live = %d: %s", soloRec.Code, soloRec.Body.String())
	}
	var soloBody struct {
		SeatsLeft        *int `json:"seatsLeft"`
		ParticipantsLeft *int `json:"participantsLeft"`
	}
	if err := json.Unmarshal(soloRec.Body.Bytes(), &soloBody); err != nil {
		t.Fatalf("decode INDIVIDUAL live: %v", err)
	}
	if soloBody.SeatsLeft == nil || *soloBody.SeatsLeft != 19 || soloBody.ParticipantsLeft != nil {
		t.Fatalf("expected seatsLeft=19 participantsLeft=nil, got %+v", soloBody)
	}
}
