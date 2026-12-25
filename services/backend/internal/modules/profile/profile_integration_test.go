package profile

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

func TestPermanentProfileLifecyclePublicAndSecurity(t *testing.T) {
	dbURL := strings.TrimSpace(os.Getenv("DIRECT_DATABASE_URL"))
	if dbURL == "" || os.Getenv("DATABASE_URL") == "" {
		t.Skip("DIRECT_DATABASE_URL or DATABASE_URL not set; skipping profile integration test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	adminPool, err := pgxpool.New(ctx, database.SanitizeDatabaseURL(dbURL))
	if err != nil {
		t.Fatalf("connect admin db: %v", err)
	}
	defer adminPool.Close()
	if err := adminPool.Ping(ctx); err != nil {
		t.Skipf("postgres unreachable (%v); skipping profile integration test", err)
	}

	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	uA, uB := uuid.New(), uuid.New()
	t.Cleanup(func() {
		cCtx, cCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cCancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM participant_profiles WHERE user_id IN ($1, $2)`, uA, uB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM organisations WHERE created_by IN ($1, $2)`, uA, uB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id IN ($1, $2)`, uA, uB)
	})

	for _, u := range []struct {
		id    uuid.UUID
		email string
		name  string
	}{
		{uA, "alice-" + uA.String()[:8] + "@example.com", "Alice Example"},
		{uB, "bob-" + uB.String()[:8] + "@example.com", "Bob Example"},
	} {
		if _, err := adminPool.Exec(ctx, `
			INSERT INTO users (id, google_sub, email, full_name, avatar_url, global_role)
			VALUES ($1, $2, $3, $4, 'https://lh3.googleusercontent.com/default.png', 'PARTICIPANT')
		`, u.id, "sub-"+u.id.String()[:8], u.email, u.name); err != nil {
			t.Fatalf("seed user: %v", err)
		}
	}

	h := NewHandler(appPool)
	r := chi.NewRouter()
	passAuth := func(next http.Handler) http.Handler { return next }
	r.Route("/v1", func(sub chi.Router) { h.MountRoutes(sub, passAuth) })

	do := func(actor uuid.UUID, method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(t.Context(), method, path, strings.NewReader(body))
		if body != "" {
			req.Header.Set("Content-Type", "application/json")
		}
		if actor != uuid.Nil {
			req = req.WithContext(middleware.WithAuthenticatedUserID(req.Context(), actor))
		}
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	// 1. Initial onboarding creation generates opaque public_token.
	createRec := do(uA, http.MethodPatch, "/v1/me/profile", `{
		"fullName":"Alice Example",
		"phone":"9876543210",
		"organisationName":"Test Institute of Tech",
		"yearOrRole":"Student",
		"acceptTerms":true
	}`)
	if createRec.Code != http.StatusOK {
		t.Fatalf("create profile failed: %d %s", createRec.Code, createRec.Body.String())
	}
	var created struct {
		PublicToken string `json:"public_token"`
		Phone       string `json:"phone"`
	}
	if err := json.Unmarshal(createRec.Body.Bytes(), &created); err != nil {
		t.Fatalf("decode created: %v", err)
	}
	if !IsValidPublicToken(created.PublicToken) || strings.Contains(strings.ToLower(created.PublicToken), "alice") || strings.Contains(created.PublicToken, uA.String()) {
		t.Fatalf("expected opaque public_token with no PII, got %q", created.PublicToken)
	}

	// 2. Edit permanent profile fields; spoofed publicToken / userId must be ignored; phone preserved when omitted.
	editRec := do(uA, http.MethodPatch, "/v1/me/profile", `{
		"publicToken":"aaaaaaaaaaaaaaaaaaaaaaaa",
		"user_id":"`+uB.String()+`",
		"fullName":"Alice Updated",
		"photoUrl":"https://images.example.com/alice.png",
		"branch":"Computer Science",
		"academicYear":"3rd Year",
		"bio":"Building robots and web apps.",
		"skills":["Go","React","go"],
		"interests":["Robotics","AI"],
		"instagramUrl":"https://instagram.com/alice",
		"linkedinUrl":"https://www.linkedin.com/in/alice",
		"githubUrl":"https://github.com/alice",
		"portfolioUrl":"https://alice.example.com"
	}`)
	if editRec.Code != http.StatusOK {
		t.Fatalf("edit profile failed: %d %s", editRec.Code, editRec.Body.String())
	}
	var edited struct {
		PublicToken string   `json:"public_token"`
		Phone       string   `json:"phone"`
		Skills      []string `json:"skills"`
		Branch      string   `json:"branch"`
	}
	if err := json.Unmarshal(editRec.Body.Bytes(), &edited); err != nil {
		t.Fatalf("decode edited: %v", err)
	}
	if edited.PublicToken != created.PublicToken {
		t.Fatalf("public_token changed after edit: got %q want %q", edited.PublicToken, created.PublicToken)
	}
	if edited.Phone != "+919876543210" {
		t.Fatalf("phone was not preserved on partial edit: got %q", edited.Phone)
	}
	if len(edited.Skills) != 2 {
		t.Fatalf("expected deduplicated skills [Go, React], got %v", edited.Skills)
	}

	// 3. Subsequent onboarding-style update omitting permanent fields must NOT wipe them.
	onboardRec := do(uA, http.MethodPatch, "/v1/me/profile", `{
		"fullName":"Alice Updated",
		"phone":"9876543210",
		"organisationName":"Test Institute of Tech",
		"acceptTerms":true
	}`)
	if onboardRec.Code != http.StatusOK {
		t.Fatalf("onboarding-style update failed: %d %s", onboardRec.Code, onboardRec.Body.String())
	}
	if !strings.Contains(onboardRec.Body.String(), `"branch":"Computer Science"`) || !strings.Contains(onboardRec.Body.String(), `"bio":"Building robots and web apps."`) {
		t.Fatalf("permanent fields were wiped by partial onboarding payload: %s", onboardRec.Body.String())
	}

	// 4. Invalid profile inputs are rejected with 400.
	for _, bad := range []string{
		`{"photoUrl":"javascript:alert(1)"}`,
		`{"githubUrl":"https://evil.example/alice"}`,
		`{"linkedinUrl":"http://linkedin.com/in/alice"}`,
		`{"bio":"` + strings.Repeat("x", 281) + `"}`,
	} {
		rec := do(uA, http.MethodPatch, "/v1/me/profile", bad)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("expected 400 for %s, got %d %s", bad, rec.Code, rec.Body.String())
		}
	}

	// 5. Public profile works WITHOUT authentication, sets noindex/no-store, and NEVER exposes private info.
	pubRec := do(uuid.Nil, http.MethodGet, "/v1/profiles/public/"+created.PublicToken, "")
	if pubRec.Code != http.StatusOK {
		t.Fatalf("public profile fetch failed: %d %s", pubRec.Code, pubRec.Body.String())
	}
	if pubRec.Header().Get("X-Robots-Tag") != "noindex, nofollow" {
		t.Fatalf("missing X-Robots-Tag, got %q", pubRec.Header().Get("X-Robots-Tag"))
	}
	if pubRec.Header().Get("Cache-Control") != "private, no-store" {
		t.Fatalf("unexpected Cache-Control %q", pubRec.Header().Get("Cache-Control"))
	}
	pubBody := pubRec.Body.String()
	for _, forbidden := range []string{"email", "phone", "9876543210", "user_id", "userId", uA.String(), "terms", "is_internal", "registrations", "points", "certificates"} {
		if strings.Contains(pubBody, forbidden) {
			t.Fatalf("public profile leaked forbidden field/value %q: %s", forbidden, pubBody)
		}
	}
	var pubMap map[string]any
	if err := json.Unmarshal(pubRec.Body.Bytes(), &pubMap); err != nil {
		t.Fatalf("decode public profile: %v", err)
	}
	if pubMap["fullName"] != "Alice Updated" || pubMap["branch"] != "Computer Science" || pubMap["college"] != "Test Institute of Tech" {
		t.Fatalf("unexpected public profile payload: %s", pubBody)
	}

	// 6. Unauthorized / cross-user modification: uB cannot affect uA's profile.
	if bRec := do(uB, http.MethodPatch, "/v1/me/profile", `{"fullName":"Mallory","phone":"9999999999","organisationName":"Evil Org","acceptTerms":true,"user_id":"`+uA.String()+`","publicToken":"`+created.PublicToken+`"}`); bRec.Code != http.StatusOK {
		t.Fatalf("uB own profile create failed: %d %s", bRec.Code, bRec.Body.String())
	}
	pubAfter := do(uuid.Nil, http.MethodGet, "/v1/profiles/public/"+created.PublicToken, "")
	if pubAfter.Code != http.StatusOK || !strings.Contains(pubAfter.Body.String(), "Alice Updated") || strings.Contains(pubAfter.Body.String(), "Mallory") {
		t.Fatalf("uA public profile was affected by uB: %s", pubAfter.Body.String())
	}

	// 7. Unknown valid-format token returns 404.
	unknownTok, _ := GeneratePublicToken()
	if unkRec := do(uuid.Nil, http.MethodGet, "/v1/profiles/public/"+unknownTok, ""); unkRec.Code != http.StatusNotFound {
		t.Fatalf("unknown token expected 404, got %d", unkRec.Code)
	}

	// 8. Deleted user public profile returns 404.
	if _, err := adminPool.Exec(ctx, `UPDATE users SET deleted_at = NOW() WHERE id = $1`, uA); err != nil {
		t.Fatalf("soft-delete uA: %v", err)
	}
	if delRec := do(uuid.Nil, http.MethodGet, "/v1/profiles/public/"+created.PublicToken, ""); delRec.Code != http.StatusNotFound {
		t.Fatalf("deleted user public profile expected 404, got %d", delRec.Code)
	}

	// 9. Restore uA to test clearing college, clearing optional fields, DB immutability & tag constraints.
	if _, err := adminPool.Exec(ctx, `UPDATE users SET deleted_at = NULL WHERE id = $1`, uA); err != nil {
		t.Fatalf("restore uA: %v", err)
	}
	clearRec := do(uA, http.MethodPatch, "/v1/me/profile", `{
		"organisationId": null,
		"organisationName": "",
		"bio": "",
		"branch": "",
		"instagramUrl": "",
		"skills": [],
		"interests": []
	}`)
	if clearRec.Code != http.StatusOK {
		t.Fatalf("clear optional fields failed: %d %s", clearRec.Code, clearRec.Body.String())
	}
	pubCleared := do(uuid.Nil, http.MethodGet, "/v1/profiles/public/"+created.PublicToken, "")
	if pubCleared.Code != http.StatusOK {
		t.Fatalf("public profile after clear failed: %d %s", pubCleared.Code, pubCleared.Body.String())
	}
	var clearedMap map[string]any
	if err := json.Unmarshal(pubCleared.Body.Bytes(), &clearedMap); err != nil {
		t.Fatalf("decode cleared public profile: %v", err)
	}
	for _, field := range []string{"college", "bio", "branch", "instagramUrl"} {
		if clearedMap[field] != nil {
			t.Fatalf("expected %s to be null after explicit clear, got %v", field, clearedMap[field])
		}
	}
	if s, ok := clearedMap["skills"].([]any); !ok || len(s) != 0 {
		t.Fatalf("expected empty skills after clear, got %v", clearedMap["skills"])
	}

	// 10. DB-level immutability: direct SQL update to public_token must fail.
	if _, err := adminPool.Exec(ctx, `UPDATE participant_profiles SET public_token = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' WHERE user_id = $1`, uA); err == nil {
		t.Fatal("expected DB trigger to block direct public_token mutation")
	}

	// 11. DB-level tag CHECK constraints reject NULL elements and elements > 40 chars.
	if _, err := adminPool.Exec(ctx, `UPDATE participant_profiles SET skills = ARRAY[NULL::text] WHERE user_id = $1`, uA); err == nil {
		t.Fatal("expected DB CHECK to reject NULL element in skills")
	}
	if _, err := adminPool.Exec(ctx, `UPDATE participant_profiles SET interests = ARRAY[$2] WHERE user_id = $1`, uA, strings.Repeat("z", 41)); err == nil {
		t.Fatal("expected DB CHECK to reject >40 char element in interests")
	}

	// 12. Feature 4 minimal onboarding: name + acceptTerms=true are mandatory; phone, organisation, yearOrRole are optional.
	uNew := uuid.New()
	uMin := uuid.New()
	t.Cleanup(func() {
		cCtx, cCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cCancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM participant_profiles WHERE user_id IN ($1, $2)`, uNew, uMin)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id IN ($1, $2)`, uNew, uMin)
	})
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO users (id, google_sub, email, full_name, global_role)
		VALUES
			($1, $2, $3, 'New Student', 'STUDENT'),
			($4, $5, $6, 'Google Prefill', 'PARTICIPANT')
	`, uNew, "sub-"+uNew.String()[:8], "new-"+uNew.String()[:8]+"@example.com",
		uMin, "sub-"+uMin.String()[:8], "min-"+uMin.String()[:8]+"@example.com"); err != nil {
		t.Fatalf("seed uNew/uMin: %v", err)
	}
	// GET /v1/me/profile prefills Google name even before onboarding is completed.
	if prefill := do(uMin, http.MethodGet, "/v1/me/profile", ""); prefill.Code != http.StatusOK || !strings.Contains(prefill.Body.String(), `"full_name":"Google Prefill"`) {
		t.Fatalf("expected Google name prefill for incomplete profile, got %d %s", prefill.Code, prefill.Body.String())
	}
	if rec := do(uNew, http.MethodPatch, "/v1/me/profile", `{"fullName":"New Student","acceptTerms":false}`); rec.Code != http.StatusBadRequest {
		t.Fatalf("onboarding with acceptTerms=false expected 400, got %d %s", rec.Code, rec.Body.String())
	}
	if rec := do(uMin, http.MethodPatch, "/v1/me/profile", `{"fullName":"Edited Name"}`); rec.Code != http.StatusBadRequest {
		t.Fatalf("onboarding without acceptTerms expected 400, got %d %s", rec.Code, rec.Body.String())
	}
	if rec := do(uMin, http.MethodPatch, "/v1/me/profile", `{"fullName":"Edited Name","phone":"abc","acceptTerms":true}`); rec.Code != http.StatusBadRequest {
		t.Fatalf("onboarding with invalid non-empty phone expected 400, got %d %s", rec.Code, rec.Body.String())
	}
	if rec := do(uMin, http.MethodPost, "/v1/me/terms", `{"acceptTerms":true,"version":1}`); rec.Code != http.StatusBadRequest {
		t.Fatalf("accepting terms before onboarding profile expected 400, got %d %s", rec.Code, rec.Body.String())
	}
	// External participant completes onboarding with ALL optional fields empty, then repeats submit idempotently.
	minRec1 := do(uMin, http.MethodPatch, "/v1/me/profile", `{"fullName":"Edited Name","phone":"","organisationName":"","yearOrRole":"","acceptTerms":true}`)
	if minRec1.Code != http.StatusOK {
		t.Fatalf("minimal onboarding failed: %d %s", minRec1.Code, minRec1.Body.String())
	}
	var min1 struct {
		PublicToken     string     `json:"public_token"`
		FullName        string     `json:"full_name"`
		Phone           string     `json:"phone"`
		TermsVersion    int        `json:"terms_version"`
		TermsAcceptedAt *time.Time `json:"terms_accepted_at"`
	}
	_ = json.Unmarshal(minRec1.Body.Bytes(), &min1)
	if min1.FullName != "Edited Name" || min1.Phone != "" || min1.TermsVersion != CurrentTermsVersion || min1.TermsAcceptedAt == nil {
		t.Fatalf("unexpected minimal onboarding result: %+v", min1)
	}
	minRec2 := do(uMin, http.MethodPatch, "/v1/me/profile", `{"fullName":"Edited Name","phone":"","organisationName":"","acceptTerms":true}`)
	var min2 struct {
		PublicToken string `json:"public_token"`
	}
	_ = json.Unmarshal(minRec2.Body.Bytes(), &min2)
	if minRec2.Code != http.StatusOK || min2.PublicToken != min1.PublicToken {
		t.Fatalf("repeated onboarding submit changed public_token or failed: %d %s", minRec2.Code, minRec2.Body.String())
	}
	if rec := do(uMin, http.MethodPost, "/v1/me/terms", `{"acceptTerms":false,"version":1}`); rec.Code != http.StatusBadRequest {
		t.Fatalf("terms with acceptTerms=false expected 400, got %d %s", rec.Code, rec.Body.String())
	}
	if rec := do(uMin, http.MethodPost, "/v1/me/terms", `{"acceptTerms":true,"version":999}`); rec.Code != http.StatusBadRequest {
		t.Fatalf("terms with mismatched version expected 400, got %d %s", rec.Code, rec.Body.String())
	}

	// Subsequent Google OAuth sign-in must NOT overwrite the user-edited name.
	var oauthNameAfter string
	if err := adminPool.QueryRow(ctx, `
		SELECT full_name FROM public.upsert_oauth_user($1, $2, 'Google Overwrite Attempt')
	`, "sub-"+uMin.String()[:8], "min-"+uMin.String()[:8]+"@example.com").Scan(&oauthNameAfter); err != nil {
		t.Fatalf("upsert_oauth_user returning sign-in: %v", err)
	}
	if oauthNameAfter != "Edited Name" {
		t.Fatalf("returning Google OAuth sign-in overwrote edited name: got %q want %q", oauthNameAfter, "Edited Name")
	}
	afterProf := do(uMin, http.MethodGet, "/v1/me/profile", "")
	if afterProf.Code != http.StatusOK || !strings.Contains(afterProf.Body.String(), `"full_name":"Edited Name"`) {
		t.Fatalf("profile refresh did not retain edited name: %d %s", afterProf.Code, afterProf.Body.String())
	}

	// 13. Internal user onboarding without phone still works and editing bio/skills must NOT increment organisations.use_count.
	if rec := do(uNew, http.MethodPatch, "/v1/me/profile", `{"fullName":"New Student","acceptTerms":true}`); rec.Code != http.StatusOK {
		t.Fatalf("internal minimal onboarding failed: %d %s", rec.Code, rec.Body.String())
	}
	var useCountBefore, useCountAfter int
	if err := adminPool.QueryRow(ctx, `SELECT use_count FROM organisations WHERE normalized_name = 'newton school of technology'`).Scan(&useCountBefore); err != nil {
		t.Fatalf("read NST use_count before: %v", err)
	}
	for _, payload := range []string{`{"bio":"First edit"}`, `{"bio":"Second edit","skills":["Go"]}`} {
		if rec := do(uNew, http.MethodPatch, "/v1/me/profile", payload); rec.Code != http.StatusOK {
			t.Fatalf("internal edit failed: %d %s", rec.Code, rec.Body.String())
		}
	}
	if err := adminPool.QueryRow(ctx, `SELECT use_count FROM organisations WHERE normalized_name = 'newton school of technology'`).Scan(&useCountAfter); err != nil {
		t.Fatalf("read NST use_count after: %v", err)
	}
	if useCountAfter != useCountBefore {
		t.Fatalf("internal user edits incremented organisations.use_count: before=%d after=%d", useCountBefore, useCountAfter)
	}
}
