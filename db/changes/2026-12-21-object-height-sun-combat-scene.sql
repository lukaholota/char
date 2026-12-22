-- Висота обʼєктів (довжина тіні), сонце й світло за краєм мапи, сцена, на якій іде бій,
-- і окрема відкрита сцена гравця, коли частина партії пішла на іншу мапу.
BEGIN;

ALTER TABLE game_scene_object ADD COLUMN IF NOT EXISTS height_feet smallint;
ALTER TABLE game_scene_object DROP CONSTRAINT IF EXISTS game_scene_object_height_feet_check;
ALTER TABLE game_scene_object ADD CONSTRAINT game_scene_object_height_feet_check CHECK (height_feet >= 0 AND height_feet <= 300);

ALTER TABLE game_scene_light ADD COLUMN IF NOT EXISTS sun text;
ALTER TABLE game_scene_light DROP CONSTRAINT IF EXISTS game_scene_light_sun_check;
ALTER TABLE game_scene_light ADD CONSTRAINT game_scene_light_sun_check CHECK (sun IN ('zenith', 'low'));
ALTER TABLE game_scene_light DROP CONSTRAINT IF EXISTS game_scene_light_x_check;
ALTER TABLE game_scene_light ADD CONSTRAINT game_scene_light_x_check CHECK (x >= -0.5 AND x <= 1.5);
ALTER TABLE game_scene_light DROP CONSTRAINT IF EXISTS game_scene_light_y_check;
ALTER TABLE game_scene_light ADD CONSTRAINT game_scene_light_y_check CHECK (y >= -0.5 AND y <= 1.5);

ALTER TABLE game_session ADD COLUMN IF NOT EXISTS combat_scene_id integer;
ALTER TABLE game_session DROP CONSTRAINT IF EXISTS game_session_combat_scene_id_fkey;
ALTER TABLE game_session ADD CONSTRAINT game_session_combat_scene_id_fkey FOREIGN KEY (combat_scene_id) REFERENCES game_scene (game_scene_id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS game_session_combat_scene_id_idx ON game_session (combat_scene_id);

-- Досі відкрита сцена гравця ні на що не впливала; старі значення не мають раптом розвести партію по мапах.
UPDATE game_session_member SET open_scene_id = NULL WHERE role <> 'GM' AND open_scene_id IS NOT NULL;

COMMIT;
