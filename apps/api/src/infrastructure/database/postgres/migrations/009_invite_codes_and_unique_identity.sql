-- Hito 76 (Expand): Tabla invite_codes ACID en PostgreSQL e índices únicos case-insensitive en members
CREATE TABLE IF NOT EXISTS invite_codes (
    id UUID PRIMARY KEY,
    code VARCHAR(64) UNIQUE NOT NULL,
    created_by_id UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    created_by_role VARCHAR(20) NOT NULL DEFAULT 'member',
    is_admin_created BOOLEAN NOT NULL DEFAULT FALSE,
    used_by_id UUID NULL REFERENCES members(id) ON DELETE SET NULL,
    used_at TIMESTAMPTZ NULL,
    revoked_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invite_codes_created_by ON invite_codes (created_by_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_invite_codes_used_by ON invite_codes (used_by_id) WHERE used_by_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_invite_codes_created_at ON invite_codes (created_at DESC);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'uq_members_username_lower') THEN
    IF NOT EXISTS (SELECT 1 FROM members WHERE username IS NOT NULL GROUP BY LOWER(username) HAVING COUNT(*) > 1) THEN
      DROP INDEX IF EXISTS idx_members_username_lower;
      CREATE UNIQUE INDEX uq_members_username_lower ON members (LOWER(username));
    ELSE
      RAISE EXCEPTION 'Existen usernames duplicados por mayúsculas/minúsculas en members.';
    END IF;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'uq_members_email_lower') THEN
    IF NOT EXISTS (SELECT 1 FROM members WHERE email IS NOT NULL GROUP BY LOWER(email) HAVING COUNT(*) > 1) THEN
      DROP INDEX IF EXISTS idx_members_email_lower;
      CREATE UNIQUE INDEX uq_members_email_lower ON members (LOWER(email)) WHERE email IS NOT NULL;
    ELSE
      RAISE NOTICE 'Existen emails heredados duplicados en members; se conserva idx_members_email_lower sin unicidad estricta retroactiva.';
      CREATE INDEX IF NOT EXISTS idx_members_email_lower ON members (LOWER(email));
    END IF;
  END IF;
END $$;
