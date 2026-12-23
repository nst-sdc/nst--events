package database

import (
	"context"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestValidateLeastPrivilegeRole(t *testing.T) {
	tests := []struct {
		name    string
		priv    RolePrivileges
		wantErr bool
	}{
		{
			name:    "nst_app accepted",
			priv:    RolePrivileges{CurrentUser: "nst_app", SessionUser: "nst_app", IsSuperuser: false, BypassRLS: false},
			wantErr: false,
		},
		{
			name:    "nst_worker accepted",
			priv:    RolePrivileges{CurrentUser: "nst_worker", SessionUser: "nst_worker", IsSuperuser: false, BypassRLS: false},
			wantErr: false,
		},
		{
			name:    "superuser rejected",
			priv:    RolePrivileges{CurrentUser: "postgres", SessionUser: "postgres", IsSuperuser: true, BypassRLS: false},
			wantErr: true,
		},
		{
			name:    "bypassrls rejected",
			priv:    RolePrivileges{CurrentUser: "admin_role", SessionUser: "admin_role", IsSuperuser: false, BypassRLS: true},
			wantErr: true,
		},
		{
			name:    "superuser and bypassrls rejected",
			priv:    RolePrivileges{CurrentUser: "postgres", SessionUser: "postgres", IsSuperuser: true, BypassRLS: true},
			wantErr: true,
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := ValidateLeastPrivilegeRole(tc.priv, "api")
			if tc.wantErr && err == nil {
				t.Fatalf("expected error for %+v, got nil", tc.priv)
			}
			if !tc.wantErr && err != nil {
				t.Fatalf("expected nil error for %+v, got %v", tc.priv, err)
			}
		})
	}
}

func TestAssertLeastPrivilegeRoleLive(t *testing.T) {
	check := func(t *testing.T, envKey, component string, wantErr bool) {
		t.Helper()
		raw := strings.TrimSpace(os.Getenv(envKey))
		if raw == "" {
			t.Skipf("%s not set; skipping live role check", envKey)
		}
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		pool, err := pgxpool.New(ctx, SanitizeDatabaseURL(raw))
		if err != nil {
			t.Fatalf("connect %s: %v", envKey, err)
		}
		defer pool.Close()
		if err := pool.Ping(ctx); err != nil {
			t.Skipf("%s unreachable: %v", envKey, err)
		}
		priv, err := AssertLeastPrivilegeRole(ctx, pool, component)
		if wantErr && err == nil {
			t.Fatalf("%s (%s) unexpectedly passed least-privilege check: %+v", envKey, priv.CurrentUser, priv)
		}
		if !wantErr && err != nil {
			t.Fatalf("%s (%s) unexpectedly failed least-privilege check: %v", envKey, priv.CurrentUser, err)
		}
		t.Logf("%s: current_user=%s session_user=%s rolsuper=%v rolbypassrls=%v err=%v",
			envKey, priv.CurrentUser, priv.SessionUser, priv.IsSuperuser, priv.BypassRLS, err)
	}

	t.Run("DATABASE_URL_nst_app", func(t *testing.T) { check(t, "DATABASE_URL", "api", false) })
	t.Run("WORKER_DATABASE_URL_nst_worker", func(t *testing.T) { check(t, "WORKER_DATABASE_URL", "worker", false) })
	t.Run("DIRECT_DATABASE_URL_postgres_rejected", func(t *testing.T) { check(t, "DIRECT_DATABASE_URL", "api", true) })
}
