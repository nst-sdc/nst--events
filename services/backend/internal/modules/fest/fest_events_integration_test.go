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
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
)

func TestEventManagementAndCMSIntegration(t *testing.T) {
	// Fixture setup uses the direct pool. Requests always use the runtime role.
	dbURL := strings.TrimSpace(os.Getenv("DIRECT_DATABASE_URL"))
	if dbURL == "" || os.Getenv("DATABASE_URL") == "" {
		t.Skip("DIRECT_DATABASE_URL or DATABASE_URL not set; skipping DB-backed event management integration test")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	rawPool, err := pgxpool.New(ctx, database.SanitizeDatabaseURL(dbURL))
	if err != nil {
		t.Fatalf("connect db: %v", err)
	}
	defer rawPool.Close()
	if err := rawPool.Ping(ctx); err != nil {
		t.Skipf("postgres unreachable (%v); skipping integration test", err)
	}

	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatalf("new app pool: %v", err)
	}
	defer appPool.Close()

	h := NewHandler(appPool, config.Config{PaymentsMode: "test"})
	r := chi.NewRouter()
	h.MountPublicRoutes(r, func(next http.Handler) http.Handler { return next })
	h.MountStaffRoutes(r, func(next http.Handler) http.Handler { return next })

	suffix := uuid.NewString()[:8]
	festSlug := "tekron-m3-" + suffix
	festID := uuid.New()
	deptA := uuid.New()
	deptB := uuid.New()

	srcID := uuid.New()
	headAID := uuid.New()
	subheadAID := uuid.New()
	volID := uuid.New()
	participantID := uuid.New()

	defer func() {
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM audit_logs WHERE actor_id = ANY($1)`, []uuid.UUID{srcID, headAID, subheadAID})
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM event_registrations WHERE user_id = $1`, participantID)
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM events WHERE fest_id = $1`, festID)
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM sponsors WHERE fest_id = $1`, festID)
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM schedule_items WHERE fest_id = $1`, festID)
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM faq_items WHERE fest_id = $1`, festID)
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM fest_members WHERE fest_id = $1`, festID)
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM departments WHERE fest_id = $1`, festID)
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM users WHERE id = ANY($1)`, []uuid.UUID{srcID, headAID, subheadAID, volID, participantID})
	}()

	for _, u := range []struct {
		id   uuid.UUID
		role string
	}{
		{srcID, "STUDENT"}, {headAID, "STUDENT"}, {subheadAID, "STUDENT"}, {volID, "STUDENT"}, {participantID, "PARTICIPANT"},
	} {
		if _, err := rawPool.Exec(ctx, `
			INSERT INTO users (id, google_sub, email, full_name, global_role)
			VALUES ($1, $2, $3, 'M3 User', $4::"GlobalRole")
		`, u.id, "sub-"+u.id.String(), u.id.String()+"@m3.local", u.role); err != nil {
			t.Fatalf("seed user: %v", err)
		}
	}

	if _, err := rawPool.Exec(ctx, `
		INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status)
		VALUES ($1, $2, 'Tekron M3', NOW(), NOW() + INTERVAL '2 days', 'Campus', 'PUBLISHED')
	`, festID, festSlug); err != nil {
		t.Fatalf("seed fest: %v", err)
	}
	if _, err := rawPool.Exec(ctx, `
		INSERT INTO departments (id, fest_id, name, slug) VALUES ($1, $3, 'Dept A', 'dept-a'), ($2, $3, 'Dept B', 'dept-b')
	`, deptA, deptB, festID); err != nil {
		t.Fatalf("seed depts: %v", err)
	}
	if _, err := rawPool.Exec(ctx, `
		INSERT INTO fest_members (id, fest_id, email, user_id, fest_role, department_id, active) VALUES
		(gen_random_uuid(), $1, $2, $3, 'SRC', NULL, true),
		(gen_random_uuid(), $1, $4, $5, 'HEAD', $6, true),
		(gen_random_uuid(), $1, $7, $8, 'SUBHEAD', $6, true),
		(gen_random_uuid(), $1, $9, $10, 'VOLUNTEER', $6, true)
	`, festID,
		srcID.String()+"@m3.local", srcID,
		headAID.String()+"@m3.local", headAID, deptA,
		subheadAID.String()+"@m3.local", subheadAID,
		volID.String()+"@m3.local", volID,
	); err != nil {
		t.Fatalf("seed fest_members: %v", err)
	}

	doReq := func(actor uuid.UUID, method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(ctx, method, path, strings.NewReader(body))
		if actor != uuid.Nil {
			req = req.WithContext(middleware.WithAuthenticatedUserID(ctx, actor))
		}
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	startISO := time.Now().UTC().Add(24 * time.Hour).Format(time.RFC3339)
	endISO := time.Now().UTC().Add(27 * time.Hour).Format(time.RFC3339)

	// Organisers can change times but event definitions are managed externally.
	ev := uuid.New()
	if _, err := rawPool.Exec(ctx, `INSERT INTO events(id,title,slug,start_time,end_time,event_type,state,visibility,fest_visibility,created_by,fest_id,department_id,updated_at)
    VALUES($1,'Hackathon Alpha',$2,now()+interval '1 day',now()+interval '2 days','WORKSHOP','PUBLISHED','PUBLIC','PUBLISHED',$3,$4,$5,now())`, ev, "alpha-"+suffix, srcID, festID, deptA); err != nil {
		t.Fatal(err)
	}
	path := "/staff/events/" + ev.String()
	for _, actor := range []uuid.UUID{srcID, headAID, volID, participantID} {
		for _, route := range []string{"/staff/events", path + "/publish", path + "/unpublish", path + "/cancel", path + "/end"} {
			if got := doReq(actor, "POST", route, "{}").Code; got != 403 {
				t.Fatalf("%s content mutation returned %d", route, got)
			}
		}
		if got := doReq(actor, "PATCH", path, `{"title":"Changed"}`).Code; got != 403 {
			t.Fatalf("edit returned %d", got)
		}
	}
	body := `{"startTime":"` + startISO + `","endTime":"` + endISO + `","registrationStartTime":"` + time.Now().UTC().Format(time.RFC3339) + `","registrationEndTime":"` + startISO + `","reason":"Venue availability"}`
	if got := doReq(volID, "PATCH", path+"/timings", body).Code; got != 403 {
		t.Fatalf("volunteer timing edit %d", got)
	}
	if got := doReq(headAID, "PATCH", path+"/timings", body); got.Code != 200 {
		t.Fatalf("head timing edit %d %s", got.Code, got.Body.String())
	}
	var audited bool
	if err := rawPool.QueryRow(ctx, "SELECT EXISTS(SELECT FROM audit_logs WHERE entity_id=$1 AND action='EVENT_TIMINGS_CHANGED')", ev).Scan(&audited); err != nil || !audited {
		t.Fatalf("timing audit %v: %v", audited, err)
	}

	// 8. Fest CMS (Sponsors, Schedule, FAQs) create, edit, cache invalidation & delete
	spRec := doReq(srcID, http.MethodPost, "/staff/fests/"+festSlug+"/sponsors", `{"name":"Acme Corp","logoUrl":"https://example.com/logo.png","tier":"Gold","sortOrder":2,"visible":true}`)
	if spRec.Code != http.StatusCreated {
		t.Fatalf("SRC create sponsor = %d: %s", spRec.Code, spRec.Body.String())
	}
	var spCreated struct {
		ID string `json:"id"`
	}
	_ = json.Unmarshal(spRec.Body.Bytes(), &spCreated)
	if headSp := doReq(volID, http.MethodPost, "/staff/fests/"+festSlug+"/sponsors", `{"name":"X","logoUrl":"https://example.com/x.png"}`); headSp.Code != http.StatusForbidden {
		t.Fatalf("VOLUNTEER create sponsor = %d, want 403", headSp.Code)
	}
	// Populate festCache via public GET
	pubFest1 := doReq(uuid.Nil, http.MethodGet, "/fests/"+festSlug, "")
	if pubFest1.Code != http.StatusOK || !strings.Contains(pubFest1.Body.String(), "Acme Corp") {
		t.Fatalf("expected Acme Corp in public fest GET, got %d: %s", pubFest1.Code, pubFest1.Body.String())
	}
	// Edit sponsor to hidden=false -> cache must invalidate immediately
	if spPatch := doReq(srcID, http.MethodPatch, "/staff/sponsors/"+spCreated.ID, `{"name":"Acme Hidden","logoUrl":"https://example.com/logo.png","tier":"Platinum","sortOrder":1,"visible":false}`); spPatch.Code != http.StatusOK {
		t.Fatalf("PATCH sponsor = %d: %s", spPatch.Code, spPatch.Body.String())
	}
	pubFest2 := doReq(uuid.Nil, http.MethodGet, "/fests/"+festSlug, "")
	if strings.Contains(pubFest2.Body.String(), "Acme Hidden") {
		t.Fatal("expected hidden sponsor to be excluded from public fest response after cache invalidation")
	}
	if spDel := doReq(srcID, http.MethodDelete, "/staff/sponsors/"+spCreated.ID, ""); spDel.Code != http.StatusOK {
		t.Fatalf("DELETE sponsor = %d", spDel.Code)
	}

	scRec := doReq(srcID, http.MethodPost, "/staff/fests/"+festSlug+"/schedule", `{"title":"Opening Keynote","startsAt":"`+startISO+`","endsAt":"`+endISO+`","venue":"Main Audi","sortOrder":1,"visible":true}`)
	if scRec.Code != http.StatusCreated {
		t.Fatalf("SRC create schedule = %d: %s", scRec.Code, scRec.Body.String())
	}
	var scCreated struct {
		ID string `json:"id"`
	}
	_ = json.Unmarshal(scRec.Body.Bytes(), &scCreated)
	if scPatch := doReq(srcID, http.MethodPatch, "/staff/schedule/"+scCreated.ID, `{"title":"Keynote v2","startsAt":"`+startISO+`","endsAt":"`+endISO+`","venue":"Audi 2","sortOrder":0,"visible":true}`); scPatch.Code != http.StatusOK {
		t.Fatalf("PATCH schedule = %d: %s", scPatch.Code, scPatch.Body.String())
	}
	if scDel := doReq(srcID, http.MethodDelete, "/staff/schedule/"+scCreated.ID, ""); scDel.Code != http.StatusOK {
		t.Fatalf("DELETE schedule = %d", scDel.Code)
	}

	fqRec := doReq(srcID, http.MethodPost, "/staff/fests/"+festSlug+"/faqs", `{"question":"Who can join?","answer":"Anyone with a Google account.","sortOrder":1,"visible":true}`)
	if fqRec.Code != http.StatusCreated {
		t.Fatalf("SRC create FAQ = %d: %s", fqRec.Code, fqRec.Body.String())
	}
	var fqCreated struct {
		ID string `json:"id"`
	}
	_ = json.Unmarshal(fqRec.Body.Bytes(), &fqCreated)
	if fqPatch := doReq(srcID, http.MethodPatch, "/staff/faqs/"+fqCreated.ID, `{"question":"Who can join v2?","answer":"Open to all!","sortOrder":0,"visible":true}`); fqPatch.Code != http.StatusOK {
		t.Fatalf("PATCH FAQ = %d: %s", fqPatch.Code, fqPatch.Body.String())
	}
	if fqDel := doReq(srcID, http.MethodDelete, "/staff/faqs/"+fqCreated.ID, ""); fqDel.Code != http.StatusOK {
		t.Fatalf("DELETE FAQ = %d", fqDel.Code)
	}
}
