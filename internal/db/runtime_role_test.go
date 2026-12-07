package db

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"github.com/jackc/pgx/v5/pgxpool"
	"os"
	"testing"
)

func TestRuntimeRoleChecksSchemaWithoutDDL(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("isolated TEST_DATABASE_URL required")
	}
	ctx := t.Context()
	admin, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close()
	random := make([]byte, 16)
	if _, err = rand.Read(random); err != nil {
		t.Fatal(err)
	}
	suffix := hex.EncodeToString(random)
	database := "audit_runtime_" + suffix
	role := "audit_runtime_role_" + suffix
	password := suffix + suffix
	if _, err = admin.Exec(ctx, `CREATE ROLE `+role+` LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '`+password+`'`); err != nil {
		t.Fatal(err)
	}
	defer admin.Exec(context.Background(), `DROP ROLE `+role) // unique disposable fixture role
	if _, err = admin.Exec(ctx, `CREATE DATABASE `+database); err != nil {
		t.Fatal(err)
	}
	defer admin.Exec(context.Background(), `DROP DATABASE `+database+` WITH (FORCE)`) // unique disposable fixture database
	cfg, _ := pgxpool.ParseConfig(dsn)
	cfg.ConnConfig.Database = database
	migration, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer migration.Close()
	if err = CheckSchema(ctx, migration); err == nil {
		t.Fatal("uninitialized schema accepted")
	}
	if err = Migrate(ctx, migration); err != nil {
		t.Fatal(err)
	}
	for _, sql := range []string{`REVOKE CREATE ON SCHEMA public FROM PUBLIC`, `CREATE TABLE runtime_canary(value text)`, `GRANT USAGE ON SCHEMA public TO ` + role, `GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO ` + role, `GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO ` + role, `REVOKE INSERT,UPDATE,DELETE ON schema_migrations FROM ` + role} {
		if _, err = migration.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	runtimeCfg, _ := pgxpool.ParseConfig(dsn)
	runtimeCfg.ConnConfig.Database = database
	runtimeCfg.ConnConfig.User = role
	runtimeCfg.ConnConfig.Password = password
	runtime, err := pgxpool.NewWithConfig(ctx, runtimeCfg)
	if err != nil {
		t.Fatal(err)
	}
	defer runtime.Close()
	if err = CheckSchema(ctx, runtime); err != nil {
		t.Fatal(err)
	}
	if _, err = runtime.Exec(ctx, `INSERT INTO runtime_canary(value) VALUES($1)`, "synthetic"); err != nil {
		t.Fatal(err)
	}
	var value string
	if err = runtime.QueryRow(ctx, `SELECT value FROM runtime_canary`).Scan(&value); err != nil || value != "synthetic" {
		t.Fatalf("runtime DML: %v", err)
	}
	for _, sql := range []string{`CREATE TABLE forbidden(value text)`, `ALTER TABLE users ADD COLUMN forbidden text`, `DELETE FROM schema_migrations`, `SELECT pg_read_file('/etc/passwd')`} {
		if _, err = runtime.Exec(ctx, sql); err == nil {
			t.Fatalf("runtime privilege unexpectedly allowed: %s", sql)
		}
	}
	if _, err = migration.Exec(ctx, `DELETE FROM schema_migrations WHERE version='0080_message_reports'`); err != nil {
		t.Fatal(err)
	}
	if err = CheckSchema(ctx, runtime); err == nil {
		t.Fatal("incomplete schema accepted")
	}
}
