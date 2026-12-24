package profile

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"net/url"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

// Participant profile validation limits.
const (
	MaxPhotoURLLen   = 500
	MaxBranchLen     = 80
	MaxAcademicYrLen = 40
	MaxBioLen        = 280
	MaxTagItems      = 15
	MaxTagLen        = 40
	MaxSocialURLLen  = 300
	publicTokenBytes = 16
)

var publicTokenRe = regexp.MustCompile(`^[a-z0-9_-]{22,64}$`)

// GeneratePublicToken returns a 32-character lowercase hex CSPRNG opaque token (128-bit entropy).
func GeneratePublicToken() (string, error) {
	b := make([]byte, publicTokenBytes)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("generate public token: %w", err)
	}
	return hex.EncodeToString(b), nil
}

// IsValidPublicToken checks that token matches the opaque, non-sequential public URL format.
func IsValidPublicToken(token string) bool {
	return publicTokenRe.MatchString(token)
}

func hasDisallowedControl(s string, allowNewline bool) bool {
	for _, r := range s {
		if r == 0x7f {
			return true
		}
		if r < 0x20 {
			if allowNewline && (r == '\n' || r == '\r' || r == '\t') {
				continue
			}
			return true
		}
		if unicode.IsControl(r) {
			if allowNewline && (r == '\n' || r == '\r' || r == '\t') {
				continue
			}
			return true
		}
	}
	return false
}

// SanitizeText trims whitespace, rejects disallowed control characters, and enforces a rune limit.
// Empty strings return "" with no error.
func SanitizeText(raw string, maxRunes int, allowNewline bool, field string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if allowNewline {
		trimmed = strings.ReplaceAll(trimmed, "\r\n", "\n")
		trimmed = strings.ReplaceAll(trimmed, "\r", "\n")
	}
	if trimmed == "" {
		return "", nil
	}
	if hasDisallowedControl(trimmed, allowNewline) {
		return "", fmt.Errorf("%s contains invalid control characters", field)
	}
	if utf8.RuneCountInString(trimmed) > maxRunes {
		return "", fmt.Errorf("%s must be at most %d characters", field, maxRunes)
	}
	return trimmed, nil
}

// SanitizeTagList trims, validates, and case-insensitively deduplicates a list of skills or interests.
func SanitizeTagList(items []string, maxItems, maxItemRunes int, field string) ([]string, error) {
	out := make([]string, 0, len(items))
	seen := make(map[string]struct{}, len(items))
	for _, raw := range items {
		clean, err := SanitizeText(raw, maxItemRunes, false, field)
		if err != nil {
			return nil, err
		}
		if clean == "" {
			continue
		}
		key := strings.ToLower(clean)
		if _, exists := seen[key]; exists {
			continue
		}
		seen[key] = struct{}{}
		out = append(out, clean)
		if len(out) > maxItems {
			return nil, fmt.Errorf("%s may contain at most %d items", field, maxItems)
		}
	}
	return out, nil
}

// ValidateProfileURL validates an optional URL against strict scheme, length, credential, and optional host rules.
// Empty input returns "" with no error.
func ValidateProfileURL(raw string, maxLen int, httpsOnly bool, allowedHosts []string, field string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", nil
	}
	if hasDisallowedControl(trimmed, false) || strings.ContainsAny(trimmed, " \t\n\r") {
		return "", fmt.Errorf("%s must be a valid URL", field)
	}
	if len(trimmed) > maxLen {
		return "", fmt.Errorf("%s must be at most %d characters", field, maxLen)
	}
	u, err := url.Parse(trimmed)
	if err != nil || u.Scheme == "" || u.Host == "" {
		return "", fmt.Errorf("%s must be a valid URL", field)
	}
	scheme := strings.ToLower(u.Scheme)
	if httpsOnly && scheme != "https" {
		return "", fmt.Errorf("%s must use https://", field)
	}
	if !httpsOnly && scheme != "https" && scheme != "http" {
		return "", fmt.Errorf("%s must use https:// or http://", field)
	}
	if u.User != nil {
		return "", fmt.Errorf("%s must not contain embedded credentials", field)
	}
	host := strings.ToLower(u.Hostname())
	if host == "" {
		return "", fmt.Errorf("%s must include a valid host", field)
	}
	if len(allowedHosts) > 0 {
		matched := false
		for _, allowed := range allowedHosts {
			if host == strings.ToLower(allowed) {
				matched = true
				break
			}
		}
		if !matched {
			return "", fmt.Errorf("%s must point to %s", field, strings.Join(allowedHosts, " or "))
		}
	}
	return u.String(), nil
}

func validatePublicProfileFields(photoURL, branch, academicYear, bio, instagramURL, linkedinURL, githubURL, portfolioURL *string, skills, interests *[]string) error {
	var err error
	if photoURL != nil {
		if *photoURL, err = ValidateProfileURL(*photoURL, MaxPhotoURLLen, true, nil, "photoUrl"); err != nil {
			return err
		}
	}
	if branch != nil {
		if *branch, err = SanitizeText(*branch, MaxBranchLen, false, "branch"); err != nil {
			return err
		}
	}
	if academicYear != nil {
		if *academicYear, err = SanitizeText(*academicYear, MaxAcademicYrLen, false, "academicYear"); err != nil {
			return err
		}
	}
	if bio != nil {
		if *bio, err = SanitizeText(*bio, MaxBioLen, true, "bio"); err != nil {
			return err
		}
	}
	if skills != nil {
		if *skills, err = SanitizeTagList(*skills, MaxTagItems, MaxTagLen, "skills"); err != nil {
			return err
		}
	}
	if interests != nil {
		if *interests, err = SanitizeTagList(*interests, MaxTagItems, MaxTagLen, "interests"); err != nil {
			return err
		}
	}
	if instagramURL != nil {
		if *instagramURL, err = ValidateProfileURL(*instagramURL, MaxSocialURLLen, true, []string{"instagram.com", "www.instagram.com"}, "instagramUrl"); err != nil {
			return err
		}
	}
	if linkedinURL != nil {
		if *linkedinURL, err = ValidateProfileURL(*linkedinURL, MaxSocialURLLen, true, []string{"linkedin.com", "www.linkedin.com", "in.linkedin.com"}, "linkedinUrl"); err != nil {
			return err
		}
	}
	if githubURL != nil {
		if *githubURL, err = ValidateProfileURL(*githubURL, MaxSocialURLLen, true, []string{"github.com", "www.github.com"}, "githubUrl"); err != nil {
			return err
		}
	}
	if portfolioURL != nil {
		if *portfolioURL, err = ValidateProfileURL(*portfolioURL, MaxSocialURLLen, false, nil, "portfolioUrl"); err != nil {
			return err
		}
	}
	return nil
}

func nullableString(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}
