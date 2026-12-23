package database

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
)

// RolePrivileges describes the effective PostgreSQL login role attributes.
type RolePrivileges struct {
	CurrentUser string
	SessionUser string
	IsSuperuser bool
	BypassRLS   bool
}

// InspectRolePrivileges queries PostgreSQL for the effective role attributes on pool.
func InspectRolePrivileges(ctx context.Context, pool *pgxpool.Pool) (RolePrivileges, error) {
	if pool == nil {
		return RolePrivileges{}, fmt.Errorf("database: pool is nil")
	}
	var priv RolePrivileges
	err := pool.QueryRow(ctx, `
		SELECT current_user,
		       session_user,
		       r.rolsuper,
		       r.rolbypassrls
		FROM pg_roles r
		WHERE r.rolname = current_user
	`).Scan(&priv.CurrentUser, &priv.SessionUser, &priv.IsSuperuser, &priv.BypassRLS)
	if err != nil {
		return RolePrivileges{}, fmt.Errorf("database: inspect runtime role privileges: %w", err)
	}
	return priv, nil
}

// AssertLeastPrivilegeRole verifies that the pool is not authenticated as a PostgreSQL
// superuser or a role with BYPASSRLS. It is intended for API and worker startup in production.
func AssertLeastPrivilegeRole(ctx context.Context, pool *pgxpool.Pool, component string) (RolePrivileges, error) {
	priv, err := InspectRolePrivileges(ctx, pool)
	if err != nil {
		return RolePrivileges{}, err
	}
	return priv, ValidateLeastPrivilegeRole(priv, component)
}

// AssertAppPoolLeastPrivilege checks the underlying pgxpool of an AppPool.
func (p *AppPool) AssertLeastPrivilegeRole(ctx context.Context, component string) (RolePrivileges, error) {
	if p == nil || p.pool == nil {
		return RolePrivileges{}, fmt.Errorf("database: AppPool is not initialized")
	}
	return AssertLeastPrivilegeRole(ctx, p.pool, component)
}

// ValidateLeastPrivilegeRole rejects superuser or BYPASSRLS role attributes.
func ValidateLeastPrivilegeRole(priv RolePrivileges, component string) error {
	if priv.IsSuperuser {
		return fmt.Errorf("database: %s runtime connection uses superuser role %q; refusing to start", component, priv.CurrentUser)
	}
	if priv.BypassRLS {
		return fmt.Errorf("database: %s runtime connection uses BYPASSRLS role %q; refusing to start", component, priv.CurrentUser)
	}
	return nil
}
