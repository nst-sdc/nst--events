package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nst-sdc/nst--events/services/backend/internal/auth"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
)

type fakeNonceGoogleClient struct {
	mu     sync.Mutex
	tokens map[string]auth.VerifiedGoogleUser
}

func (f *fakeNonceGoogleClient) AuthCodeURL(state, nonce string) string {
	return "https://accounts.google.com/o/oauth2/v2/auth?state=" + state + "&nonce=" + nonce
}

func (f *fakeNonceGoogleClient) ExchangeCodeForIDToken(_ context.Context, _ string) (string, error) {
	return "", errors.New("not implemented")
}

func (f *fakeNonceGoogleClient) VerifyIDToken(_ context.Context, rawIDToken, expectedNonce string) (auth.VerifiedGoogleUser, error) {
	f.mu.Lock()
	u, ok := f.tokens[rawIDToken]
	f.mu.Unlock()
	if !ok {
		return auth.VerifiedGoogleUser{}, errors.New("invalid Google ID token")
	}
	if expectedNonce != "" && u.Nonce != expectedNonce {
		return auth.VerifiedGoogleUser{}, errors.New("invalid or mismatched OAuth nonce")
	}
	return u, nil
}

func TestMobileNonceEndpointAndSingleUseEnforcement(t *testing.T) {
	directURL := strings.TrimSpace(os.Getenv("DIRECT_DATABASE_URL"))
	appURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if directURL == "" || appURL == "" {
		t.Skip("DIRECT_DATABASE_URL or DATABASE_URL not set; skipping mobile nonce integration test")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	adminPool, err := pgxpool.New(ctx, database.SanitizeDatabaseURL(directURL))
	if err != nil {
		t.Fatalf("connect admin db: %v", err)
	}
	defer adminPool.Close()
	if err := adminPool.Ping(ctx); err != nil {
		t.Skipf("postgres unreachable (%v); skipping mobile nonce integration test", err)
	}

	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(appURL, ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	suffix := uuid.NewString()[:8]
	email := "nonce-test-" + suffix + "@example.com"
	sub := "nonce-sub-" + suffix
	t.Cleanup(func() {
		cCtx, cCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cCancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM refresh_tokens WHERE user_id IN (SELECT id FROM users WHERE email = $1)`, email)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE email = $1`, email)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM mobile_auth_codes WHERE code LIKE 'oidc_nonce:%'`)
	})

	cfg := config.Config{
		CookieSecret:     "12345678901234567890123456789012",
		JWTSecret:        "12345678901234567890123456789012",
		WebAppURL:        "http://localhost:3000",
		OpenGoogleSignIn: true,
	}
	jwtSvc, err := auth.NewJWTService(cfg.JWTSecret)
	if err != nil {
		t.Fatalf("NewJWTService: %v", err)
	}
	fakeGoogle := &fakeNonceGoogleClient{tokens: make(map[string]auth.VerifiedGoogleUser)}
	svc := auth.NewService(cfg, appPool, jwtSvc, fakeGoogle, nil, nil)
	r := NewAuthHandler(svc, cfg, slog.New(slog.NewTextHandler(os.Stderr, nil))).Routes()

	issueNonce := func() string {
		t.Helper()
		req := httptest.NewRequestWithContext(ctx, http.MethodPost, "/mobile/nonce", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("POST /mobile/nonce: got %d want 200: %s", rec.Code, rec.Body.String())
		}
		if got := rec.Header().Get("Cache-Control"); got != "no-store" {
			t.Fatalf("expected Cache-Control: no-store, got %q", got)
		}
		var out struct {
			Nonce     string `json:"nonce"`
			ExpiresIn int    `json:"expires_in"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
			t.Fatalf("decode nonce response: %v", err)
		}
		if len(out.Nonce) != 64 || out.ExpiresIn <= 0 {
			t.Fatalf("unexpected nonce payload: %+v", out)
		}
		return out.Nonce
	}

	postLogin := func(body string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(ctx, http.MethodPost, "/mobile/login-id-token", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	// 1. Stored nonce is SHA-256 hashed, never raw plaintext.
	n1 := issueNonce()
	var rawCount, hashCount int
	if err := adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM mobile_auth_codes WHERE code = $1`, n1).Scan(&rawCount); err != nil {
		t.Fatalf("check raw nonce: %v", err)
	}
	hashedKey := auth.MobileNonceStorageKey(n1)
	if err := adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM mobile_auth_codes WHERE code = $1 AND payload->>'kind' = 'oidc_nonce'`, hashedKey).Scan(&hashCount); err != nil {
		t.Fatalf("check hashed nonce: %v", err)
	}
	if rawCount != 0 || hashCount != 1 {
		t.Fatalf("expected hashed-only storage (raw=0, hash=1), got raw=%d hash=%d", rawCount, hashCount)
	}

	// 2. /mobile/exchange cannot consume a stored nonce key.
	exReq := httptest.NewRequestWithContext(ctx, http.MethodPost, "/mobile/exchange", strings.NewReader(`{"code":"`+hashedKey+`","code_verifier":"`+strings.Repeat("a", 43)+`"}`))
	exReq.Header.Set("Content-Type", "application/json")
	exRec := httptest.NewRecorder()
	r.ServeHTTP(exRec, exReq)
	if exRec.Code != http.StatusUnauthorized {
		t.Fatalf("exchange with nonce key: got %d want 401", exRec.Code)
	}
	if err := adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM mobile_auth_codes WHERE code = $1`, hashedKey).Scan(&hashCount); err != nil || hashCount != 1 {
		t.Fatalf("nonce key should remain intact after /mobile/exchange attempt, got count=%d err=%v", hashCount, err)
	}

	// 3. Invalid Google ID token cannot burn a valid server-issued nonce.
	if rec := postLogin(`{"id_token":"forged-invalid-token","nonce":"` + n1 + `"}`); rec.Code != http.StatusUnauthorized {
		t.Fatalf("forged token: got %d want 401: %s", rec.Code, rec.Body.String())
	}
	if err := adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM mobile_auth_codes WHERE code = $1`, hashedKey).Scan(&hashCount); err != nil || hashCount != 1 {
		t.Fatalf("valid nonce must not be consumed by invalid token, got count=%d err=%v", hashCount, err)
	}

	// 4. Valid server-issued nonce succeeds once.
	fakeGoogle.tokens["tok-valid-1"] = auth.VerifiedGoogleUser{Sub: sub, Email: email, Name: "Nonce User", EmailVerified: true, Nonce: n1}
	if rec := postLogin(`{"id_token":"tok-valid-1"}`); rec.Code != http.StatusOK {
		t.Fatalf("valid nonce login: got %d want 200: %s", rec.Code, rec.Body.String())
	}

	// 5. Replayed nonce is rejected.
	if rec := postLogin(`{"id_token":"tok-valid-1"}`); rec.Code != http.StatusUnauthorized {
		t.Fatalf("replayed nonce login: got %d want 401: %s", rec.Code, rec.Body.String())
	}

	// 6. Missing nonce claim is rejected even if client sends nonce in JSON body.
	nUnused := issueNonce()
	fakeGoogle.tokens["tok-missing"] = auth.VerifiedGoogleUser{Sub: sub, Email: email, Name: "Nonce User", EmailVerified: true, Nonce: ""}
	if rec := postLogin(`{"id_token":"tok-missing","nonce":"` + nUnused + `","expected_nonce":"` + nUnused + `"}`); rec.Code != http.StatusUnauthorized {
		t.Fatalf("missing nonce claim: got %d want 401: %s", rec.Code, rec.Body.String())
	}

	// 7. Unknown/mismatched nonce is rejected even if client supplies matching expected_nonce.
	fakeGoogle.tokens["tok-mismatch"] = auth.VerifiedGoogleUser{Sub: sub, Email: email, Name: "Nonce User", EmailVerified: true, Nonce: "client-only-nonce"}
	if rec := postLogin(`{"id_token":"tok-mismatch","nonce":"client-only-nonce","expected_nonce":"client-only-nonce"}`); rec.Code != http.StatusUnauthorized {
		t.Fatalf("unknown/client-only nonce: got %d want 401: %s", rec.Code, rec.Body.String())
	}

	// 8. Expired nonce is rejected.
	expiredNonce := "expired-" + uuid.NewString()
	expiredKey := auth.MobileNonceStorageKey(expiredNonce)
	if _, err := adminPool.Exec(ctx, `INSERT INTO mobile_auth_codes (code, payload, expires_at) VALUES ($1, '{"kind":"oidc_nonce"}'::jsonb, now() - interval '1 second')`, expiredKey); err != nil {
		t.Fatalf("insert expired nonce: %v", err)
	}
	fakeGoogle.tokens["tok-expired"] = auth.VerifiedGoogleUser{Sub: sub, Email: email, Name: "Nonce User", EmailVerified: true, Nonce: expiredNonce}
	if rec := postLogin(`{"id_token":"tok-expired"}`); rec.Code != http.StatusUnauthorized {
		t.Fatalf("expired nonce: got %d want 401: %s", rec.Code, rec.Body.String())
	}

	// 9. Concurrent reuse: exactly one request succeeds and all others receive 401.
	raceNonce := issueNonce()
	fakeGoogle.tokens["tok-race"] = auth.VerifiedGoogleUser{Sub: sub, Email: email, Name: "Nonce User", EmailVerified: true, Nonce: raceNonce}
	const contenders = 6
	codes := make([]int, contenders)
	start := make(chan struct{})
	var wg sync.WaitGroup
	for i := range contenders {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			<-start
			rec := postLogin(`{"id_token":"tok-race"}`)
			codes[idx] = rec.Code
		}(i)
	}
	close(start)
	wg.Wait()

	okCount, unauthCount := 0, 0
	for _, c := range codes {
		switch c {
		case http.StatusOK:
			okCount++
		case http.StatusUnauthorized:
			unauthCount++
		}
	}
	if okCount != 1 || unauthCount != contenders-1 {
		t.Fatalf("concurrent nonce reuse expected 1x200 and %dx401, got codes=%v", contenders-1, codes)
	}
}
