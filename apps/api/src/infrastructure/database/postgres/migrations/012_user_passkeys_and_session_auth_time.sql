-- Hito 100: Passkeys (WebAuthn / FIDO2) opt-in y auth_time en session
-- NO se modifica members.password para preservar compatibilidad total con login tradicional.
CREATE TABLE IF NOT EXISTS user_passkeys (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  credential_id TEXT UNIQUE NOT NULL,
  public_key BYTEA NOT NULL,
  counter BIGINT NOT NULL DEFAULT 0 CHECK (counter >= 0),
  device_type VARCHAR(32) NOT NULL CHECK (device_type IN ('singleDevice', 'multiDevice')),
  backed_up BOOLEAN NOT NULL DEFAULT FALSE,
  transports JSONB NOT NULL DEFAULT '[]'::jsonb,
  aaguid VARCHAR(64) NULL,
  name VARCHAR(64) NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_user_passkeys_user_id
  ON user_passkeys (user_id, created_at DESC);

ALTER TABLE session
  ADD COLUMN IF NOT EXISTS auth_time TIMESTAMPTZ NULL;
