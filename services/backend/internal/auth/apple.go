package auth

import (
	"context"
	"crypto"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"
)

const (
	// AppleIssuer is the authoritative issuer claim for Sign in with Apple identity tokens.
	AppleIssuer = "https://appleid.apple.com"
	// AppleDefaultBundleID is the iOS bundle identifier configured in apps/mobile/app.json.
	AppleDefaultBundleID = "org.nstsdc.events"
	appleJWKSURL         = "https://appleid.apple.com/auth/keys"
	appleJWKSCacheTTL    = 6 * time.Hour
	appleMaxJWKSBytes    = 1 << 20
)

// VerifiedAppleUser holds the validated identity claims from an Apple identity token.
type VerifiedAppleUser struct {
	Sub           string
	Email         string
	EmailVerified bool
	Nonce         string
}

// AppleOAuthClient verifies Sign in with Apple identity tokens.
type AppleOAuthClient interface {
	VerifyIdentityToken(ctx context.Context, rawToken string) (VerifiedAppleUser, error)
}

type appleJWK struct {
	Kty string `json:"kty"`
	Kid string `json:"kid"`
	Use string `json:"use"`
	Alg string `json:"alg"`
	N   string `json:"n"`
	E   string `json:"e"`
}

type appleJWKSet struct {
	Keys []appleJWK `json:"keys"`
}

// AppleOIDCClient verifies RS256 Sign in with Apple ID tokens against Apple's JWKS endpoint.
type AppleOIDCClient struct {
	audiences  []string
	jwksURL    string
	httpClient *http.Client
	now        func() time.Time

	mu        sync.RWMutex
	keys      map[string]*rsa.PublicKey
	fetchedAt time.Time
}

// NewAppleOIDCClient constructs an AppleOIDCClient for one or more allowed audiences (bundle ID / Services ID).
func NewAppleOIDCClient(audiences ...string) *AppleOIDCClient {
	clean := make([]string, 0, len(audiences))
	for _, a := range audiences {
		for _, part := range strings.Split(a, ",") {
			if v := strings.TrimSpace(part); v != "" && !slices.Contains(clean, v) {
				clean = append(clean, v)
			}
		}
	}
	if len(clean) == 0 {
		clean = []string{AppleDefaultBundleID}
	}
	return &AppleOIDCClient{
		audiences: clean,
		jwksURL:   appleJWKSURL,
		httpClient: &http.Client{
			Timeout: 10 * time.Second,
		},
		now:  time.Now,
		keys: make(map[string]*rsa.PublicKey),
	}
}

// VerifyIdentityToken verifies signature (RS256 against Apple JWKS), iss, aud, exp, iat, and claims.
func (c *AppleOIDCClient) VerifyIdentityToken(ctx context.Context, rawToken string) (VerifiedAppleUser, error) {
	parts := strings.Split(strings.TrimSpace(rawToken), ".")
	if len(parts) != 3 {
		return VerifiedAppleUser{}, errors.New("invalid Apple identity token format")
	}

	headerBytes, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return VerifiedAppleUser{}, errors.New("invalid Apple token header encoding")
	}
	var header struct {
		Alg string `json:"alg"`
		Kid string `json:"kid"`
	}
	if err := json.Unmarshal(headerBytes, &header); err != nil {
		return VerifiedAppleUser{}, errors.New("invalid Apple token header JSON")
	}
	if header.Alg != "RS256" {
		return VerifiedAppleUser{}, fmt.Errorf("unsupported Apple token algorithm: %q", header.Alg)
	}
	if strings.TrimSpace(header.Kid) == "" {
		return VerifiedAppleUser{}, errors.New("missing Apple token kid header")
	}

	sigBytes, err := base64.RawURLEncoding.DecodeString(parts[2])
	if err != nil {
		return VerifiedAppleUser{}, errors.New("invalid Apple token signature encoding")
	}

	pubKey, err := c.getKey(ctx, header.Kid)
	if err != nil {
		return VerifiedAppleUser{}, err
	}

	signingInput := parts[0] + "." + parts[1]
	digest := sha256.Sum256([]byte(signingInput))
	if err := rsa.VerifyPKCS1v15(pubKey, crypto.SHA256, digest[:], sigBytes); err != nil {
		return VerifiedAppleUser{}, errors.New("invalid Apple identity token signature")
	}

	payloadBytes, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return VerifiedAppleUser{}, errors.New("invalid Apple token payload encoding")
	}
	var claims map[string]any
	if err := json.Unmarshal(payloadBytes, &claims); err != nil {
		return VerifiedAppleUser{}, errors.New("invalid Apple token payload JSON")
	}

	return ValidateAppleClaims(claims, c.audiences, c.now())
}

