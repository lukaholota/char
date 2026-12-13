ALTER TABLE game_scene ADD COLUMN IF NOT EXISTS terrain jsonb;
ALTER TABLE game_scene ADD COLUMN IF NOT EXISTS terrain_revision integer NOT NULL DEFAULT 0;
