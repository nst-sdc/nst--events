package stafftasks

import (
	"context"
	"errors"
	"fmt"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"strings"
	"unicode/utf8"
)

type taskStep struct {
	Text string `json:"text"`
	Done bool   `json:"done"`
}

func taskSteps(lines []string, previous []taskStep) ([]taskStep, error) {
	if len(lines) > 30 {
		return nil, httputil.BadRequest("Use at most 30 checklist items")
	}
	steps := make([]taskStep, 0, len(lines))
	seen := make(map[string]bool, len(lines))
	for _, line := range lines {
		label := strings.TrimSpace(line)
		if label == "" || utf8.RuneCountInString(label) > 160 || seen[label] {
			return nil, httputil.BadRequest("Checklist items must be unique and contain 1–160 characters")
		}
		seen[label] = true
		item := taskStep{Text: label}
		for _, old := range previous {
			if old.Text == label {
				item.Done = old.Done
				break
			}
		}
		steps = append(steps, item)
	}
	return steps, nil
}

// Serialize dependency edits within the same festival before traversing the chain.
// Department managers can only connect tasks from the same department.
func validateDependency(ctx context.Context, tx pgx.Tx, fest, task uuid.UUID, dept *uuid.UUID, raw string) (*uuid.UUID, error) {
	if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1::text,7943))", fest.String()); err != nil {
		return nil, fmt.Errorf("lock task dependencies: %w", err)
	}
	if raw == "" {
		return nil, nil
	}
	id, err := uuid.Parse(raw)
	if err != nil || id == task {
		return nil, httputil.BadRequest("Choose a different prerequisite task")
	}
	var cyclic bool
	err = tx.QueryRow(ctx, `WITH RECURSIVE chain AS (
 SELECT id,depends_on FROM staff_tasks WHERE id=$1 AND fest_id=$2 AND department_id IS NOT DISTINCT FROM $3 AND status<>'CANCELLED'
 UNION
 SELECT t.id,t.depends_on FROM staff_tasks t JOIN chain c ON t.id=c.depends_on WHERE t.fest_id=$2
 ) SELECT bool_or(id=$4) FROM chain HAVING count(*)>0`, id, fest, dept, task).Scan(&cyclic)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, httputil.BadRequest("Choose an available prerequisite in the same department")
	}
	if err != nil {
		return nil, fmt.Errorf("check task prerequisite: %w", err)
	}
	if cyclic {
		return nil, httputil.Conflict("TASK_CYCLE", "That prerequisite would create a cycle.")
	}
	return &id, nil
}
