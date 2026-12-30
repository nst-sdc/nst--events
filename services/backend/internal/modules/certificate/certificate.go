// Package certificate implements hardcoded on-demand Go PDF certificate rendering and public /verify/{id}.
package certificate

import (
	"bytes"
	_ "embed"
	"errors"
	"fmt"
	"image/color"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/notifications"
	"github.com/tdewolff/canvas"
	"github.com/tdewolff/canvas/renderers/pdf"
)

// Noto Sans Devanagari regular, including Latin, licensed under the adjacent OFL.txt.
//
//go:embed NotoSansDevanagari.ttf
var certificateFont string

// RenderCertificatePDF shapes text before embedding the font subset and its Unicode map.
func RenderCertificatePDF(w io.Writer, certID uuid.UUID, recipientName, eventTitle, kind, placement, dateStr string) error {
	font, err := canvas.LoadFont([]byte(certificateFont), 0, canvas.FontRegular)
	if err != nil {
		return fmt.Errorf("load certificate font: %w", err)
	}
	doc := pdf.New(w, 297, 210, nil)
	doc.SetInfo(eventTitle, recipientName, certID.String(), "NST Events", "NST Events")
	c := canvas.NewContext(doc)
	blue := color.RGBA{37, 99, 235, 255}
	ink := color.RGBA{15, 23, 42, 255}
	c.SetFillColor(canvas.Transparent)
	c.SetStrokeColor(blue)
	c.SetStrokeWidth(1.3)
	c.DrawPath(9, 9, canvas.Rectangle(279, 192))
	c.SetStrokeWidth(0.25)
	c.DrawPath(12, 12, canvas.Rectangle(273, 186))
	line := func(y, pt float64, text string, col color.RGBA) {
		text = strings.Join(strings.Fields(text), " ")
		t := canvas.NewTextLine(font.Face(pt, col), text, canvas.Left)
		if width, _ := t.Size(); width > 246 {
			t = canvas.NewTextLine(font.Face(pt*246/width, col), text, canvas.Left)
		}
		c.DrawText(25, y, t)
	}
	subtitle, reason := "CERTIFICATE OF PARTICIPATION", "active participation"
	if kind == "WINNER" && placement != "" {
		subtitle = "CERTIFICATE OF ACHIEVEMENT"
		reason = "securing " + placement
	}
	line(176, 14, "TEKRON 3.0  |  NEWTON SCHOOL OF TECHNOLOGY", blue)
	line(156, 24, subtitle, ink)
	line(137, 14, "This is proudly presented to", ink)
	line(117, 30, recipientName, ink)
	line(98, 14, "For "+reason+" in "+eventTitle+" ("+dateStr+")", ink)
	line(29, 10, "Certificate ID: "+certID.String(), ink)
	line(21, 10, "Verify authenticity: https://events.nstsdc.org/verify/"+certID.String(), blue)
	return doc.Close()
}

// Handler serves /v1/me/certificates*, /v1/verify/{id}, and /v1/staff/events/{id}/certificates/issue.
type Handler struct {
	pool *database.AppPool
}

// NewHandler constructs a certificate Handler.
func NewHandler(pool *database.AppPool) *Handler {
	return &Handler{pool: pool}
}

// MountRoutes mounts certificate endpoints under /v1.
func (h *Handler) MountRoutes(r chi.Router, authn func(http.Handler) http.Handler) {
	r.Get("/verify/{id}", h.verifyCertificate)
	r.With(authn).Get("/me/certificates", h.listMyCertificates)
	r.With(authn).Get("/me/certificates/{id}/download", h.downloadCertificate)
	r.With(authn).Get("/staff/events/{id}/certificates/preview", h.issueForEvent)
	r.With(authn).Post("/staff/events/{id}/certificates/issue", h.issueForEvent)
}

func (h *Handler) verifyCertificate(w http.ResponseWriter, r *http.Request) {
	certID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var (
		id             uuid.UUID
		nameSnapshot   string
		eventTitle     string
		eventStartTime time.Time
		kind           string
		placementLabel *string
		issuedAt       time.Time
		revokedAt      *time.Time
	)
	err = database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, _ *sqlc.Queries) error {
		qErr := tx.QueryRow(ctx, `
			SELECT id, name_snapshot, event_title, event_start_time, kind::text,
			       placement_label, issued_at, revoked_at
			FROM public.tekron_verify_certificate($1)
		`, certID).Scan(
			&id, &nameSnapshot, &eventTitle, &eventStartTime, &kind,
			&placementLabel, &issuedAt, &revokedAt,
		)
		if errors.Is(qErr, pgx.ErrNoRows) {
			return httputil.NotFound("Certificate not found")
		}
		return qErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	status := "VALID"
	if revokedAt != nil {
		status = "REVOKED"
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{
		"status":         status,
		"id":             id,
		"name":           nameSnapshot,
		"eventTitle":     eventTitle,
		"eventStartTime": eventStartTime,
		"kind":           kind,
		"placementLabel": placementLabel,
		"issuedAt":       issuedAt,
		"revokedAt":      revokedAt,
	})
}

func (h *Handler) listMyCertificates(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var certs []sqlc.ListUserCertificatesRow
	err = database.WithUserContextTx(ctx, h.pool, uid, func(_ pgx.Tx, q *sqlc.Queries) error {
		var lErr error
		certs, lErr = q.ListUserCertificates(ctx, uid)
		return lErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"certificates": certs})
}

