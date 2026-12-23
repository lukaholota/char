-- Висота токенів над мапою чи під нею та музика кампанії, що грає далі, коли майстер перемикає мапу.
BEGIN;

ALTER TABLE game_map_creature ADD COLUMN IF NOT EXISTS elevation_feet smallint NOT NULL DEFAULT 0;
ALTER TABLE game_map_creature DROP CONSTRAINT IF EXISTS game_map_creature_elevation_feet_check;
ALTER TABLE game_map_creature ADD CONSTRAINT game_map_creature_elevation_feet_check CHECK (elevation_feet >= -1000 AND elevation_feet <= 1000);

ALTER TABLE game_scene_hero_token ADD COLUMN IF NOT EXISTS elevation_feet smallint NOT NULL DEFAULT 0;
ALTER TABLE game_scene_hero_token DROP CONSTRAINT IF EXISTS game_scene_hero_token_elevation_feet_check;
ALTER TABLE game_scene_hero_token ADD CONSTRAINT game_scene_hero_token_elevation_feet_check CHECK (elevation_feet >= -1000 AND elevation_feet <= 1000);

ALTER TABLE game_session ADD COLUMN IF NOT EXISTS sound_tracks jsonb;

-- Досі треки жили на сцені: переносимо ті, що зараз на активній сцені, щоб музика не зникла.
UPDATE game_session AS session
SET sound_tracks = tracks.layers
FROM game_scene AS scene
CROSS JOIN LATERAL (
  SELECT jsonb_agg(layer) AS layers
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(scene.ambience) = 'array' THEN scene.ambience ELSE '[]'::jsonb END) AS layer
  WHERE layer ? 'track'
) AS tracks
WHERE scene.game_scene_id = session.active_scene_id AND session.sound_tracks IS NULL AND tracks.layers IS NOT NULL;

COMMIT;
