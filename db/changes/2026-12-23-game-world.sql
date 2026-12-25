-- 3D-світ сцени: чернетка частинами, місця учасників, квитанції команд, знімки версій і зовнішність персонажа.
BEGIN;

CREATE TABLE IF NOT EXISTS game_world (
  world_id serial PRIMARY KEY,
  game_scene_id integer NOT NULL UNIQUE REFERENCES game_scene (game_scene_id) ON DELETE CASCADE,
  schema_version smallint NOT NULL DEFAULT 1,
  draft_revision integer NOT NULL DEFAULT 1,
  published_revision integer NOT NULL DEFAULT 0,
  runtime_revision integer NOT NULL DEFAULT 1,
  settings jsonb NOT NULL,
  runtime jsonb NOT NULL DEFAULT '{"openings":{},"lights":{},"revealed":[]}'::jsonb,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS game_world_node (
  world_id integer NOT NULL REFERENCES game_world (world_id) ON DELETE CASCADE,
  node_id varchar(40) NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  doc jsonb NOT NULL,
  PRIMARY KEY (world_id, node_id)
);

CREATE TABLE IF NOT EXISTS game_world_version (
  world_id integer NOT NULL REFERENCES game_world (world_id) ON DELETE CASCADE,
  published_revision integer NOT NULL,
  settings jsonb NOT NULL,
  nodes jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, published_revision)
);

CREATE TABLE IF NOT EXISTS game_world_actor (
  world_actor_id serial PRIMARY KEY,
  world_id integer NOT NULL REFERENCES game_world (world_id) ON DELETE CASCADE,
  game_session_member_id integer REFERENCES game_session_member (game_session_member_id) ON DELETE CASCADE,
  game_map_creature_id integer REFERENCES game_map_creature (game_map_creature_id) ON DELETE CASCADE,
  x_mm integer NOT NULL,
  y_mm integer NOT NULL,
  z_mm integer NOT NULL,
  support_id varchar(40),
  facing smallint NOT NULL DEFAULT 0,
  move_mode varchar(8) NOT NULL DEFAULT 'walk',
  revision integer NOT NULL DEFAULT 1,
  last_move jsonb,
  turn_key varchar(60),
  turn_spent_mm integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  turn_dashes smallint NOT NULL DEFAULT 0,
  UNIQUE (world_id, game_session_member_id),
  UNIQUE (world_id, game_map_creature_id)
);
ALTER TABLE game_world_actor DROP CONSTRAINT IF EXISTS game_world_actor_owner_check;
ALTER TABLE game_world_actor ADD CONSTRAINT game_world_actor_owner_check CHECK (num_nonnulls(game_session_member_id, game_map_creature_id) = 1);
ALTER TABLE game_world_actor DROP CONSTRAINT IF EXISTS game_world_actor_move_mode_check;
ALTER TABLE game_world_actor ADD CONSTRAINT game_world_actor_move_mode_check CHECK (move_mode IN ('walk', 'fly', 'climb', 'swim', 'jump'));
CREATE INDEX IF NOT EXISTS game_world_actor_member_idx ON game_world_actor (game_session_member_id);
CREATE INDEX IF NOT EXISTS game_world_actor_creature_idx ON game_world_actor (game_map_creature_id);

CREATE TABLE IF NOT EXISTS game_world_receipt (
  world_id integer NOT NULL REFERENCES game_world (world_id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES "user" (user_id) ON DELETE CASCADE,
  command_id uuid NOT NULL,
  payload_digest char(64) NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, user_id, command_id)
);
CREATE INDEX IF NOT EXISTS game_world_receipt_created_idx ON game_world_receipt (created_at);

CREATE TABLE IF NOT EXISTS character_appearance (
  pers_id integer PRIMARY KEY REFERENCES pers (pers_id) ON DELETE CASCADE,
  revision integer NOT NULL DEFAULT 1,
  recipe jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;
