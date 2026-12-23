-- Rollback de 012_user_passkeys_and_session_auth_time.sql
ALTER TABLE session DROP COLUMN IF EXISTS auth_time;
DROP TABLE IF EXISTS user_passkeys;
