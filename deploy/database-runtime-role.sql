-- Run only in the chosen application database as its migration owner.
-- Create and provision socialnet_runtime separately using a secret manager;
-- it must be LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS.
-- Do not run against an unreviewed production database.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO socialnet_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO socialnet_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO socialnet_runtime;
REVOKE INSERT, UPDATE, DELETE ON schema_migrations FROM socialnet_runtime;
REVOKE UPDATE, DELETE ON audit_log FROM socialnet_runtime;
-- Apply as the SAME role that owns future migrations, or add FOR ROLE explicitly.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO socialnet_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO socialnet_runtime;
-- DDL ownership, TRUNCATE, role management and superuser privileges stay with the migration job.
