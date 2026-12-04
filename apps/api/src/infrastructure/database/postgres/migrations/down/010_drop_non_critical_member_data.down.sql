-- Rollback de 010_drop_non_critical_member_data.sql (restaura estructura; repoblar desde MongoDB si es necesario)
ALTER TABLE members
  ADD COLUMN IF NOT EXISTS name VARCHAR(64) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS bio TEXT,
  ADD COLUMN IF NOT EXISTS pronouns VARCHAR(32) NULL,
  ADD COLUMN IF NOT EXISTS location VARCHAR(32),
  ADD COLUMN IF NOT EXISTS link VARCHAR(255),
  ADD COLUMN IF NOT EXISTS badges TEXT[] NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS icon (
    id UUID PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
    url TEXT,
    delete_url TEXT,
    source VARCHAR(20) DEFAULT 'other',
    imgbb_id VARCHAR(64)
);

CREATE TABLE IF NOT EXISTS banner (
    id UUID PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
    url TEXT,
    delete_url TEXT,
    source VARCHAR(20) DEFAULT 'other',
    imgbb_id VARCHAR(64)
);

CREATE OR REPLACE VIEW oomfy AS SELECT * FROM members;
