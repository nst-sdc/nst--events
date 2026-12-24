//go:build tekronqa

package integration

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/auth"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/certificate"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/checkin"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/fest"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/mailer"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/payment"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/profile"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/tekronreg"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/tekronresults"
	"github.com/nst-sdc/nst--events/services/backend/internal/worker"
)

// Only compiled into the opt-in integration test binary. No login endpoint,
// fixture accounts or simulated provider callbacks exist in the API binary.
func TestInteractiveTekron(t *testing.T) {
	dir := os.Getenv("TEKRON_QA_DIR")
	if dir == "" {
		t.Skip("use scripts/tekron-qa.sh --isolated --interactive")
	}
	info, err := os.Stat(dir)
	if err != nil || !info.IsDir() || info.Mode().Perm()&0077 != 0 {
		t.Fatal("launcher requires private directory")
	}
	pageBytes, err := os.ReadFile("testdata/tekron-qa.html")
	if err != nil {
		t.Fatal(err)
	}
	rehearsalPage := string(pageBytes)
	var local string
	for key, role := range map[string]string{"DATABASE_URL": "nst_app", "DIRECT_DATABASE_URL": "postgres", "WORKER_DATABASE_URL": "nst_worker"} {
		u, err := url.Parse(os.Getenv(key))
		if err != nil || u.Hostname() != "127.0.0.1" || u.User.Username() != role || !regexp.MustCompile(`^/tekron_qa_[a-f0-9]{16}$`).MatchString(u.Path) || u.RawQuery != "sslmode=disable" {
			t.Fatal("disposable local QA database required")
		}
		if local != "" && local != u.Host+u.Path {
			t.Fatal("QA database mismatch")
		}
		local = u.Host + u.Path
	}
	ctx, stop := context.WithTimeout(t.Context(), 30*time.Minute)
	defer stop()
	admin := openPoolForEnv(t, "DIRECT_DATABASE_URL", pgx.QueryExecModeExec)
	wr := openPoolForEnv(t, "WORKER_DATABASE_URL", pgx.QueryExecModeExec)
	pool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatal("QA pool initialization failed")
	}
	defer pool.Close()
	actors := map[string]uuid.UUID{"A": uuid.New(), "B": uuid.New(), "staff": uuid.New()}
	fid, dept := uuid.New(), uuid.New()
	run := func(stmt string, args ...any) {
		t.Helper()
		if _, err := admin.Exec(ctx, stmt, args...); err != nil {
			t.Fatalf("QA seed failed at fixture line: %T", err)
		}
	}
	for label, id := range actors {
		run("INSERT INTO users(id,google_sub,email,full_name,global_role) VALUES($1,$2,$3,$4,'PARTICIPANT')", id, id.String(), label+"@example.invalid", "Rehearsal "+label)
	}
	run("INSERT INTO fests(id,slug,name,starts_at,ends_at,venue,status) VALUES($1,'tekron','Tekron rehearsal',now(),now()+interval '2 days','Sandbox','PUBLISHED')", fid)
	run("INSERT INTO departments(id,fest_id,slug,name) VALUES($1,$2,'ops','Operations')", dept, fid)
	run("INSERT INTO fest_members(fest_id,email,user_id,fest_role,active) VALUES($1,'staff@example.invalid',$2,'SRC_2YR',true)", fid, actors["staff"])
	for i, slug := range []string{"solo", "team", "paid"} {
		kind := "INDIVIDUAL"
		cap := 1
		fee := 0
		if slug == "team" {
			kind = "TEAM"
			cap = 4
		}
		if slug == "paid" {
			fee = 25000
		}
		run(`INSERT INTO events(id,fest_id,department_id,slug,title,start_time,end_time,state,visibility,fest_visibility,event_type,registration_type,registration_state,created_by,max_capacity,max_participants,waitlist_enabled,is_paid,price_paise,team_min,team_max)
    VALUES($1,$2,$3,$4,$5,now()+make_interval(mins=>$6),now()+make_interval(mins=>$6+12),'PUBLISHED','PUBLIC','PUBLISHED','WORKSHOP',$7,'OPEN',$8,$9,$9,true,$10,$11,1,$9)`, uuid.New(), fid, dept, slug, "QA "+slug, 10+i*16, kind, actors["staff"], cap, fee > 0, fee)
	}
	admin.Close()
	ln, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	host := ln.Addr().String()
	origin := "http://" + host
	random := func() string {
		v, err := auth.GenerateRandomHex(32)
		if err != nil {
			t.Fatal(err)
		}
		return v
	}
	launch, session := random(), random()
	jwt, err := auth.NewJWTService(random())
	if err != nil {
		t.Fatal(err)
	}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	cfg := config.Config{PaymentsMode: "test", WebAppURL: origin}
	svc := auth.NewService(cfg, pool, jwt, nil, nil, logger)
	required := middleware.Authenticate(svc, logger)
	gateway := payment.FakeGateway{WebhookSecret: random()}
	w := worker.New(config.WorkerConfig{WorkerMaxRetries: 4, PaymentsMode: "test", WebAppURL: origin}, wr, logger)
	api := chi.NewRouter()
	api.Route("/v1", func(v chi.Router) {
		fest.NewHandler(pool, cfg).MountPublicRoutes(v, middleware.OptionalAuthenticate(svc, logger))
		profile.NewHandler(pool).MountRoutes(v, required)
		tekronreg.NewHandler(pool, cfg).MountRoutes(v, required, middleware.OptionalAuthenticate(svc, logger))
		checkin.NewHandler(pool).MountRoutes(v, required)
		tekronresults.NewHandler(pool).MountRoutes(v, required)
		certificate.NewHandler(pool).MountRoutes(v, required)
		payment.NewHandler(pool, cfg, gateway).MountRoutes(v, required)
	})
	var used, running atomic.Bool
	handler := http.HandlerFunc(func(out http.ResponseWriter, r *http.Request) {
		out.Header().Set("Cache-Control", "no-store")
		out.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
		out.Header().Set("Referrer-Policy", "no-referrer")
		deny := func() { http.Error(out, "Private rehearsal", http.StatusForbidden) }
		if r.Host != host {
			deny()
			return
		}
		r.Body = http.MaxBytesReader(out, r.Body, 8192)
		if r.URL.Path == "/enter" && r.Method == http.MethodPost {
			if r.Header.Get("Origin") != "null" || subtle.ConstantTimeCompare([]byte(r.PostFormValue("key")), []byte(launch)) != 1 || !used.CompareAndSwap(false, true) {
				deny()
				return
			}
			http.SetCookie(out, &http.Cookie{Name: "rehearsal", Value: session, HttpOnly: true, SameSite: http.SameSiteStrictMode, Path: "/", MaxAge: 1800})
			out.Header().Set("Content-Type", "text/html; charset=utf-8")
			fmt.Fprint(out, `<script>location.replace("/")</script>`)
			return
		}
		c, err := r.Cookie("rehearsal")
		if err != nil || subtle.ConstantTimeCompare([]byte(c.Value), []byte(session)) != 1 {
			deny()
			return
		}
		if r.Method == http.MethodGet && r.URL.Path == "/" {
			out.Header().Set("Content-Type", "text/html; charset=utf-8")
			fmt.Fprint(out, rehearsalPage)
			return
		}
		if r.Header.Get("X-Rehearsal") != "1" || (r.Method != "GET" && r.Header.Get("Origin") != origin) {
			deny()
			return
		}
		actor := r.Header.Get("X-Fixture")
		id, ok := actors[actor]
		if !ok {
			deny()
			return
		}
		fmt.Printf("QA action actor=%s method=%s time=%s\n", actor, r.Method, time.Now().UTC().Format(time.RFC3339))
		out.Header().Set("Content-Type", "application/json")
		if r.Method == "POST" && r.URL.Path == "/finish" {
			fmt.Fprint(out, "{}")
			stop()
			return
		}
		if r.Method == "POST" && r.URL.Path == "/process" {
			if !running.CompareAndSwap(false, true) {
				http.Error(out, "busy", 409)
				return
			}
			defer running.Store(false)
			if err := w.QueueClockNotices(r.Context()); err != nil {
				http.Error(out, "scheduling failed", http.StatusInternalServerError)
				return
			}
			sink := &mailer.FakeMailer{}
			for range 3 {
				w.ProcessTekronJobsWithDeps(r.Context(), gateway, sink)
			}
			categories := make([]string, 0, len(sink.Sent))
			for _, msg := range sink.Sent {
				categories = append(categories, msg.Category)
			}
			if err := json.NewEncoder(out).Encode(categories); err != nil {
				return
			}
			return
		}
		bearer, err := jwt.Sign(id, 1)
		if err != nil {
			deny()
			return
		}
		r.Header.Set("Authorization", "Bearer "+bearer)
		if r.Method == "POST" && r.URL.Path == "/capture" {
			var body struct{ ID uuid.UUID }
			if json.NewDecoder(r.Body).Decode(&body) != nil {
				deny()
				return
			}
			var order string
			if err := database.WithUserContextReadOnlyTx(r.Context(), pool, id, func(tx pgx.Tx, _ *sqlc.Queries) error {
				return tx.QueryRow(r.Context(), `SELECT p.gateway_order_id FROM payments p JOIN event_registrations r ON r.id=p.registration_id WHERE p.id=$1 AND p.gateway='fake' AND p.is_test AND r.user_id=$2`, body.ID, id).Scan(&order)
			}); err != nil {
				deny()
				return
			}
			payID := "fake_pay_" + body.ID.String()
			b, err := json.Marshal(struct {
				Payment   string `json:"gatewayPaymentId"`
				Signature string `json:"signature"`
			}{payID, signFake(gateway.WebhookSecret, order+"|"+payID)})
			if err != nil {
				deny()
				return
			}
			r.URL.Path = "/v1/payments/" + body.ID.String() + "/confirm"
			r.Body = io.NopCloser(strings.NewReader(string(b)))
			r.ContentLength = int64(len(b))
		}
		if !strings.HasPrefix(r.URL.Path, "/v1/") || strings.HasSuffix(r.URL.Path, "/secret") && r.URL.Query().Get("format") != "qr" {
			deny()
			return
		}
		api.ServeHTTP(out, r)
	})
	server := http.Server{Handler: handler, ReadHeaderTimeout: 4 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 20 * time.Second, IdleTimeout: 30 * time.Second}
	done := make(chan error, 1)
	go func() { done <- server.Serve(ln) }()
	defer func() {
		if err := server.Close(); err != nil {
			t.Error(err)
		}
	}()
	page := fmt.Sprintf(`<!doctype html><meta name="referrer" content="no-referrer"><form method="post" action="%s/enter"><input type="hidden" name="key" value="%s"></form><script>document.forms[0].submit()</script>`, origin, launch)
	temp := filepath.Join(dir, "pending.html")
	if err := os.WriteFile(temp, []byte(page), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(temp, filepath.Join(dir, "open.html")); err != nil {
		t.Fatal(err)
	}
	fmt.Println("QA ready on loopback for 30 minutes")
	select {
	case err := <-done:
		if !errors.Is(err, http.ErrServerClosed) {
			t.Error(err)
		}
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := server.Shutdown(shutdown); err != nil {
			t.Error(err)
		}
	}
	fmt.Println("QA closed")
}
