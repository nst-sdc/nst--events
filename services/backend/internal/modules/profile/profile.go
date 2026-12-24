// Package profile implements Tekron participant onboarding, organisations, terms, and account deletion.
package profile

import (
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
)

// CurrentTermsVersion is the active terms-of-service version required for registration.
const CurrentTermsVersion = 1

var nonDigitRe = regexp.MustCompile(`[^\d+]`)
var nonAlnumSpaceRe = regexp.MustCompile(`[^a-z0-9\s]`)
var multiSpaceRe = regexp.MustCompile(`\s+`)

// Handler serves /v1/organisations and /v1/me/{profile,terms} and DELETE /v1/me.
type Handler struct {
	pool *database.AppPool
}

// NewHandler constructs a profile Handler.
func NewHandler(pool *database.AppPool) *Handler {
	return &Handler{pool: pool}
}

// MountRoutes mounts participant profile, public profile, and organisation routes under /v1.
func (h *Handler) MountRoutes(r chi.Router, authn func(http.Handler) http.Handler) {
	r.Get("/organisations", h.searchOrganisations)
	r.Get("/profiles/public/{token}", h.getPublicProfile)
	r.With(authn).Get("/me/profile", h.getProfile)
	r.With(authn).Patch("/me/profile", h.upsertProfile)
	r.With(authn).Post("/me/terms", h.acceptTerms)
	r.With(authn).Delete("/me", h.deleteAccount)
}

// PublicProfileView contains strictly the approved Fixed Decision #1 public profile fields.
// Private account data (email, phone, user_id, terms, registrations, points, certificates) is excluded.
type PublicProfileView struct {
	PublicToken  string   `json:"publicToken"`
	FullName     string   `json:"fullName"`
	PhotoURL     *string  `json:"photoUrl"`
	College      *string  `json:"college"`
	Branch       *string  `json:"branch"`
	AcademicYear *string  `json:"academicYear"`
	Bio          *string  `json:"bio"`
	Skills       []string `json:"skills"`
	Interests    []string `json:"interests"`
	InstagramURL *string  `json:"instagramUrl"`
	LinkedInURL  *string  `json:"linkedinUrl"`
	GitHubURL    *string  `json:"githubUrl"`
	PortfolioURL *string  `json:"portfolioUrl"`
}

func (h *Handler) getPublicProfile(w http.ResponseWriter, r *http.Request) {
	token := strings.TrimSpace(chi.URLParam(r, "token"))
	if !IsValidPublicToken(token) {
		httputil.HandleError(w, httputil.NotFound("Profile not found"))
		return
	}

	ctx := r.Context()
	var view PublicProfileView
	err := database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, _ *sqlc.Queries) error {
		qErr := tx.QueryRow(ctx, `
			SELECT public_token, full_name, photo_url, college, branch, academic_year,
			       bio, skills, interests, instagram_url, linkedin_url, github_url, portfolio_url
			FROM public.tekron_get_public_profile($1)
		`, token).Scan(
			&view.PublicToken,
			&view.FullName,
			&view.PhotoURL,
			&view.College,
			&view.Branch,
			&view.AcademicYear,
			&view.Bio,
			&view.Skills,
			&view.Interests,
			&view.InstagramURL,
			&view.LinkedInURL,
			&view.GitHubURL,
			&view.PortfolioURL,
		)
		if errors.Is(qErr, pgx.ErrNoRows) {
			return httputil.NotFound("Profile not found")
		}
		return qErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	if view.Skills == nil {
		view.Skills = []string{}
	}
	if view.Interests == nil {
		view.Interests = []string{}
	}

	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Robots-Tag", "noindex, nofollow")
	httputil.WriteJSON(w, http.StatusOK, view)
}

