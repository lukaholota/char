ALTER TABLE game_map_creature DROP CONSTRAINT IF EXISTS game_map_creature_hp_check;
ALTER TABLE game_map_creature ADD CONSTRAINT game_map_creature_hp_check CHECK (
  (hp_max IS NULL AND hp_current IS NULL)
  OR (hp_max IS NOT NULL AND hp_current IS NOT NULL AND hp_max >= 1 AND hp_current >= -9999 AND hp_current <= hp_max)
);
