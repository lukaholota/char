-- O57: відгуки гравців — друга рука, кількість магічних предметів, бонус до максимуму ресурсу.
ALTER TABLE pers_weapon ADD COLUMN IF NOT EXISTS is_off_hand boolean NOT NULL DEFAULT false;
ALTER TABLE pers_magic_item ADD COLUMN IF NOT EXISTS quantity integer NOT NULL DEFAULT 1;
ALTER TABLE pers_magic_item DROP CONSTRAINT IF EXISTS pers_magic_item_quantity_positive;
ALTER TABLE pers_magic_item ADD CONSTRAINT pers_magic_item_quantity_positive CHECK (quantity >= 1);
ALTER TABLE pers ADD COLUMN IF NOT EXISTS uses_max_bonuses jsonb;