// NormalizePhone normalizes Indian/international phone numbers to E.164 format.
func NormalizePhone(raw string) (string, error) {
	cleaned := nonDigitRe.ReplaceAllString(strings.TrimSpace(raw), "")
	if cleaned == "" {
		return "", errors.New("phone number is required")
	}
	if strings.HasPrefix(cleaned, "0") && len(cleaned) == 11 {
		cleaned = "+91" + cleaned[1:]
	} else if !strings.HasPrefix(cleaned, "+") && len(cleaned) == 10 {
		cleaned = "+91" + cleaned
	}
	if !strings.HasPrefix(cleaned, "+") || len(cleaned) < 10 || len(cleaned) > 16 {
		return "", errors.New("invalid phone number format")
	}
	return cleaned, nil
}

// NormalizeOrganisation normalizes an organisation name for deduplication.
func NormalizeOrganisation(raw string) string {
	lower := strings.ToLower(strings.TrimSpace(raw))
	clean := nonAlnumSpaceRe.ReplaceAllString(lower, " ")
	return strings.TrimSpace(multiSpaceRe.ReplaceAllString(clean, " "))
}

func (h *Handler) searchOrganisations(w http.ResponseWriter, r *http.Request) {
	qStr := strings.TrimSpace(r.URL.Query().Get("q"))
	ctx := r.Context()
	var orgs []sqlc.SearchOrganisationsRow
	err := database.WithSystemTx(ctx, h.pool, func(_ pgx.Tx, q *sqlc.Queries) error {
		var sErr error
		orgs, sErr = q.SearchOrganisations(ctx, NormalizeOrganisation(qStr))
		return sErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"organisations": orgs})
}

type participantProfileRow struct {
	ID               uuid.UUID   `json:"id"`
	UserID           uuid.UUID   `json:"user_id"`
	PublicToken      string      `json:"public_token"`
	FullName         string      `json:"full_name"`
	AvatarURL        *string     `json:"avatar_url"`
	OrganisationID   pgtype.UUID `json:"organisation_id"`
	OrganisationRaw  *string     `json:"organisation_raw"`
	OrganisationName *string     `json:"organisation_name"`
	Phone            string      `json:"phone"`
	YearOrRole       *string     `json:"year_or_role"`
	PhotoURL         *string     `json:"photo_url"`
	Branch           *string     `json:"branch"`
	AcademicYear     *string     `json:"academic_year"`
	Bio              *string     `json:"bio"`
	Skills           []string    `json:"skills"`
	Interests        []string    `json:"interests"`
	InstagramURL     *string     `json:"instagram_url"`
	LinkedInURL      *string     `json:"linkedin_url"`
	GitHubURL        *string     `json:"github_url"`
	PortfolioURL     *string     `json:"portfolio_url"`
	TermsVersion     int32       `json:"terms_version"`
	TermsAcceptedAt  *time.Time  `json:"terms_accepted_at"`
	IsInternal       bool        `json:"is_internal"`
}

func (h *Handler) getProfile(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var prof participantProfileRow
	var found bool
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		qErr := tx.QueryRow(ctx, `
			SELECT pp.id, pp.user_id, pp.public_token, u.full_name, u.avatar_url,
			       pp.organisation_id, pp.organisation_raw, o.name,
			       pp.phone, pp.year_or_role, pp.photo_url, pp.branch, pp.academic_year,
			       pp.bio, pp.skills, pp.interests,
			       pp.instagram_url, pp.linkedin_url, pp.github_url, pp.portfolio_url,
			       pp.terms_version, pp.terms_accepted_at, pp.is_internal
			FROM participant_profiles pp
			JOIN users u ON u.id = pp.user_id
			LEFT JOIN organisations o ON o.id = pp.organisation_id
			WHERE pp.user_id = $1
			LIMIT 1
		`, uid).Scan(
			&prof.ID, &prof.UserID, &prof.PublicToken, &prof.FullName, &prof.AvatarURL,
			&prof.OrganisationID, &prof.OrganisationRaw, &prof.OrganisationName,
			&prof.Phone, &prof.YearOrRole, &prof.PhotoURL, &prof.Branch, &prof.AcademicYear,
			&prof.Bio, &prof.Skills, &prof.Interests,
			&prof.InstagramURL, &prof.LinkedInURL, &prof.GitHubURL, &prof.PortfolioURL,
			&prof.TermsVersion, &prof.TermsAcceptedAt, &prof.IsInternal,
		)
		if errors.Is(qErr, pgx.ErrNoRows) {
			// Prefill Google name/avatar on initial onboarding with no extra request.
			_ = tx.QueryRow(ctx, `SELECT full_name, avatar_url FROM users WHERE id = $1`, uid).Scan(&prof.FullName, &prof.AvatarURL)
			return nil
		}
		if qErr != nil {
			return qErr
		}
		found = true
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	if prof.Skills == nil {
		prof.Skills = []string{}
	}
	if prof.Interests == nil {
		prof.Interests = []string{}
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{
		"completed":           found,
		"currentTermsVersion": CurrentTermsVersion,
		"profile":             prof,
	})
}

