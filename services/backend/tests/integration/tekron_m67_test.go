package integration

import (
	"context"
	"errors"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/auth"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
)

func TestTekronM67ConcurrentRefresh(t *testing.T) {
	admin := openTekronFixturePool(t)
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	var name string
	if err := admin.QueryRow(ctx, "SELECT current_database()").Scan(&name); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(name, "tekron_qa_") && name != "nst_events_test" {
		t.Skip("requires disposable Tekron database")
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
	if err := app.RequireClubSessionGuard(ctx); err != nil {
		t.Fatal(err)
	}
	jwt, err := auth.NewJWTService("synthetic-m67-test-secret-32-characters")
	if err != nil {
		t.Fatal(err)
	}
	service := auth.NewService(config.Config{NodeEnv: "test"}, app, jwt, nil, nil, nil)
	for _, order := range []string{"membership-first", "rotation-first", "two-rotations"} {
		t.Run(order, func(t *testing.T) {
			actor, member, club, mid := uuid.New(), uuid.New(), uuid.New(), uuid.New()
			raw, err := auth.GenerateOpaqueToken()
			if err != nil {
				t.Fatal(err)
			}
			defer func() {
				clean, stop := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
				defer stop()
				for _, q := range []string{
					"DELETE FROM notification_jobs WHERE payload->>'user_id'=$1::uuid::text",
					"DELETE FROM notifications WHERE user_id=$1",
					"DELETE FROM refresh_tokens WHERE user_id=$1",
					"DELETE FROM club_memberships WHERE user_id=$1",
				} {
					if _, err := admin.Exec(clean, q, member); err != nil {
						t.Error(err)
					}
				}
				if _, err := admin.Exec(clean, "DELETE FROM clubs WHERE id=$1", club); err != nil {
					t.Error(err)
				}
				if _, err := admin.Exec(clean, "DELETE FROM audit_logs WHERE entity_id=$1 OR actor_id=$2", mid, actor); err != nil {
					t.Error(err)
				}
				if _, err := admin.Exec(clean, "DELETE FROM users WHERE id IN ($1,$2)", actor, member); err != nil {
					t.Error(err)
				}
			}()
			exec := func(query string, args ...any) {
				t.Helper()
				if _, err := admin.Exec(ctx, query, args...); err != nil {
					t.Fatal(err)
				}
			}
			exec(`INSERT INTO users(id,google_sub,email,full_name,global_role) VALUES
				($1,$2,$3,'Manager','PLATFORM_ADMIN'), ($4,$5,$6,'Member','STUDENT')`,
				actor, actor.String(), actor.String()+"@example.invalid", member, member.String(), member.String()+"@example.invalid")
			exec("INSERT INTO clubs(id,name) VALUES($1,$2)", club, "M67-"+club.String())
			exec("INSERT INTO club_memberships(id,club_id,user_id,role) VALUES($1,$2,$3,'MEMBER')", mid, club, member)
			exec(`INSERT INTO refresh_tokens(id,user_id,token_hash,family_id,expires_at)
				VALUES(gen_random_uuid(),$1,$2,gen_random_uuid(),now()+interval '1 day')`, member, auth.HashToken(raw))
			// Queue two real app transactions behind a fixture lock. Observe the
			// blocker chain before releasing it, without relying on goroutine timing.
			tx, err := admin.Begin(ctx)
			if err != nil {
				t.Fatal(err)
			}
			var wg sync.WaitGroup
			ctx, stopOperations := context.WithCancel(ctx)
			defer wg.Wait()
			defer stopOperations()
			defer func() {
				clean, stop := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
				defer stop()
				if err := tx.Rollback(clean); err != nil && !errors.Is(err, pgx.ErrTxClosed) {
					t.Error(err)
				}
			}()
			var pid int
			if err := tx.QueryRow(ctx, "SELECT pg_backend_pid() FROM users WHERE id=$1 FOR NO KEY UPDATE", member).Scan(&pid); err != nil {
				t.Fatal(err)
			}
			type outcome struct {
				tokens auth.TokenResponse
				err    error
			}
			queue := func(change bool, blocker int) (<-chan outcome, int) {
				t.Helper()
				result := make(chan outcome, 1)
				wg.Go(func() {
					if change {
						result <- outcome{err: database.WithUserContext(ctx, app, actor, func(q *sqlc.Queries) error {
							if err := q.RequireClubSessionGuard(ctx); err != nil {
								return err
							}
							_, err := q.UpdateClubMembershipRole(ctx, sqlc.UpdateClubMembershipRoleParams{
								ID: mid, ClubID: club, UserID: member,
								ExpectedRole: "MEMBER", NewRole: "CORE_MEMBER",
							})
							return err
						})}
					} else {
						tokens, err := service.RefreshTokens(ctx, raw, "", "")
						result <- outcome{tokens, err}
					}
				})
				wait, stop := context.WithTimeout(ctx, 5*time.Second)
				defer stop()
				ticker := time.NewTicker(10 * time.Millisecond)
				defer ticker.Stop()
				for {
					select {
					case early := <-result:
						t.Fatalf("operation finished before lock release: %v", early.err)
					case <-wait.Done():
						t.Fatalf("no waiter for backend %d: %v", blocker, wait.Err())
					case <-ticker.C:
						var waiter int
						err := admin.QueryRow(wait, `SELECT pid FROM pg_stat_activity WHERE datname=current_database()
							AND usename='nst_app' AND $1=ANY(pg_blocking_pids(pid))`, blocker).Scan(&waiter)
						if err == nil {
							return result, waiter
						}
						if !errors.Is(err, pgx.ErrNoRows) {
							t.Fatal(err)
						}
					}
				}
			}
			first, waiting := queue(order == "membership-first", pid)
			second, _ := queue(order == "rotation-first", waiting)
			if err := tx.Commit(ctx); err != nil {
				t.Fatal(err)
			}
			a, b := <-first, <-second
			if a.err != nil {
				t.Fatal(a.err)
			}
			denied := func(err error) {
				t.Helper()
				var e *auth.Error
				if !errors.As(err, &e) || e.Status != 401 {
					t.Fatalf("expected 401, got %v", err)
				}
			}
			if order == "rotation-first" {
				if b.err != nil {
					t.Fatal(b.err)
				}
				_, err := service.Authenticate(ctx, a.tokens.AccessToken)
				denied(err)
				_, err = service.RefreshTokens(ctx, a.tokens.RefreshToken, "", "")
				denied(err)
			} else {
				denied(b.err)
			}
			wantLive, wantVersion, wantTotal := 0, 2, 2
			switch order {
			case "two-rotations":
				wantLive, wantVersion = 1, 1
				if id, err := service.Authenticate(ctx, a.tokens.AccessToken); err != nil || id != member {
					t.Fatalf("winning JWT: %v", err)
				}
			case "membership-first":
				wantTotal = 1
			}
			var live, version, total int
			if err := admin.QueryRow(ctx, `SELECT count(*) FILTER(WHERE revoked_at IS NULL),u.security_version,count(*)
				FROM users u JOIN refresh_tokens r ON u.id=r.user_id WHERE u.id=$1 GROUP BY u.security_version`, member).Scan(&live, &version, &total); err != nil {
				t.Fatal(err)
			}
			if live != wantLive || version != wantVersion || total != wantTotal {
				t.Fatalf("live/version/total = %d/%d/%d, want %d/%d/%d", live, version, total, wantLive, wantVersion, wantTotal)
			}
		})
	}
}
