-- 3D-світ: здобич у точці чи скрині та прохання «взяти за згодою майстра» і «передати».
BEGIN;

CREATE TABLE IF NOT EXISTS game_world_loot (
  loot_id serial PRIMARY KEY,
  world_id integer NOT NULL REFERENCES game_world (world_id) ON DELETE CASCADE,
  x_mm integer NOT NULL,
  y_mm integer NOT NULL,
  z_mm integer NOT NULL,
  node_id varchar(40),
  magic_item_id integer REFERENCES magic_item (magic_item_id) ON DELETE CASCADE,
  weapon_id integer REFERENCES weapon (weapon_id) ON DELETE CASCADE,
  armor_id integer REFERENCES armor (armor_id) ON DELETE CASCADE,
  quantity smallint NOT NULL DEFAULT 1,
  charges_max smallint,
  charges_current smallint,
  state jsonb,
  look varchar(8) NOT NULL DEFAULT 'bundle',
  disguise_name varchar(80),
  is_unidentified boolean NOT NULL DEFAULT false,
  is_hidden boolean NOT NULL DEFAULT false,
  needs_approval boolean NOT NULL DEFAULT false,
  allowed_member_ids integer[] NOT NULL DEFAULT '{}',
  is_placed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE game_world_loot DROP CONSTRAINT IF EXISTS game_world_loot_item_check;
ALTER TABLE game_world_loot ADD CONSTRAINT game_world_loot_item_check CHECK (num_nonnulls(magic_item_id, weapon_id, armor_id) = 1);
ALTER TABLE game_world_loot DROP CONSTRAINT IF EXISTS game_world_loot_quantity_check;
ALTER TABLE game_world_loot ADD CONSTRAINT game_world_loot_quantity_check CHECK (quantity BETWEEN 1 AND 99);
ALTER TABLE game_world_loot DROP CONSTRAINT IF EXISTS game_world_loot_look_check;
ALTER TABLE game_world_loot ADD CONSTRAINT game_world_loot_look_check CHECK (look IN ('bundle', 'weapon', 'armor', 'potion', 'scroll', 'jewel'));
CREATE INDEX IF NOT EXISTS game_world_loot_world_idx ON game_world_loot (world_id);
CREATE INDEX IF NOT EXISTS game_world_loot_magic_item_idx ON game_world_loot (magic_item_id);

CREATE TABLE IF NOT EXISTS game_world_loot_request (
  loot_request_id serial PRIMARY KEY,
  world_id integer NOT NULL REFERENCES game_world (world_id) ON DELETE CASCADE,
  loot_id integer REFERENCES game_world_loot (loot_id) ON DELETE CASCADE,
  from_member_id integer REFERENCES game_session_member (game_session_member_id) ON DELETE CASCADE,
  to_member_id integer NOT NULL REFERENCES game_session_member (game_session_member_id) ON DELETE CASCADE,
  item_kind varchar(8),
  item_id integer,
  item_name varchar(120),
  quantity smallint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (loot_id, to_member_id),
  UNIQUE (from_member_id, item_kind, item_id)
);
ALTER TABLE game_world_loot_request DROP CONSTRAINT IF EXISTS game_world_loot_request_source_check;
ALTER TABLE game_world_loot_request ADD CONSTRAINT game_world_loot_request_source_check
  CHECK (num_nonnulls(loot_id, from_member_id) = 1 AND num_nonnulls(from_member_id, item_kind, item_id, item_name) IN (0, 4));
CREATE INDEX IF NOT EXISTS game_world_loot_request_world_idx ON game_world_loot_request (world_id);
CREATE INDEX IF NOT EXISTS game_world_loot_request_to_idx ON game_world_loot_request (to_member_id);

COMMIT;