func (h *Handler) upsertProfile(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		FullName         *string   `json:"fullName"`
		OrganisationID   *string   `json:"organisationId"`
		OrganisationName *string   `json:"organisationName"`
		Phone            *string   `json:"phone"`
		YearOrRole       *string   `json:"yearOrRole"`
		PhotoURL         *string   `json:"photoUrl"`
		Branch           *string   `json:"branch"`
		AcademicYear     *string   `json:"academicYear"`
		Bio              *string   `json:"bio"`
		Skills           *[]string `json:"skills"`
		Interests        *[]string `json:"interests"`
		InstagramURL     *string   `json:"instagramUrl"`
		LinkedInURL      *string   `json:"linkedinUrl"`
		GitHubURL        *string   `json:"githubUrl"`
		PortfolioURL     *string   `json:"portfolioUrl"`
		AcceptTerms      *bool     `json:"acceptTerms"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	if vErr := validatePublicProfileFields(
		body.PhotoURL, body.Branch, body.AcademicYear, body.Bio,
		body.InstagramURL, body.LinkedInURL, body.GitHubURL, body.PortfolioURL,
		body.Skills, body.Interests,
	); vErr != nil {
		httputil.HandleError(w, httputil.BadRequest(vErr.Error()))
		return
	}
	if body.FullName != nil {
		cleanName, sErr := SanitizeText(*body.FullName, 80, false, "fullName")
		if sErr != nil {
			httputil.HandleError(w, httputil.BadRequest(sErr.Error()))
			return
		}
		if len([]rune(cleanName)) < 2 {
			httputil.HandleError(w, httputil.BadRequest("Name must be between 2 and 80 characters"))
			return
		}
		body.FullName = &cleanName
	}

	ctx := r.Context()
	var saved participantProfileRow
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		u, uErr := q.GetUserByID(ctx, uid)
		if uErr != nil {
			return uErr
		}
		isInternal := u.GlobalRole == sqlc.GlobalRoleSTUDENT || u.GlobalRole == sqlc.GlobalRoleFACULTYADMIN || u.GlobalRole == sqlc.GlobalRoleFACULTYMENTOR

		var existing participantProfileRow
		hasExisting := false
		exErr := tx.QueryRow(ctx, `
			SELECT id, user_id, public_token, organisation_id, organisation_raw,
			       phone, year_or_role, photo_url, branch, academic_year,
			       bio, skills, interests,
			       instagram_url, linkedin_url, github_url, portfolio_url,
			       terms_version, terms_accepted_at, is_internal
			FROM participant_profiles
			WHERE user_id = $1
			FOR UPDATE
		`, uid).Scan(
			&existing.ID, &existing.UserID, &existing.PublicToken, &existing.OrganisationID, &existing.OrganisationRaw,
			&existing.Phone, &existing.YearOrRole, &existing.PhotoURL, &existing.Branch, &existing.AcademicYear,
			&existing.Bio, &existing.Skills, &existing.Interests,
			&existing.InstagramURL, &existing.LinkedInURL, &existing.GitHubURL, &existing.PortfolioURL,
			&existing.TermsVersion, &existing.TermsAcceptedAt, &existing.IsInternal,
		)
		if exErr == nil {
			hasExisting = true
		} else if !errors.Is(exErr, pgx.ErrNoRows) {
			return exErr
		}

		// Name: update users.full_name when supplied; require on initial onboarding.
		finalName := u.FullName
		if body.FullName != nil {
			finalName = *body.FullName
			if _, execErr := tx.Exec(ctx, `UPDATE users SET full_name = $2, updated_at = NOW() WHERE id = $1`, uid, finalName); execErr != nil {
				return execErr
			}
		} else if !hasExisting {
			return httputil.BadRequest("Name must be between 2 and 80 characters")
		}

		// Phone: optional during onboarding; when provided and non-empty, validate & normalize.
		// Omitting preserves existing value; empty string clears it.
		var phone string
		if body.Phone != nil {
			if strings.TrimSpace(*body.Phone) == "" {
				phone = ""
			} else {
				normalized, pErr := NormalizePhone(*body.Phone)
				if pErr != nil {
					return httputil.BadRequest(pErr.Error())
				}
				phone = normalized
			}
		} else if hasExisting {
			phone = existing.Phone
		}

		// Terms: required on initial onboarding, preserved when omitted on subsequent edits.
		termsVer := int32(CurrentTermsVersion)
		var termsAcceptedAt *time.Time
		switch {
		case body.AcceptTerms != nil:
			if !*body.AcceptTerms {
				return httputil.BadRequest("You must accept the terms to continue")
			}
			now := time.Now().UTC()
			termsAcceptedAt = &now
		case hasExisting:
			termsVer = existing.TermsVersion
			termsAcceptedAt = existing.TermsAcceptedAt
		default:
			return httputil.BadRequest("You must accept the terms to continue")
		}

		// Organisation:
		// - Internal users keep "Newton School of Technology", without calling tekron_profile_organisation
		//   (or bumping use_count) when already set.
		// - Existing external users can explicitly clear college by sending organisationName: "" (and no organisationId).
		// - Omitting both organisationId and organisationName preserves the existing organisation.
		orgID := existing.OrganisationID
		orgRaw := existing.OrganisationRaw
		orgProvided := body.OrganisationID != nil || body.OrganisationName != nil
		if isInternal {
			orgName := "Newton School of Technology"
			if !hasExisting || !existing.OrganisationID.Valid || existing.OrganisationRaw == nil || *existing.OrganisationRaw != orgName {
				normOrg := NormalizeOrganisation(orgName)
				if err := tx.QueryRow(ctx, "SELECT public.tekron_profile_organisation($1,$2)", orgName, normOrg).Scan(&orgID); err != nil {
					return err
				}
				if !orgID.Valid {
					return httputil.BadRequest("Select an available organisation")
				}
				orgRaw = &orgName
			}
		} else if orgProvided || !hasExisting {
			orgName := ""
			if body.OrganisationName != nil {
				orgName = strings.TrimSpace(*body.OrganisationName)
			}
			hasOrgID := body.OrganisationID != nil && *body.OrganisationID != ""
			switch {
			case !hasOrgID && orgName == "":
				orgID = pgtype.UUID{Valid: false}
				orgRaw = nil
			case hasOrgID:
				parsed, parseErr := uuid.Parse(*body.OrganisationID)
				if parseErr != nil {
					return httputil.BadRequest("Invalid organisationId")
				}
				if err := tx.QueryRow(ctx, "SELECT id FROM organisations WHERE id=$1 AND NOT hidden AND alias_of_id IS NULL", parsed).Scan(&orgID); err != nil {
					if errors.Is(err, pgx.ErrNoRows) {
						return httputil.BadRequest("Select an available organisation")
					}
					return err
				}
				orgRaw = nullableString(orgName)
			default:
				normOrg := NormalizeOrganisation(orgName)
				if normOrg == "" || len(orgName) > 120 {
					return httputil.BadRequest("Valid organisation name (1–120 chars) is required")
				}
				if err := tx.QueryRow(ctx, "SELECT public.tekron_profile_organisation($1,$2)", orgName, normOrg).Scan(&orgID); err != nil {
					return err
				}
				if !orgID.Valid {
					return httputil.BadRequest("Select an available organisation")
				}
				orgRaw = nullableString(orgName)
			}
		}

		// Preserve omitted optional fields; empty string / empty slice clears the value.
		yr := existing.YearOrRole
		if body.YearOrRole != nil {
			cleanYR, yErr := SanitizeText(*body.YearOrRole, 60, false, "yearOrRole")
			if yErr != nil {
				return httputil.BadRequest(yErr.Error())
			}
			yr = nullableString(cleanYR)
		}
		photoURL := existing.PhotoURL
		if body.PhotoURL != nil {
			photoURL = nullableString(*body.PhotoURL)
		}
		branch := existing.Branch
		if body.Branch != nil {
			branch = nullableString(*body.Branch)
		}
		academicYear := existing.AcademicYear
		if body.AcademicYear != nil {
			academicYear = nullableString(*body.AcademicYear)
		}
		bio := existing.Bio
		if body.Bio != nil {
			bio = nullableString(*body.Bio)
		}
		skills := existing.Skills
		if skills == nil {
			skills = []string{}
		}
		if body.Skills != nil {
			skills = *body.Skills
		}
		interests := existing.Interests
		if interests == nil {
			interests = []string{}
		}
		if body.Interests != nil {
			interests = *body.Interests
		}
		instagramURL := existing.InstagramURL
		if body.InstagramURL != nil {
			instagramURL = nullableString(*body.InstagramURL)
		}
		linkedinURL := existing.LinkedInURL
		if body.LinkedInURL != nil {
			linkedinURL = nullableString(*body.LinkedInURL)
		}
		githubURL := existing.GitHubURL
		if body.GitHubURL != nil {
			githubURL = nullableString(*body.GitHubURL)
		}
		portfolioURL := existing.PortfolioURL
		if body.PortfolioURL != nil {
			portfolioURL = nullableString(*body.PortfolioURL)
		}

		if hasExisting {
			if qErr := tx.QueryRow(ctx, `
				UPDATE participant_profiles
				SET organisation_id = $2,
				    organisation_raw = $3,
				    phone = $4,
				    year_or_role = $5,
				    photo_url = $6,
				    branch = $7,
				    academic_year = $8,
				    bio = $9,
				    skills = $10,
				    interests = $11,
				    instagram_url = $12,
				    linkedin_url = $13,
				    github_url = $14,
				    portfolio_url = $15,
				    terms_version = $16,
				    terms_accepted_at = $17,
				    updated_at = NOW()
				WHERE user_id = $1
				RETURNING id, user_id, public_token, organisation_id, organisation_raw,
				          phone, year_or_role, photo_url, branch, academic_year,
				          bio, skills, interests,
				          instagram_url, linkedin_url, github_url, portfolio_url,
				          terms_version, terms_accepted_at, is_internal
			`, uid, orgID, orgRaw, phone, yr,
				photoURL, branch, academicYear, bio, skills, interests,
				instagramURL, linkedinURL, githubURL, portfolioURL,
				termsVer, termsAcceptedAt,
			).Scan(
				&saved.ID, &saved.UserID, &saved.PublicToken, &saved.OrganisationID, &saved.OrganisationRaw,
				&saved.Phone, &saved.YearOrRole, &saved.PhotoURL, &saved.Branch, &saved.AcademicYear,
				&saved.Bio, &saved.Skills, &saved.Interests,
				&saved.InstagramURL, &saved.LinkedInURL, &saved.GitHubURL, &saved.PortfolioURL,
				&saved.TermsVersion, &saved.TermsAcceptedAt, &saved.IsInternal,
			); qErr != nil {
				return qErr
			}
		} else {
			pubToken, tErr := GeneratePublicToken()
			if tErr != nil {
				return tErr
			}
			if qErr := tx.QueryRow(ctx, `
				INSERT INTO participant_profiles (
					user_id, public_token, organisation_id, organisation_raw,
					phone, year_or_role, photo_url, branch, academic_year,
					bio, skills, interests,
					instagram_url, linkedin_url, github_url, portfolio_url,
					terms_version, terms_accepted_at, is_internal
				) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
				RETURNING id, user_id, public_token, organisation_id, organisation_raw,
				          phone, year_or_role, photo_url, branch, academic_year,
				          bio, skills, interests,
				          instagram_url, linkedin_url, github_url, portfolio_url,
				          terms_version, terms_accepted_at, is_internal
			`, uid, pubToken, orgID, orgRaw,
				phone, yr, photoURL, branch, academicYear,
				bio, skills, interests,
				instagramURL, linkedinURL, githubURL, portfolioURL,
				termsVer, termsAcceptedAt, isInternal,
			).Scan(
				&saved.ID, &saved.UserID, &saved.PublicToken, &saved.OrganisationID, &saved.OrganisationRaw,
				&saved.Phone, &saved.YearOrRole, &saved.PhotoURL, &saved.Branch, &saved.AcademicYear,
				&saved.Bio, &saved.Skills, &saved.Interests,
				&saved.InstagramURL, &saved.LinkedInURL, &saved.GitHubURL, &saved.PortfolioURL,
				&saved.TermsVersion, &saved.TermsAcceptedAt, &saved.IsInternal,
			); qErr != nil {
				return qErr
			}
		}

		saved.FullName = finalName
		var avatarURL *string
		if aErr := tx.QueryRow(ctx, `SELECT avatar_url FROM users WHERE id = $1`, uid).Scan(&avatarURL); aErr != nil {
			return aErr
		}
		saved.AvatarURL = avatarURL
		if saved.OrganisationID.Valid {
			var oName string
			if oErr := tx.QueryRow(ctx, `SELECT name FROM organisations WHERE id = $1`, uuid.UUID(saved.OrganisationID.Bytes)).Scan(&oName); oErr == nil {
				saved.OrganisationName = &oName
			}
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	if saved.Skills == nil {
		saved.Skills = []string{}
	}
	if saved.Interests == nil {
		saved.Interests = []string{}
	}
	httputil.WriteJSON(w, http.StatusOK, saved)
}

func (h *Handler) acceptTerms(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		AcceptTerms *bool `json:"acceptTerms"`
		Version     *int  `json:"version"`
	}
	if r.ContentLength > 0 {
		if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
			httputil.HandleError(w, dErr)
			return
		}
		if body.AcceptTerms != nil && !*body.AcceptTerms {
			httputil.HandleError(w, httputil.BadRequest("You must accept the terms to continue"))
			return
		}
		if body.Version != nil && *body.Version != CurrentTermsVersion {
			httputil.HandleError(w, httputil.BadRequest("Accepted terms version does not match current version"))
			return
		}
	}
	ctx := r.Context()
	var updated int64
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		tag, uErr := tx.Exec(ctx, `
			UPDATE participant_profiles
			SET terms_version = $2, terms_accepted_at = NOW(), updated_at = NOW()
			WHERE user_id = $1
		`, uid, CurrentTermsVersion)
		updated = tag.RowsAffected()
		return uErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	if updated == 0 {
		httputil.HandleError(w, httputil.BadRequest("Complete onboarding profile before accepting updated terms"))
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"termsVersion": CurrentTermsVersion})
}

func (h *Handler) deleteAccount(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var alreadyDeleted bool
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if _, lErr := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('acct-del:' || $1::text, 0))`, uid); lErr != nil {
			return lErr
		}

		// Idempotent repeat deletion: do not re-mutate an already anonymized account.
		var deletedAt *time.Time
		if qErr := tx.QueryRow(ctx, `SELECT deleted_at FROM users WHERE id = $1 FOR UPDATE`, uid).Scan(&deletedAt); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Account not found")
			}
			return qErr
		}
		if deletedAt != nil {
			alreadyDeleted = true
			return nil
		}

		// Block deletion if any payment is actively in CREATED state.
		var createdPayments int64
		if qErr := tx.QueryRow(ctx, `
			SELECT COUNT(*) FROM payments p
			JOIN event_registrations r ON r.id = p.registration_id
			WHERE r.user_id = $1 AND p.status = 'CREATED'
		`, uid).Scan(&createdPayments); qErr != nil {
			return qErr
		}
		if createdPayments > 0 {
			return httputil.Conflict("PAYMENT_IN_PROGRESS", "Account deletion is blocked until pending payments settle")
		}

		// Block deletion if any refund is still pending settlement.
		var pendingRefunds int64
		if qErr := tx.QueryRow(ctx, `
			SELECT COUNT(*) FROM payments p
			JOIN event_registrations r ON r.id = p.registration_id
			WHERE r.user_id = $1 AND p.status = 'REFUND_PENDING'
		`, uid).Scan(&pendingRefunds); qErr != nil {
			return qErr
		}
		if pendingRefunds > 0 {
			return httputil.Conflict("REFUND_PENDING", "Account deletion is blocked until pending refunds complete")
		}

		// Block deletion while active REGISTERED event registrations remain.
		var activeRegs int64
		if qErr := tx.QueryRow(ctx, `
			SELECT COUNT(*) FROM event_registrations
			WHERE user_id = $1
			  AND deleted_at IS NULL
			  AND registration_status = 'REGISTERED'
		`, uid).Scan(&activeRegs); qErr != nil {
			return qErr
		}
		if activeRegs > 0 {
			return httputil.Conflict("ACTIVE_REGISTRATIONS", "Account deletion is blocked while you have active event registrations. Cancel them first before deleting your account.")
		}

		// Cancel pending/waitlisted registrations, delete push tokens, clear profile PII, anonymize user.
		if _, execErr := tx.Exec(ctx, `
			UPDATE event_registrations SET registration_status = 'CANCELLED', deleted_at = NOW()
			WHERE user_id = $1 AND deleted_at IS NULL AND registration_status IN ('PENDING_PAYMENT', 'WAITLISTED')
		`, uid); execErr != nil {
			return execErr
		}
		if _, execErr := tx.Exec(ctx, `DELETE FROM push_tokens WHERE user_id = $1`, uid); execErr != nil {
			return execErr
		}
		if _, execErr := tx.Exec(ctx, `DELETE FROM points_ledger WHERE user_id = $1`, uid); execErr != nil {
			return execErr
		}
		if _, execErr := tx.Exec(ctx, `DELETE FROM participant_profiles WHERE user_id = $1`, uid); execErr != nil {
			return execErr
		}
		if _, execErr := tx.Exec(ctx, `UPDATE fest_members SET active = false, user_id = NULL WHERE user_id = $1`, uid); execErr != nil {
			return execErr
		}
		_, execErr := tx.Exec(ctx, `
			UPDATE users
			SET full_name = 'Deleted user',
			    email = 'deleted-' || id::text || '@deleted.local',
			    google_sub = 'deleted-' || id::text,
			    deleted_at = NOW(),
			    security_version = security_version + 1
			WHERE id = $1
		`, uid)
		return execErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"deleted": true, "alreadyDeleted": alreadyDeleted})
}
