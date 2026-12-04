-- Hito 76 (Contract): Eliminar columnas decorativas/no críticas y tablas legadas tras backfill verificado a MongoDB
DROP VIEW IF EXISTS oomfy;
DROP TABLE IF EXISTS message, participant, chat;
DROP TABLE IF EXISTS icon, banner;

ALTER TABLE members
  DROP COLUMN IF EXISTS name,
  DROP COLUMN IF EXISTS bio,
  DROP COLUMN IF EXISTS pronouns,
  DROP COLUMN IF EXISTS location,
  DROP COLUMN IF EXISTS link,
  DROP COLUMN IF EXISTS badges;
