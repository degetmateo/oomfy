ALTER TABLE members
  ADD COLUMN IF NOT EXISTS badges TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS invited_by_id UUID NULL,
  ADD COLUMN IF NOT EXISTS invite_code_used VARCHAR(64) NULL;

CREATE INDEX IF NOT EXISTS idx_members_invited_by_id
  ON members (invited_by_id)
  WHERE invited_by_id IS NOT NULL;
