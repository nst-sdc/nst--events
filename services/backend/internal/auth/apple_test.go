package auth

import (
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"math/big"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func signTestAppleJWT(t *testing.T, key *rsa.PrivateKey, header, claims map[string]any) string {
	t.Helper()
	hb, err := json.Marshal(header)
	if err != nil {
		t.Fatalf("marshal header: %v", err)
	}
	cb, err := json.Marshal(claims)
	if err != nil {
		t.Fatalf("marshal claims: %v", err)
	}
	unsigned := base64.RawURLEncoding.EncodeToString(hb) + "." + base64.RawURLEncoding.EncodeToString(cb)
	digest := sha256.Sum256([]byte(unsigned))
	sig, err := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, digest[:])
	if err != nil {
		t.Fatalf("sign jwt: %v", err)
	}
	return unsigned + "." + base64.RawURLEncoding.EncodeToString(sig)
}

func TestAppleOIDCClientVerifyIdentityToken(t *testing.T) {
	priv, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("generate rsa key: %v", err)
	}
	otherPriv, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("generate other rsa key: %v", err)
	}

	jwks := map[string]any{
		"keys": []map[string]any{
			{
				"kty": "RSA",
				"kid": "apple-test-kid",
				"use": "sig",
				"alg": "RS256",
				"n":   base64.RawURLEncoding.EncodeToString(priv.PublicKey.N.Bytes()),
				"e":   base64.RawURLEncoding.EncodeToString(big.NewInt(int64(priv.PublicKey.E)).Bytes()),
			},
		},
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(jwks)
	}))
	t.Cleanup(srv.Close)

	now := time.Unix(1800000000, 0)
	client := NewAppleOIDCClient("org.nstsdc.events")
	client.jwksURL = srv.URL
	client.now = func() time.Time { return now }

	validHeader := map[string]any{"alg": "RS256", "kid": "apple-test-kid"}
	validClaims := map[string]any{
		"iss":            AppleIssuer,
		"aud":            "org.nstsdc.events",
		"sub":            "001234.abcdef.5678",
		"email":          "user@privaterelay.appleid.com",
		"email_verified": "true",
		"nonce":          "nonce-123",
		"iat":            now.Add(-1 * time.Minute).Unix(),
		"exp":            now.Add(10 * time.Minute).Unix(),
	}

	// 1. Valid token with string "true" email_verified.
	tok := signTestAppleJWT(t, priv, validHeader, validClaims)
	got, err := client.VerifyIdentityToken(t.Context(), tok)
	if err != nil {
		t.Fatalf("expected valid token, got error: %v", err)
	}
	if got.Sub != "001234.abcdef.5678" || got.Email != "user@privaterelay.appleid.com" || !got.EmailVerified || got.Nonce != "nonce-123" {
		t.Fatalf("unexpected verified user: %+v", got)
	}

	// 2. Boolean email_verified: true also accepted.
	boolClaims := map[string]any{
		"iss":            AppleIssuer,
		"aud":            "org.nstsdc.events",
		"sub":            "001234.abcdef.5678",
		"email":          "student@adypu.edu.in",
		"email_verified": true,
		"nonce":          "nonce-456",
		"iat":            now.Unix(),
		"exp":            now.Add(5 * time.Minute).Unix(),
	}
	if _, err := client.VerifyIdentityToken(t.Context(), signTestAppleJWT(t, priv, validHeader, boolClaims)); err != nil {
		t.Fatalf("expected bool email_verified to pass, got %v", err)
	}

	// 3. Rejections: wrong alg, wrong sig, wrong iss, wrong aud, expired, unverified email, unknown kid.
	cases := []struct {
		name   string
		key    *rsa.PrivateKey
		header map[string]any
		claims map[string]any
	}{
		{"alg_none", priv, map[string]any{"alg": "none", "kid": "apple-test-kid"}, validClaims},
		{"wrong_sig", otherPriv, validHeader, validClaims},
		{"unknown_kid", priv, map[string]any{"alg": "RS256", "kid": "missing"}, validClaims},
		{"wrong_iss", priv, validHeader, map[string]any{"iss": "https://evil.example", "aud": "org.nstsdc.events", "sub": "s", "exp": now.Add(time.Minute).Unix()}},
		{"wrong_aud", priv, validHeader, map[string]any{"iss": AppleIssuer, "aud": "com.evil.app", "sub": "s", "exp": now.Add(time.Minute).Unix()}},
		{"expired", priv, validHeader, map[string]any{"iss": AppleIssuer, "aud": "org.nstsdc.events", "sub": "s", "exp": now.Add(-time.Minute).Unix()}},
		{"unverified_email", priv, validHeader, map[string]any{"iss": AppleIssuer, "aud": "org.nstsdc.events", "sub": "s", "email": "a@b.com", "email_verified": false, "exp": now.Add(time.Minute).Unix()}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			tok := signTestAppleJWT(t, tc.key, tc.header, tc.claims)
			if _, err := client.VerifyIdentityToken(t.Context(), tok); err == nil {
				t.Fatalf("expected %s to be rejected", tc.name)
			}
		})
	}
}
