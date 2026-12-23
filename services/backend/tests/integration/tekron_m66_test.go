package integration

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/nst-sdc/nst--events/services/backend/internal/auth"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/clubs"
)

func TestTekronM66ClubRevocation(t *testing.T) {
	admin := openTekronFixturePool(t)
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	var dbName string
	if err := admin.QueryRow(ctx, "SELECT current_database()").Scan(&dbName); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(dbName, "tekron_qa_") && dbName != "nst_events_test" {
		t.Skip("fault injection requires a disposable Tekron test database")
	}
	cfg := database.DefaultConfig(os.Getenv("DATABASE_URL"), "")
	mode, err := database.ParseQueryExecMode(os.Getenv("DB_QUERY_EXEC_MODE"))
	if err != nil {
		t.Fatal(err)
	}
	cfg.QueryExecMode = mode
	app, err := database.NewAppPool(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer app.Close()
	jwt, err := auth.NewJWTService("synthetic-m66-test-secret-32-characters")
	if err != nil {
		t.Fatal(err)
	}
	service := auth.NewService(config.Config{NodeEnv: "test"}, app, jwt, nil, nil, nil)
	handler := clubs.NewHandler(app).Routes(middleware.Authenticate(service, nil), middleware.NewAuthorizer(app, nil))

	actor, initial, member, outsider := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	name := "M66-" + actor.String()
	ids := []uuid.UUID{actor, initial, member, outsider}
	// Only synthetic target rows can hit this fault. No persistent failpoint
	// or runtime switch is added to the application or migration.
	fault := "m66_" + strings.ReplaceAll(actor.String(), "-", "")
	defer func() {
		clean, stop := context.WithTimeout(context.Background(), 10*time.Second)
		defer stop()
		for _, stmt := range []string{
			"DROP TRIGGER IF EXISTS " + fault + " ON public.refresh_tokens",
			"DROP FUNCTION IF EXISTS public." + fault + "()",
		} {
			if _, err := admin.Exec(clean, stmt); err != nil {
				t.Error(err)
			}
		}
		for _, stmt := range []string{
			"DELETE FROM notification_jobs WHERE (payload->>'user_id') IN (SELECT id::text FROM users WHERE id=ANY($1::uuid[]))",
			"DELETE FROM notifications WHERE user_id=ANY($1::uuid[])",
			"DELETE FROM refresh_tokens WHERE user_id=ANY($1::uuid[])",
			"DELETE FROM club_memberships WHERE user_id=ANY($1::uuid[])",
			"DELETE FROM audit_logs WHERE actor_id=ANY($1::uuid[])",
		} {
			if _, err := admin.Exec(clean, stmt, pgx.QueryExecModeDescribeExec, ids); err != nil {
				t.Error(err)
			}
		}
		if _, err := admin.Exec(clean, "DELETE FROM clubs WHERE name=$1", name); err != nil {
			t.Error(err)
		}
		if _, err := admin.Exec(clean, "DELETE FROM users WHERE id=ANY($1::uuid[])", pgx.QueryExecModeDescribeExec, ids); err != nil {
			t.Error(err)
		}
	}()
	for _, id := range ids {
		role := "STUDENT"
		if id == actor {
			role = "PLATFORM_ADMIN"
		}
		if _, err := admin.Exec(ctx, `INSERT INTO users(id,google_sub,email,full_name,global_role)
			VALUES ($1,$2,$3,'M66 Fixture',$4::"GlobalRole")`, id, id.String(), id.String()+"@example.invalid", role); err != nil {
			t.Fatal(err)
		}
	}
	// A fault must be observable at HTTP level. On retry also check the
	// version and actor as seen by the token update itself.
	ddl := fmt.Sprintf(`CREATE FUNCTION public.%[1]s() RETURNS trigger LANGUAGE plpgsql AS $$
	BEGIN
	  IF public.current_user_id() IS DISTINCT FROM '%[2]s'::uuid
	     OR (SELECT security_version FROM public.users WHERE id=OLD.user_id) IS DISTINCT FROM OLD.user_agent::integer
	  THEN RAISE EXCEPTION 'incorrect actor or version'; END IF;
	  IF OLD.ip_address='fail' THEN RAISE EXCEPTION 'synthetic revocation failure' USING ERRCODE='XX000'; END IF;
	  RETURN NEW;
	END $$;
	CREATE TRIGGER %[1]s BEFORE UPDATE OF revoked_at ON public.refresh_tokens
	FOR EACH ROW WHEN (OLD.user_id IN ('%[3]s'::uuid,'%[4]s'::uuid) AND OLD.ip_address IN ('fail','retry'))
	EXECUTE FUNCTION public.%[1]s()`, fault, actor, initial, member)
	if _, err := admin.Exec(ctx, ddl); err != nil {
		t.Fatal(err)
	}

	sign := func(id uuid.UUID, version int32) string {
		t.Helper()
		token, err := jwt.Sign(id, version)
		if err != nil {
			t.Fatal(err)
		}
		return token
	}
	issue := func(id uuid.UUID, version int32, marker string) string {
		t.Helper()
		raw, err := auth.GenerateOpaqueToken()
		if err != nil {
			t.Fatal(err)
		}
		if _, err := admin.Exec(ctx, `INSERT INTO refresh_tokens(id,user_id,token_hash,family_id,expires_at,user_agent,ip_address)
			VALUES(gen_random_uuid(),$1,$2,gen_random_uuid(),now()+interval '1 hour',$3,$4)`, id, auth.HashToken(raw), fmt.Sprint(version+1), marker); err != nil {
			t.Fatal(err)
		}
		return raw
	}
	actorJWT, deniedJWT := sign(actor, 1), sign(outsider, 1)
	otherSession := issue(outsider, 1, "control")
	var clubID uuid.UUID
	for _, step := range []struct {
		label, method string
		target        uuid.UUID
		before, after string
		version       int32
		status        int
	}{
		{"create", http.MethodPost, initial, "", "CLUB_ADMIN", 1, 201},
		{"add", http.MethodPost, member, "", "MEMBER", 1, 201},
		{"change", http.MethodPatch, member, "MEMBER", "CORE_MEMBER", 2, 200},
		{"remove", http.MethodDelete, member, "CORE_MEMBER", "", 3, 204},
	} {
		if !t.Run(step.label, func(t *testing.T) {
			path := "/" + clubID.String() + "/members"
			body := ""
			switch step.label {
			case "create":
				path = "/"
				body = fmt.Sprintf(`{"name":"%s","initial_admin_id":"%s"}`, name, step.target)
			case "add":
				body = fmt.Sprintf(`{"user_id":"%s","role":"MEMBER"}`, step.target)
			case "change":
				path += "/" + member.String()
				body = `{"role":"CORE_MEMBER"}`
			case "remove":
				path += "/" + member.String()
			}
			request := func(token string, want int) {
				t.Helper()
				r := httptest.NewRequestWithContext(ctx, step.method, path, strings.NewReader(body))
				r.Header.Set("Authorization", "Bearer "+token)
				r.Header.Set("Content-Type", "application/json")
				rec := httptest.NewRecorder()
				handler.ServeHTTP(rec, r)
				if rec.Code != want || strings.Contains(rec.Body.String(), "synthetic revocation failure") {
					t.Fatalf("want %d, got %d: %s", want, rec.Code, rec.Body.String())
				}
			}
			verify := func(version int32, role string, active int) {
				t.Helper()
				var gotVersion int32
				var gotRole string
				var count int
				err := admin.QueryRow(ctx, `SELECT security_version,
					coalesce((SELECT role::text FROM club_memberships WHERE user_id=u.id AND deleted_at IS NULL),''),
					(SELECT count(*) FROM refresh_tokens WHERE user_id=u.id AND revoked_at IS NULL)
					FROM users u WHERE u.id=$1`, step.target).Scan(&gotVersion, &gotRole, &count)
				if err != nil || gotVersion != version || gotRole != role || count != active {
					t.Fatalf("version=%d role=%q active=%d: %v", gotVersion, gotRole, count, err)
				}
			}
			old := sign(step.target, step.version)
			raw := issue(step.target, step.version, "fail")
			second := issue(step.target, step.version, "retry")
			request(deniedJWT, http.StatusForbidden)
			verify(step.version, step.before, 2)
			request(actorJWT, http.StatusInternalServerError)
			verify(step.version, step.before, 2)
			if step.label == "create" {
				var exists bool
				if err := admin.QueryRow(ctx, "SELECT EXISTS(SELECT FROM clubs WHERE name=$1)", name).Scan(&exists); err != nil || exists {
					t.Fatalf("orphan club after rollback: %v", err)
				}
			}
			if id, err := service.Authenticate(ctx, old); err != nil || id != step.target {
				t.Fatalf("rollback changed caller access: %v", err)
			}
			tag, err := admin.Exec(ctx, "UPDATE refresh_tokens SET ip_address='retry' WHERE token_hash=$1", auth.HashToken(raw))
			if err != nil || tag.RowsAffected() != 1 {
				t.Fatalf("clear fault: %v", err)
			}
			request(actorJWT, step.status)
			verify(step.version+1, step.after, 0)
			if step.label == "create" {
				if err := admin.QueryRow(ctx, "SELECT id FROM clubs WHERE name=$1", name).Scan(&clubID); err != nil {
					t.Fatal(err)
				}
			}
			var denied *auth.Error
			if _, err := service.Authenticate(ctx, old); !errors.As(err, &denied) || denied.Status != 401 {
				t.Fatalf("old JWT: %v", err)
			}
			for _, token := range []string{raw, second} {
				if _, err := service.RefreshTokens(ctx, token, "", ""); !errors.As(err, &denied) || denied.Status != 401 {
					t.Fatalf("old refresh: %v", err)
				}
			}
			if id, err := service.Authenticate(ctx, sign(step.target, step.version+1)); err != nil || id != step.target {
				t.Fatalf("fresh session: %v", err)
			}
		}) {
			return
		}
	}

	var notices, pushes, changes int
	if err := admin.QueryRow(ctx, `SELECT
	 (SELECT count(*) FROM notifications WHERE user_id=$1 AND type='ROLE_CHANGED'),
	 (SELECT count(*) FROM notification_jobs WHERE payload->>'user_id'=$1::uuid::text),
	 (SELECT count(*) FROM audit_logs WHERE actor_id=$2 AND entity_type='club_membership')`, member, actor).Scan(&notices, &pushes, &changes); err != nil || notices != 1 || pushes != 1 || changes != 4 {
		t.Fatalf("notices=%d pushes=%d audit=%d: %v", notices, pushes, changes, err)
	}

	// The refresh path must lock the user before rotating the token. NOWAIT
	// proves the other connection cannot update that user until commit.
	err = database.WithSystemTx(ctx, app, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var id uuid.UUID
		if err := tx.QueryRow(ctx, "SELECT user_id FROM public.lookup_refresh_token($1)", auth.HashToken(otherSession)).Scan(&id); err != nil {
			return err
		}
		if id != outsider {
			return errors.New("wrong refresh owner")
		}
		var lockErr *pgconn.PgError
		_, err := admin.Exec(ctx, "SELECT id FROM users WHERE id=$1 FOR NO KEY UPDATE NOWAIT", id)
		if !errors.As(err, &lockErr) || lockErr.Code != "55P03" {
			return fmt.Errorf("expected user lock, got %w", err)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	rotated, err := service.RefreshTokens(ctx, otherSession, "", "")
	if err != nil || rotated.RefreshToken == "" {
		t.Fatalf("unrelated refresh failed: %v", err)
	}
	if id, err := service.Authenticate(ctx, rotated.AccessToken); err != nil || id != outsider {
		t.Fatalf("unrelated authentication: %v", err)
	}
}

// BenchmarkClubSessionLookup measures the serialized lookup against one
// synthetic token. The fixture and the role change live only in this transaction.
func BenchmarkClubSessionLookup(b *testing.B) {
	url := os.Getenv("ADMIN_DATABASE_URL")
	if url == "" {
		b.Skip("requires a disposable fixture database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	conn, err := pgx.Connect(ctx, database.SanitizeDatabaseURL(url))
	if err != nil {
		b.Fatal(err)
	}
	defer func() {
		if err := conn.Close(ctx); err != nil {
			b.Error(err)
		}
	}()
	var name string
	if err := conn.QueryRow(ctx, "SELECT current_database()").Scan(&name); err != nil {
		b.Fatal(err)
	}
	if !strings.HasPrefix(name, "tekron_qa_") && name != "nst_events_test" {
		b.Skip("requires disposable database")
	}
	tx, err := conn.Begin(ctx)
	if err != nil {
		b.Fatal(err)
	}
	defer func() {
		if err := tx.Rollback(ctx); err != nil {
			b.Error(err)
		}
	}()
	id := uuid.New()
	if _, err := tx.Exec(ctx, `INSERT INTO users(id,google_sub,email,full_name) VALUES ($1,$2,$3,'Benchmark')`, id, id.String(), id.String()+"@example.invalid"); err != nil {
		b.Fatal(err)
	}
	hash := auth.HashToken(uuid.NewString())
	if _, err := tx.Exec(ctx, `INSERT INTO refresh_tokens(id,user_id,token_hash,family_id,expires_at)
 VALUES(gen_random_uuid(),$1,$2,gen_random_uuid(),now()+interval '1 hour')`, id, hash); err != nil {
		b.Fatal(err)
	}
	if _, err := tx.Exec(ctx, "SET LOCAL ROLE nst_app"); err != nil {
		b.Fatal(err)
	}
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		var got uuid.UUID
		if err := tx.QueryRow(ctx, "SELECT user_id FROM public.lookup_refresh_token($1)", pgx.QueryExecModeExec, hash).Scan(&got); err != nil || got != id {
			b.Fatalf("lookup failed: %v", err)
		}
	}
	b.StopTimer()
}
