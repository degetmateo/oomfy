-- Hito 99: Perfiles dinámicos de confianza (Trust Score), step-up Turnstile y shadowban
CREATE TABLE IF NOT EXISTS user_trust_profiles (
  user_id UUID PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  trust_score INTEGER NOT NULL DEFAULT 50 CHECK (trust_score >= 0 AND trust_score <= 100),
  is_shadowbanned BOOLEAN NOT NULL DEFAULT FALSE,
  requires_step_up BOOLEAN NOT NULL DEFAULT FALSE,
  last_trust_evaluation_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_trust_profiles_shadowbanned
  ON user_trust_profiles (user_id)
  WHERE is_shadowbanned = TRUE;

CREATE INDEX IF NOT EXISTS idx_user_trust_profiles_score
  ON user_trust_profiles (trust_score);

CREATE TABLE IF NOT EXISTS trust_events (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  event_type VARCHAR(64) NOT NULL,
  score_delta INTEGER NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trust_events_user_created
  ON trust_events (user_id, created_at DESC);
