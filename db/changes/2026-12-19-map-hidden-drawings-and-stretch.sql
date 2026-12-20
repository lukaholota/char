-- O57: відгук майстра — схований від гравців текст, розтяг по одній осі (обʼєкти, малюнки, текст)
-- і обʼєкти майстра в чорному полі на пів мапи довкола (OFF_MAP_REACH = 0.5).
BEGIN;
ALTER TABLE game_scene_drawing ADD COLUMN IF NOT EXISTS is_hidden boolean NOT NULL DEFAULT false;
ALTER TABLE game_scene_drawing ADD COLUMN IF NOT EXISTS width_scale real NOT NULL DEFAULT 1;
ALTER TABLE game_scene_object ADD COLUMN IF NOT EXISTS height_scale real NOT NULL DEFAULT 1;
ALTER TABLE game_scene_object DROP CONSTRAINT IF EXISTS game_scene_object_height_scale_check;
ALTER TABLE game_scene_object ADD CONSTRAINT game_scene_object_height_scale_check CHECK (height_scale >= 0.05 AND height_scale <= 20);
ALTER TABLE game_scene_object DROP CONSTRAINT IF EXISTS game_scene_object_x_check;
ALTER TABLE game_scene_object ADD CONSTRAINT game_scene_object_x_check CHECK (x >= -0.5 AND x <= 1.5);
ALTER TABLE game_scene_object DROP CONSTRAINT IF EXISTS game_scene_object_y_check;
ALTER TABLE game_scene_object ADD CONSTRAINT game_scene_object_y_check CHECK (y >= -0.5 AND y <= 1.5);
COMMIT;
