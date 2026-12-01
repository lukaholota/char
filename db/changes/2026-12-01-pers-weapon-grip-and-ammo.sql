-- Зброя на листі (відгук Кима): хват двома руками для універсальної чи власної зброї, окрема формула шкоди
-- для двох рук і вид боєприпасу для власної зброї. ammo_kind: NULL — як у базової зброї, NONE — без боєприпасів.
BEGIN;

ALTER TABLE pers_weapon
  ADD COLUMN is_two_handed boolean NOT NULL DEFAULT false,
  ADD COLUMN two_handed_damage varchar(60),
  ADD COLUMN ammo_kind varchar(16) CONSTRAINT pers_weapon_ammo_kind_check CHECK (
    ammo_kind IN ('ARROW', 'BOLT', 'SLING_BULLET', 'NEEDLE', 'FIREARM_BULLET', 'ENERGY_CELL', 'AMMUNITION', 'NONE')
  );

COMMIT;
