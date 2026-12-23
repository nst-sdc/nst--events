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

// MountRoutes mounts participant profile and organisation routes under /v1.
func (h *Handler) MountRoutes(r chi.Router, authn func(http.Handler) http.Handler) {
	r.Get("/organisations", h.searchOrganisations)
	r.With(authn).Get("/me/profile", h.getProfile)
	r.With(authn).Patch("/me/profile", h.upsertProfile)
	r.With(authn).Post("/me/terms", h.acceptTerms)
	r.With(authn).Delete("/me", h.deleteAccount)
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

func (h *Handler) getProfile(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var prof sqlc.GetParticipantProfileRow
	var found bool
	err = database.WithUserContextTx(ctx, h.pool, uid, func(_ pgx.Tx, q *sqlc.Queries) error {
		row, pErr := q.GetParticipantProfile(ctx, uid)
		if errors.Is(pErr, pgx.ErrNoRows) {
			return nil
		}
		if pErr != nil {
			return pErr
		}
		prof = row
		found = true
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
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
		FullName         string  `json:"fullName"`
		OrganisationID   *string `json:"organisationId"`
		OrganisationName string  `json:"organisationName"`
		Phone            string  `json:"phone"`
		YearOrRole       *string `json:"yearOrRole"`
		AcceptTerms      bool    `json:"acceptTerms"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	name := strings.TrimSpace(body.FullName)
	if len(name) < 2 || len(name) > 80 {
		httputil.HandleError(w, httputil.BadRequest("Name must be between 2 and 80 characters"))
		return
	}
	phone, pErr := NormalizePhone(body.Phone)
	if pErr != nil {
		httputil.HandleError(w, httputil.BadRequest(pErr.Error()))
		return
	}
	if !body.AcceptTerms {
		httputil.HandleError(w, httputil.BadRequest("You must accept the terms to continue"))
		return
	}

	ctx := r.Context()
	var saved sqlc.UpsertParticipantProfileRow
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		u, uErr := q.GetUserByID(ctx, uid)
		if uErr != nil {
			return uErr
		}
		isInternal := u.GlobalRole == sqlc.GlobalRoleSTUDENT || u.GlobalRole == sqlc.GlobalRoleFACULTYADMIN || u.GlobalRole == sqlc.GlobalRoleFACULTYMENTOR

		if _, execErr := tx.Exec(ctx, `UPDATE users SET full_name = $2, updated_at = NOW() WHERE id = $1`, uid, name); execErr != nil {
			return execErr
		}

		orgName := strings.TrimSpace(body.OrganisationName)
		if isInternal {
			orgName = "Newton School of Technology"
		}
		var orgID pgtype.UUID
		if !isInternal && body.OrganisationID != nil && *body.OrganisationID != "" {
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
		} else {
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
		}

		var yr pgtype.Text
		if body.YearOrRole != nil && strings.TrimSpace(*body.YearOrRole) != "" {
			yr = pgtype.Text{String: strings.TrimSpace(*body.YearOrRole), Valid: true}
		}

		var sErr error
		saved, sErr = q.UpsertParticipantProfile(ctx, sqlc.UpsertParticipantProfileParams{
			UserID:          uid,
			OrganisationID:  orgID,
			OrganisationRaw: pgtype.Text{String: orgName, Valid: orgName != ""},
			Phone:           phone,
			YearOrRole:      yr,
			TermsVersion:    CurrentTermsVersion,
			TermsAcceptedAt: pgtype.Timestamptz{Time: time.Now().UTC(), Valid: true},
			IsInternal:      isInternal,
		})
		return sErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, saved)
}

func (h *Handler) acceptTerms(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		_, uErr := tx.Exec(ctx, `
			UPDATE participant_profiles
			SET terms_version = $2, terms_accepted_at = NOW(), updated_at = NOW()
			WHERE user_id = $1
		`, uid, CurrentTermsVersion)
		return uErr
	})
	if err != nil {
		httputil.HandleError(w, err)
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
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		// Block deletion if a payment is actively in CREATED state.
		var activePayments int64
		if qErr := tx.QueryRow(ctx, `
			SELECT COUNT(*) FROM payments p
			JOIN event_registrations r ON r.id = p.registration_id
			WHERE r.user_id = $1 AND p.status = 'CREATED'
		`, uid).Scan(&activePayments); qErr != nil {
			return qErr
		}
		if activePayments > 0 {
			return httputil.Conflict("PAYMENT_IN_PROGRESS", "Account deletion is blocked until pending payments settle")
		}

		// Cancel pending registrations, delete push tokens, clear profile PII, anonymize user.
		if _, execErr := tx.Exec(ctx, `
			UPDATE event_registrations SET registration_status = 'CANCELLED', deleted_at = NOW()
			WHERE user_id = $1 AND registration_status IN ('PENDING_PAYMENT', 'WAITLISTED')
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
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"deleted": true})
}
