package middleware

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"

	"github.com/nst-sdc/nst--events/services/backend/internal/observability"
)

func TestMemoryRateLimiterDeviceCooldownAndNATIsolation(t *testing.T) {
	now := time.Unix(1800000000, 0)
	cache := NewRateLimitSettingsCache(nil, RateLimitDefaults{
		Replicas:  6,
		UnauthMax: 12, // 2 req/min per replica
	}, observability.NewLogger(io.Discard, slog.LevelError))
	cache.nowFn = func() time.Time { return now }
	rl := NewMemoryRateLimiter("production", time.Minute, cache, nil, nil)
	rl.nowFn = func() time.Time { return now }
	rl.SetCooldownPolicy(3, 2*time.Minute, 15*time.Minute)

	h := rl.Middleware("")(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	send := func(deviceID, ip string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/v1/events", nil)
		req.RemoteAddr = ip + ":12345"
		if deviceID != "" {
			req.Header.Set("X-Device-Id", deviceID)
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec
	}

	// Device A on campus NAT IP uses its 2 allowed requests.
	for i := range 2 {
		if rec := send("device-A", "203.0.113.10"); rec.Code != http.StatusOK {
			t.Fatalf("device-A req %d: got %d want 200", i+1, rec.Code)
		}
	}
	// First 2 exceeded requests return TOO_MANY_REQUESTS; 3rd triggers RATE_LIMIT_COOLDOWN.
	for i := range 2 {
		rec := send("device-A", "203.0.113.10")
		if rec.Code != http.StatusTooManyRequests {
			t.Fatalf("device-A strike %d: got %d want 429", i+1, rec.Code)
		}
		var body struct {
			Code string `json:"code"`
		}
		_ = json.NewDecoder(rec.Body).Decode(&body)
		if body.Code != "TOO_MANY_REQUESTS" {
			t.Fatalf("device-A strike %d: got code %q want TOO_MANY_REQUESTS", i+1, body.Code)
		}
	}
	cdRec := send("device-A", "203.0.113.10")
	if cdRec.Code != http.StatusTooManyRequests {
		t.Fatalf("device-A cooldown trigger: got %d want 429", cdRec.Code)
	}
	var cdBody struct {
		Code string `json:"code"`
	}
	_ = json.NewDecoder(cdRec.Body).Decode(&cdBody)
	if cdBody.Code != "RATE_LIMIT_COOLDOWN" {
		t.Fatalf("device-A cooldown trigger: got code %q want RATE_LIMIT_COOLDOWN", cdBody.Code)
	}
	retryAfter, err := strconv.Atoi(cdRec.Header().Get("Retry-After"))
	if err != nil || retryAfter < 890 {
		t.Fatalf("expected Retry-After ~900s, got %q", cdRec.Header().Get("Retry-After"))
	}

	// Device B on the SAME campus NAT IP must NOT be affected.
	if rec := send("device-B", "203.0.113.10"); rec.Code != http.StatusOK {
		t.Fatalf("device-B on same NAT IP should pass, got %d", rec.Code)
	}

	// Even after the 1-minute request window resets, device-A stays blocked during cooldown.
	now = now.Add(2 * time.Minute)
	stillBlocked := send("device-A", "203.0.113.10")
	if stillBlocked.Code != http.StatusTooManyRequests {
		t.Fatalf("device-A should still be blocked during cooldown, got %d", stillBlocked.Code)
	}

	// Once the 15-minute cooldown expires, device-A is allowed again.
	now = now.Add(14 * time.Minute)
	rl.evictExpired()
	if rec := send("device-A", "203.0.113.10"); rec.Code != http.StatusOK {
		t.Fatalf("device-A should recover after cooldown, got %d", rec.Code)
	}
}

func TestMemoryRateLimiterSpoofedDeviceIDHitsOuterIPCeiling(t *testing.T) {
	now := time.Unix(1800001000, 0)
	cache := NewRateLimitSettingsCache(nil, RateLimitDefaults{
		Replicas:  6,
		UnauthMax: 12, // 2/min per device, outer IP ceiling = 3x = 6/min
	}, observability.NewLogger(io.Discard, slog.LevelError))
	cache.nowFn = func() time.Time { return now }
	rl := NewMemoryRateLimiter("production", time.Minute, cache, nil, nil)
	rl.nowFn = func() time.Time { return now }

	h := rl.Middleware("")(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	send := func(deviceID string) int {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/v1/events", nil)
		req.RemoteAddr = "198.51.100.42:5555"
		req.Header.Set("X-Device-Id", deviceID)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec.Code
	}

	for i := range 6 {
		if code := send("spoof-" + strconv.Itoa(i)); code != http.StatusOK {
			t.Fatalf("spoof req %d: got %d want 200", i+1, code)
		}
	}
	if code := send("spoof-7"); code != http.StatusTooManyRequests {
		t.Fatalf("7th spoofed device ID on same IP must hit outer IP ceiling (429), got %d", code)
	}
}

func TestClientIPBehindAWSALB(t *testing.T) {
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/v1/events", nil)
	// Immediate peer is AWS ALB private IP; XFF carries spoofed client + real client + internal hop.
	req.RemoteAddr = "10.0.12.34:44321"
	req.Header.Set("X-Forwarded-For", "1.1.1.1, 203.0.113.55, 10.0.1.9")
	if got := ClientIP(req); got != "203.0.113.55" {
		t.Fatalf("expected real client IP 203.0.113.55 behind AWS ALB, got %q", got)
	}
}