// ValidateAppleClaims checks issuer, audience, expiry, issued-at, sub, email_verified, and nonce.
func ValidateAppleClaims(claims map[string]any, allowedAudiences []string, now time.Time) (VerifiedAppleUser, error) {
	iss, _ := claims["iss"].(string)
	if iss != AppleIssuer {
		return VerifiedAppleUser{}, fmt.Errorf("invalid Apple token issuer: %q", iss)
	}

	aud, _ := claims["aud"].(string)
	if !slices.Contains(allowedAudiences, aud) {
		return VerifiedAppleUser{}, fmt.Errorf("invalid Apple token audience: %q", aud)
	}

	sub, _ := claims["sub"].(string)
	sub = strings.TrimSpace(sub)
	if sub == "" {
		return VerifiedAppleUser{}, errors.New("missing Apple token subject")
	}

	expSec, ok := numericClaim(claims["exp"])
	if !ok || now.Unix() >= expSec {
		return VerifiedAppleUser{}, errors.New("apple identity token expired")
	}

	if rawIAT, exists := claims["iat"]; exists {
		iatSec, ok := numericClaim(rawIAT)
		if !ok || time.Unix(iatSec, 0).After(now.Add(5*time.Minute)) {
			return VerifiedAppleUser{}, errors.New("invalid Apple token iat claim")
		}
	}

	email, _ := claims["email"].(string)
	email = strings.TrimSpace(strings.ToLower(email))

	var emailVerified bool
	if email != "" {
		switch v := claims["email_verified"].(type) {
		case bool:
			emailVerified = v
		case string:
			emailVerified = strings.EqualFold(v, "true")
		default:
			emailVerified = false
		}
		if !emailVerified {
			return VerifiedAppleUser{}, ErrEmailNotVerified
		}
	}

	nonce, _ := claims["nonce"].(string)
	return VerifiedAppleUser{
		Sub:           sub,
		Email:         email,
		EmailVerified: emailVerified,
		Nonce:         strings.TrimSpace(nonce),
	}, nil
}

func numericClaim(v any) (int64, bool) {
	switch n := v.(type) {
	case float64:
		return int64(n), true
	case int64:
		return n, true
	case json.Number:
		i, err := n.Int64()
		return i, err == nil
	default:
		return 0, false
	}
}

func (c *AppleOIDCClient) getKey(ctx context.Context, kid string) (*rsa.PublicKey, error) {
	c.mu.RLock()
	fresh := time.Since(c.fetchedAt) < appleJWKSCacheTTL
	key := c.keys[kid]
	c.mu.RUnlock()
	if key != nil && fresh {
		return key, nil
	}

	if err := c.refreshKeys(ctx); err != nil {
		return nil, err
	}

	c.mu.RLock()
	key = c.keys[kid]
	c.mu.RUnlock()
	if key == nil {
		return nil, fmt.Errorf("apple JWKS key not found for kid %q", kid)
	}
	return key, nil
}

func (c *AppleOIDCClient) refreshKeys(ctx context.Context) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.jwksURL, nil)
	if err != nil {
		return fmt.Errorf("auth: build Apple JWKS request: %w", err)
	}
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("auth: fetch Apple JWKS: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("auth: Apple JWKS returned status %d", resp.StatusCode)
	}

	var jwks appleJWKSet
	if err := json.NewDecoder(io.LimitReader(resp.Body, appleMaxJWKSBytes)).Decode(&jwks); err != nil {
		return fmt.Errorf("auth: decode Apple JWKS: %w", err)
	}

	parsed := make(map[string]*rsa.PublicKey, len(jwks.Keys))
	for _, k := range jwks.Keys {
		if k.Kty != "RSA" || k.Kid == "" || k.N == "" || k.E == "" {
			continue
		}
		nb, err := base64.RawURLEncoding.DecodeString(k.N)
		if err != nil {
			continue
		}
		eb, err := base64.RawURLEncoding.DecodeString(k.E)
		if err != nil {
			continue
		}
		var eInt int
		for _, b := range eb {
			eInt = eInt<<8 | int(b)
		}
		if eInt <= 1 {
			continue
		}
		parsed[k.Kid] = &rsa.PublicKey{
			N: new(big.Int).SetBytes(nb),
			E: eInt,
		}
	}

	c.mu.Lock()
	c.keys = parsed
	c.fetchedAt = c.now()
	c.mu.Unlock()
	return nil
}
