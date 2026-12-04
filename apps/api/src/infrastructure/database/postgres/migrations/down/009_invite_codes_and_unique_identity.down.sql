-- Rollback de 009_invite_codes_and_unique_identity.sql
DROP INDEX IF EXISTS uq_members_username_lower;
DROP INDEX IF EXISTS uq_members_email_lower;
CREATE INDEX IF NOT EXISTS idx_members_username_lower ON members (LOWER(username));
CREATE INDEX IF NOT EXISTS idx_members_email_lower ON members (LOWER(email));
DROP TABLE IF EXISTS invite_codes;
