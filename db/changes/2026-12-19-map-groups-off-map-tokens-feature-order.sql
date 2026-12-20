-- Постійні групи на мапі (обʼєкти, намальоване, істоти), токени майстра в чорному полі поряд з мапою,
-- порядок фіч персонажа в базі замість памʼяті пристрою.
BEGIN;

ALTER TABLE game_scene_object ADD COLUMN IF NOT EXISTS group_key uuid;
ALTER TABLE game_scene_drawing ADD COLUMN IF NOT EXISTS group_key uuid;
ALTER TABLE game_map_creature ADD COLUMN IF NOT EXISTS group_key uuid;

ALTER TABLE game_scene_hero_token DROP CONSTRAINT IF EXISTS game_scene_hero_token_token_x_check;
ALTER TABLE game_scene_hero_token ADD CONSTRAINT game_scene_hero_token_token_x_check CHECK (token_x >= -0.5 AND token_x <= 1.5);
ALTER TABLE game_scene_hero_token DROP CONSTRAINT IF EXISTS game_scene_hero_token_token_y_check;
ALTER TABLE game_scene_hero_token ADD CONSTRAINT game_scene_hero_token_token_y_check CHECK (token_y >= -0.5 AND token_y <= 1.5);

ALTER TABLE game_map_creature DROP CONSTRAINT IF EXISTS game_map_creature_token_check;
ALTER TABLE game_map_creature ADD CONSTRAINT game_map_creature_token_check CHECK (
  (token_x IS NULL) = (token_y IS NULL)
  AND (token_x IS NULL OR (token_x >= -0.5 AND token_x <= 1.5 AND token_y >= -0.5 AND token_y <= 1.5))
);

ALTER TABLE pers ADD COLUMN IF NOT EXISTS feature_order jsonb;
ALTER TABLE pers DROP CONSTRAINT IF EXISTS pers_feature_order_is_array;
ALTER TABLE pers ADD CONSTRAINT pers_feature_order_is_array CHECK (feature_order IS NULL OR jsonb_typeof(feature_order) = 'array');

COMMIT;
