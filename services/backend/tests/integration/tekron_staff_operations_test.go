package integration

import (
	"context"
	_ "embed"
	"testing"
	"time"
)

//go:embed testdata/tekron_staff_operations.sql
var staffOperationsFixture string

func TestTekronStaffOperationsAndGateRestrictions(t *testing.T) {
	pool := openTekronFixturePool(t)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if _, err = tx.Exec(ctx, staffOperationsFixture); err != nil {
		t.Fatal(err)
	}
}
