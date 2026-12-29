-- 3D-світ: збережені майстром версії чернетки. Одна нова таблиця, чинні рядки не змінюються.
BEGIN;

CREATE TABLE IF NOT EXISTS game_world_save (
  save_id serial PRIMARY KEY,
  world_id integer NOT NULL REFERENCES game_world (world_id) ON DELETE CASCADE,
  label varchar(60) NOT NULL,
  settings jsonb NOT NULL,
  nodes jsonb NOT NULL,
  created_by_user_id integer REFERENCES "user" (user_id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS game_world_save_world_idx ON game_world_save (world_id);

COMMIT;
