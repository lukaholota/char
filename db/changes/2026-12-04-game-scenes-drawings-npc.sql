-- Папки сцен і масштаб клітинки для лінійки, поворот і порядок шарів малюнків, власні статблоки істот на мапі.
-- cell_distance NULL — клітинка має звичні 5 футів.
BEGIN;
SET LOCAL lock_timeout = '3s';

ALTER TABLE game_scene
  ADD COLUMN folder varchar(60) DEFAULT '' NOT NULL,
  ADD COLUMN cell_distance real,
  ADD COLUMN distance_unit varchar(12);

ALTER TABLE game_scene_drawing
  ADD COLUMN rotation smallint DEFAULT 0 NOT NULL,
  ADD COLUMN sort_order integer DEFAULT 0 NOT NULL;

CREATE TABLE game_creature_statblock (
  game_creature_statblock_id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  stat_block jsonb NOT NULL,
  created_at timestamptz(6) DEFAULT now() NOT NULL
);

COMMIT;
