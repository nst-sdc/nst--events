package events

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
)

type listFilters struct {
	state, category, search, timeline string
	club, cursor                      *uuid.UUID
}

func readFilters(values url.Values) (listFilters, error) {
	f := listFilters{state: strings.TrimSpace(values.Get("state")), category: strings.TrimSpace(values.Get("filter_event_type")), search: strings.TrimSpace(values.Get("q")), timeline: values.Get("timeline")}
	if f.state == "" {
		f.state = strings.TrimSpace(values.Get("filter_state"))
	}
	if f.timeline != "" && f.timeline != "upcoming" && f.timeline != "past" {
		return f, httputil.BadRequest("Invalid timeline")
	}
	club := strings.TrimSpace(values.Get("club_id"))
	if club == "" {
		club = strings.TrimSpace(values.Get("filter_club_id"))
	}
	if club != "" {
		id, err := uuid.Parse(club)
		if err != nil {
			return f, httputil.BadRequest("Invalid club_id")
		}
		f.club = &id
	}
	if cursor := values.Get("cursor"); cursor != "" {
		id, err := uuid.Parse(cursor)
		if err != nil {
			return f, httputil.BadRequest("Invalid event cursor")
		}
		f.cursor = &id
	}
	return f, nil
}

type eventPage struct {
	Data       []eventCard `json:"data"`
	Pagination struct {
		HasMore    bool       `json:"has_more"`
		NextCursor *uuid.UUID `json:"next_cursor"`
	} `json:"pagination"`
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	filters, err := readFilters(r.URL.Query())
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	limit := httputil.ParseLimit(r, 20, 100)
	ctx := r.Context()
	var page eventPage
	err = database.WithUserContextReadOnlyTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		return loadPage(ctx, tx, filters, limit, &page)
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, page)
}

// Use the same ordering for the cursor and the results, including tied start times.
func loadPage(ctx context.Context, tx pgx.Tx, f listFilters, limit int, page *eventPage) error {
	order, cmp := "e.start_time DESC, e.id DESC", "<"
	if f.timeline == "upcoming" {
		order, cmp = "e.start_time, e.id", ">"
	}
	rows, err := tx.Query(ctx, `
  WITH matches AS (
    SELECT e.* FROM events e
    WHERE e.deleted_at IS NULL
      AND ($1::text='' OR e.state::text=$1)
      AND ($2::text='' OR e.event_type::text=$2)
      AND ($3::uuid IS NULL OR EXISTS (SELECT FROM event_clubs ec WHERE ec.event_id=e.id AND ec.club_id=$3))
      AND ($4::text='' OR strpos(lower(concat_ws(' ',e.title,e.description,e.location_name)),lower($4))>0
        OR EXISTS (SELECT FROM event_clubs ec JOIN clubs c ON c.id=ec.club_id
          WHERE ec.event_id=e.id AND c.deleted_at IS NULL AND strpos(lower(c.name),lower($4))>0))
      AND ($5::text='' OR ($5='upcoming' AND e.end_time>now()) OR ($5='past' AND e.end_time<=now()))
      AND ($6::uuid IS NULL OR (e.start_time,e.id) `+cmp+` (SELECT start_time,id FROM events WHERE id=$6))
    ORDER BY `+order+` LIMIT $7
  )
  SELECT e.id,e.title,e.slug,e.description,e.start_time,e.end_time,e.location_name,
    e.event_type::text,e.state::text,e.registration_type::text,e.max_capacity,e.registration_count,
    e.registration_mode::text,e.registration_start_time,e.registration_end_time,e.is_locked,
    jsonb_build_object('banner_url',COALESCE(e.metadata->>'banner_url',e.metadata->>'bannerUrl'),
      'minimum_team_size',e.metadata->'minimum_team_size','maximum_team_size',e.metadata->'maximum_team_size'),
    COALESCE((SELECT jsonb_agg(jsonb_build_object('clubId',c.id,'isPrimary',ec.is_primary,
      'club',jsonb_build_object('id',c.id,'name',c.name,'bannerUrl',c.banner_url)) ORDER BY ec.is_primary DESC,c.id)
      FROM event_clubs ec JOIN clubs c ON c.id=ec.club_id WHERE ec.event_id=e.id AND c.deleted_at IS NULL),'[]'::jsonb),now()
  FROM matches e ORDER BY `+order, f.state, f.category, f.club, f.search, f.timeline, f.cursor, limit+1)
	if err != nil {
		return fmt.Errorf("list events: %w", err)
	}
	defer rows.Close()
	page.Data = make([]eventCard, 0, limit)
	for rows.Next() {
		if len(page.Data) == limit {
			page.Pagination.HasMore = true
			page.Pagination.NextCursor = &page.Data[limit-1].ID
			break
		}
		var card eventCard
		var now time.Time
		if err := rows.Scan(&card.ID, &card.Title, &card.Slug, &card.Description, &card.StartTime, &card.EndTime, &card.LocationName,
			&card.EventType, &card.State, &card.RegistrationType, &card.MaxCapacity, &card.RegistrationCount,
			&card.RegistrationMode, &card.RegistrationStartTime, &card.RegistrationEndTime, &card.IsLocked,
			&card.Metadata, &card.EventClubs, &now); err != nil {
			return fmt.Errorf("scan event card: %w", err)
		}
		card.applySchedule(now)
		page.Data = append(page.Data, card)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("read event cards: %w", err)
	}
	return nil
}
