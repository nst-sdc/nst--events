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
	r.With(authn).Post("/staff/events/{id}/certificates/issue", h.issueForEvent)
}

func (h *Handler) verifyCertificate(w http.ResponseWriter, r *http.Request) {
	certID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var cert sqlc.GetCertificateByIDRow
	err = database.WithSystemTx(ctx, h.pool, func(_ pgx.Tx, q *sqlc.Queries) error {
		row, qErr := q.GetCertificateByID(ctx, certID)
		if errors.Is(qErr, pgx.ErrNoRows) {
			return httputil.NotFound("Certificate not found")
		}
		cert = row
		return qErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	status := "VALID"
	var revokeReason *string
	if cert.RevokedAt.Valid {
		status = "REVOKED"
		_ = database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, _ *sqlc.Queries) error {
			return tx.QueryRow(ctx, `SELECT revoke_reason FROM certificates WHERE id = $1`, certID).Scan(&revokeReason)
		})
	}
	var revokedAt *time.Time
	if cert.RevokedAt.Valid {
		tVal := cert.RevokedAt.Time
		revokedAt = &tVal
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{
		"status":         status,
		"id":             cert.ID,
		"name":           cert.NameSnapshot,
		"eventTitle":     cert.EventTitle,
		"eventStartTime": cert.EventStartTime,
		"kind":           cert.Kind,
		"placementLabel": cert.PlacementLabel,
		"issuedAt":       cert.IssuedAt,
		"revokedAt":      revokedAt,
		"revokeReason":   revokeReason,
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
		tag, execErr := tx.Exec(ctx, `
			INSERT INTO certificates (id, event_id, user_id, kind, name_snapshot, issued_at)
			SELECT gen_random_uuid(), $1, ci.user_id, 'PARTICIPATION', u.full_name, $2
			FROM check_ins ci
			JOIN event_registrations r ON r.id = ci.registration_id AND r.registration_status = 'REGISTERED'
			JOIN users u ON u.id = ci.user_id AND u.deleted_at IS NULL
			WHERE ci.event_id = $1
			ON CONFLICT (event_id, user_id, kind) DO NOTHING
		`, eventID, time.Now().UTC())
		if execErr != nil {
			return execErr
		}
		issuedCount = tag.RowsAffected()
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"issued": issuedCount})
}
