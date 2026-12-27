package support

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
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
)

func TestSupportTicketConversationAuthOrderingAndAudit(t *testing.T) {
	directURL := strings.TrimSpace(os.Getenv("DIRECT_DATABASE_URL"))
	appURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if directURL == "" || appURL == "" {
		t.Skip("DIRECT_DATABASE_URL or DATABASE_URL not set; skipping support conversation test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	adminPool, err := pgxpool.New(ctx, database.SanitizeDatabaseURL(directURL))
	if err != nil {
		t.Fatalf("connect admin db: %v", err)
	}
	defer adminPool.Close()
	if err := adminPool.Ping(ctx); err != nil {
		t.Skipf("postgres unreachable (%v); skipping support conversation test", err)
	}

	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(appURL, ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	h := NewHandler(appPool)
	r := chi.NewRouter()
	authn := func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			if raw := req.Header.Get("X-Test-User"); raw != "" {
				req = req.WithContext(middleware.WithAuthenticatedUserID(req.Context(), uuid.MustParse(raw)))
			}
			next.ServeHTTP(w, req)
		})
	}
	h.MountRoutes(r, authn, authn)

	festA := uuid.New()
	festB := uuid.New()
	slugA := "supa-" + uuid.NewString()[:8]
	slugB := "supb-" + uuid.NewString()[:8]
	staffA := uuid.New()
	staffB := uuid.New()
	outsider := uuid.New()
	var ticketID uuid.UUID

	t.Cleanup(func() {
		cCtx, cCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cCancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM audit_logs WHERE entity_type = 'SUPPORT_TICKET' AND entity_id = $1`, ticketID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM support_ticket_messages WHERE ticket_id = $1`, ticketID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM support_tickets WHERE id = $1`, ticketID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fest_members WHERE fest_id IN ($1, $2)`, festA, festB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id IN ($1, $2)`, festA, festB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id IN ($1, $2, $3)`, staffA, staffB, outsider)
	})

	mustExec := func(q string, args ...any) {
		t.Helper()
		if _, err := adminPool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("exec failed: %v\nquery: %s", err, q)
		}
	}

	mustExec(`INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1, $3, 'Sup A', NOW(), NOW()+INTERVAL '3 days', 'A', 'PUBLISHED'), ($2, $4, 'Sup B', NOW(), NOW()+INTERVAL '3 days', 'B', 'PUBLISHED')`, festA, festB, slugA, slugB)
	for _, u := range []struct {
		id   uuid.UUID
		name string
	}{
		{staffA, "Alice Staff"},
		{staffB, "Bob OtherFest"},
		{outsider, "Eve Outsider"},
	} {
		mustExec(`INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1, $2, $3, $4, 'PARTICIPANT')`,
			u.id, "sub-"+u.id.String()[:8], "sup-"+u.id.String()[:8]+"@example.com", u.name)
	}
	mustExec(`INSERT INTO fest_members (id, fest_id, email, user_id, fest_role, active) VALUES (gen_random_uuid(), $1, $2, $3, 'SRC', true), (gen_random_uuid(), $4, $5, $6, 'SRC', true)`,
		festA, "sup-"+staffA.String()[:8]+"@example.com", staffA,
		festB, "sup-"+staffB.String()[:8]+"@example.com", staffB)

	doReq := func(actor *uuid.UUID, method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(ctx, method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if actor != nil {
			req.Header.Set("X-Test-User", actor.String())
		}
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	// 1. Participant creates a ticket anonymously.
	createRec := doReq(nil, http.MethodPost, "/support/tickets", `{"festSlug":"`+slugA+`","email":"part@example.com","category":"TEAMS","subject":"Help","body":"Initial issue"}`)
	if createRec.Code != http.StatusCreated {
		t.Fatalf("create ticket = %d: %s", createRec.Code, createRec.Body.String())
	}
	var created struct {
		ID          uuid.UUID `json:"id"`
		AccessToken string    `json:"access_token"`
	}
	if err := json.Unmarshal(createRec.Body.Bytes(), &created); err != nil {
		t.Fatalf("decode create ticket: %v", err)
	}
	ticketID = created.ID

	inbox := doReq(&staffA, http.MethodGet, "/staff/support/tickets?festId="+festA.String(), "")
	if inbox.Code != http.StatusOK || !strings.Contains(inbox.Body.String(), `"body":"Initial issue"`) {
		t.Fatalf("missing original message in staff inbox: %d %s", inbox.Code, inbox.Body.String())
	}

	// 2. Empty & oversized replies are rejected with 400.
	if rec := doReq(nil, http.MethodPost, "/support/tickets/"+created.AccessToken+"/messages", `{"body":"   "}`); rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for empty participant reply, got %d", rec.Code)
	}
	if rec := doReq(&staffA, http.MethodPost, "/staff/support/tickets/"+ticketID.String()+"/messages", `{"body":"`+strings.Repeat("x", 2001)+`"}`); rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for oversized staff reply, got %d", rec.Code)
	}

	// 3. Wrong token cannot read or reply (404).
	if rec := doReq(nil, http.MethodGet, "/support/tickets/wrongtoken000000", ""); rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for wrong token read, got %d", rec.Code)
	}
	if rec := doReq(nil, http.MethodPost, "/support/tickets/wrongtoken000000/messages", `{"body":"hi"}`); rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for wrong token reply, got %d", rec.Code)
	}

	// 4. Non-staff & cross-fest staff cannot read or reply (RLS hides ticket -> 404, or authz -> 403).
	for _, tc := range []struct {
		label string
		actor uuid.UUID
	}{
		{"outsider", outsider},
		{"cross_fest_staff", staffB},
	} {
		if rec := doReq(&tc.actor, http.MethodGet, "/staff/support/tickets/"+ticketID.String()+"/messages", ""); rec.Code != http.StatusForbidden && rec.Code != http.StatusNotFound {
			t.Fatalf("expected 403 or 404 for %s read, got %d: %s", tc.label, rec.Code, rec.Body.String())
		}
		if rec := doReq(&tc.actor, http.MethodPost, "/staff/support/tickets/"+ticketID.String()+"/messages", `{"body":"sneaky"}`); rec.Code != http.StatusForbidden && rec.Code != http.StatusNotFound {
			t.Fatalf("expected 403 or 404 for %s reply, got %d: %s", tc.label, rec.Code, rec.Body.String())
		}
	}

	// 5. Participant reply followed by authorized staff reply preserves chronological order & writes audit log.
	if rec := doReq(nil, http.MethodPost, "/support/tickets/"+created.AccessToken+"/messages", `{"body":"First follow-up"}`); rec.Code != http.StatusCreated {
		t.Fatalf("participant reply = %d: %s", rec.Code, rec.Body.String())
	}
	if rec := doReq(&staffA, http.MethodPost, "/staff/support/tickets/"+ticketID.String()+"/messages", `{"body":"We are checking this"}`); rec.Code != http.StatusCreated {
		t.Fatalf("staff reply = %d: %s", rec.Code, rec.Body.String())
	}

	readRec := doReq(nil, http.MethodGet, "/support/tickets/"+created.AccessToken, "")
	if readRec.Code != http.StatusOK {
		t.Fatalf("read ticket by token = %d: %s", readRec.Code, readRec.Body.String())
	}
	var ticketResp struct {
		Status   string             `json:"status"`
		Messages []ticketMessageDTO `json:"messages"`
	}
	if err := json.Unmarshal(readRec.Body.Bytes(), &ticketResp); err != nil {
		t.Fatalf("decode ticket resp: %v", err)
	}
	if len(ticketResp.Messages) != 2 {
		t.Fatalf("expected 2 messages, got %d", len(ticketResp.Messages))
	}
	if ticketResp.Messages[0].SenderType != "PARTICIPANT" || ticketResp.Messages[0].Body != "First follow-up" {
		t.Fatalf("unexpected first message: %+v", ticketResp.Messages[0])
	}
	if ticketResp.Messages[1].SenderType != "STAFF" || ticketResp.Messages[1].SenderLabel != "Alice Staff" || ticketResp.Messages[1].Body != "We are checking this" {
		t.Fatalf("unexpected second message: %+v", ticketResp.Messages[1])
	}
	if ticketResp.Status != "OPEN" {
		t.Fatalf("expected status preserved as OPEN, got %q", ticketResp.Status)
	}

	var auditCount int
	if err := adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM audit_logs WHERE entity_type = 'SUPPORT_TICKET' AND entity_id = $1 AND action = 'SUPPORT_TICKET_REPLY' AND actor_id = $2`, ticketID, staffA).Scan(&auditCount); err != nil {
		t.Fatalf("count audit: %v", err)
	}
	if auditCount != 1 {
		t.Fatalf("expected 1 SUPPORT_TICKET_REPLY audit log, got %d", auditCount)
	}
}