func (h *Handler) downloadCertificate(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	certID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var cert sqlc.GetCertificateByIDRow
	err = database.WithUserContextTx(ctx, h.pool, uid, func(_ pgx.Tx, q *sqlc.Queries) error {
		row, qErr := q.GetCertificateByID(ctx, certID)
		if errors.Is(qErr, pgx.ErrNoRows) {
			return httputil.NotFound("Certificate not found")
		}
		if qErr != nil {
			return qErr
		}
		if row.UserID != uid {
			return httputil.Forbidden("Cannot download another user's certificate")
		}
		if row.RevokedAt.Valid {
			return httputil.Conflict("CERTIFICATE_REVOKED", "This certificate has been revoked")
		}
		cert = row
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}

	var buf bytes.Buffer
	placement := ""
	if cert.PlacementLabel.Valid {
		placement = cert.PlacementLabel.String
	}
	if err := RenderCertificatePDF(&buf, cert.ID, cert.NameSnapshot, cert.EventTitle, string(cert.Kind), placement, cert.EventStartTime.Format("02 Jan 2006")); err != nil {
		httputil.HandleError(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=\"tekron-certificate-%s.pdf\"", cert.ID.String()[:8]))
	w.WriteHeader(http.StatusOK)
	if _, err := buf.WriteTo(w); err != nil {
		return
	}
}

func (h *Handler) issueForEvent(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	eventID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var issuedCount int64
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		allowed, permErr := middleware.CanManageFestEvent(ctx, tx, uid, eventID)
		if permErr != nil {
			return permErr
		}
		if !allowed {
			return httputil.Forbidden("Staff permission required")
		}
		var certEnabled bool
		var endTime time.Time
		if qErr := tx.QueryRow(ctx, `
			SELECT cert_enabled, end_time
			FROM events
			WHERE id = $1 AND deleted_at IS NULL
		`, eventID).Scan(&certEnabled, &endTime); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Event not found")
			}
			return qErr
		}
		if !certEnabled {
			return httputil.Conflict("CERTIFICATES_DISABLED", "Certificates are not enabled for this event")
		}
		if time.Now().UTC().Before(endTime) {
			return httputil.Conflict("EVENT_NOT_ENDED", "Certificates can only be issued after the event has ended")
		}
		if r.Method == http.MethodGet {
			var count *int32
			if err := tx.QueryRow(ctx, "SELECT public.tekron_participation_preview($1)", eventID).Scan(&count); err != nil {
				return fmt.Errorf("preview participation certificates: %w", err)
			}
			if count == nil {
				return httputil.Forbidden("Event lead required")
			}
			issuedCount = int64(*count)
			return nil
		}
		var count int32
		if iErr := tx.QueryRow(ctx, `
			SELECT public.tekron_issue_participation_certificates($1, $2, $3)
		`, eventID, uid, r.RemoteAddr).Scan(&count); iErr != nil {
			msg := iErr.Error()
			switch {
			case strings.Contains(msg, "UNAUTHORIZED"), strings.Contains(msg, "ACTOR_MISMATCH"), strings.Contains(msg, "FORBIDDEN"):
				return httputil.Forbidden("Staff permission required")
			case strings.Contains(msg, "CERTIFICATES_DISABLED"):
				return httputil.Conflict("CERTIFICATES_DISABLED", "Certificates are not enabled for this event")
			case strings.Contains(msg, "EVENT_NOT_ENDED"):
				return httputil.Conflict("EVENT_NOT_ENDED", "Certificates can only be issued after the event has ended")
			case strings.Contains(msg, "EVENT_NOT_FOUND"):
				return httputil.NotFound("Event not found")
			default:
				return fmt.Errorf("issue participation certificates: %w", iErr)
			}
		}
		issuedCount = int64(count)
		if issuedCount > 0 {
			type issuedCert struct {
				id     uuid.UUID
				userID uuid.UUID
				title  string
			}
			rows, rErr := tx.Query(ctx, `
				SELECT c.id, c.user_id, e.title
				FROM certificates c
				JOIN events e ON e.id = c.event_id
				WHERE c.event_id = $1 AND c.revoked_at IS NULL
			`, eventID)
			if rErr != nil {
				return fmt.Errorf("query issued certificates: %w", rErr)
			}
			var certs []issuedCert
			for rows.Next() {
				var ic issuedCert
				if sErr := rows.Scan(&ic.id, &ic.userID, &ic.title); sErr != nil {
					rows.Close()
					return sErr
				}
				certs = append(certs, ic)
			}
			rows.Close()
			if err := rows.Err(); err != nil {
				return err
			}
			for _, ic := range certs {
				if nErr := notifications.Enqueue(ctx, tx, notifications.EnqueueParams{
					UserID:            ic.userID,
					Type:              "CERTIFICATE_ISSUED",
					Title:             fmt.Sprintf("Certificate ready: %s", ic.title),
					Body:              "Your participation certificate has been issued and is ready to download.",
					PreferenceGate:    "push_enabled",
					Priority:          "NORMAL",
					IdempotencyString: fmt.Sprintf("CERT:%s", ic.id),
					Metadata: map[string]any{
						"entity_ids": map[string]any{
							"event_id":       eventID.String(),
							"certificate_id": ic.id.String(),
						},
						"routing": map[string]any{
							"fallback": "/tekron/me",
						},
					},
				}); nErr != nil {
					return fmt.Errorf("enqueue certificate notification: %w", nErr)
				}
			}
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	if r.Method == http.MethodGet {
		httputil.WriteJSON(w, http.StatusOK, struct {
			Eligible int64 `json:"eligible"`
		}{issuedCount})
		return
	}
	httputil.WriteJSON(w, http.StatusOK, struct {
		Issued int64 `json:"issued"`
	}{issuedCount})
}
