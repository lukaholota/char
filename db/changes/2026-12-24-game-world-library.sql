-- 3D-світ: ресурси моделей з правами й версіями, дозволи кампаніям, особисті заготовки, вигляд зброї, памʼять оглянутого, чернетка вигляду персонажа.
BEGIN;

CREATE TABLE IF NOT EXISTS world_asset (
  world_asset_id serial PRIMARY KEY,
  owner_user_id integer REFERENCES "user" (user_id) ON DELETE SET NULL,
  purpose varchar(9) NOT NULL,
  name varchar(80) NOT NULL,
  author varchar(120) NOT NULL,
  source_url varchar(500),
  license varchar(40) NOT NULL,
  rights_confirmed_at timestamptz NOT NULL,
  current_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
ALTER TABLE world_asset DROP CONSTRAINT IF EXISTS world_asset_purpose_check;
ALTER TABLE world_asset ADD CONSTRAINT world_asset_purpose_check CHECK (purpose IN ('prop', 'gear', 'creature', 'character'));
CREATE INDEX IF NOT EXISTS world_asset_owner_idx ON world_asset (owner_user_id);

CREATE TABLE IF NOT EXISTS world_asset_version (
  world_asset_id integer NOT NULL REFERENCES world_asset (world_asset_id) ON DELETE CASCADE,
  version integer NOT NULL,
  source_digest char(64) NOT NULL,
  source_bytes integer NOT NULL,
  stored_bytes integer NOT NULL,
  storage_key varchar(80) NOT NULL UNIQUE,
  files jsonb NOT NULL,
  report jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_asset_id, version)
);
CREATE INDEX IF NOT EXISTS world_asset_version_digest_idx ON world_asset_version (source_digest);

CREATE TABLE IF NOT EXISTS game_session_asset (
  game_session_id integer NOT NULL REFERENCES game_session (game_session_id) ON DELETE CASCADE,
  world_asset_id integer NOT NULL REFERENCES world_asset (world_asset_id) ON DELETE CASCADE,
  granted_by_user_id integer REFERENCES "user" (user_id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (game_session_id, world_asset_id)
);
CREATE INDEX IF NOT EXISTS game_session_asset_asset_idx ON game_session_asset (world_asset_id);

CREATE TABLE IF NOT EXISTS world_prefab (
  world_prefab_id serial PRIMARY KEY,
  owner_user_id integer NOT NULL REFERENCES "user" (user_id) ON DELETE CASCADE,
  name varchar(80) NOT NULL,
  schema_version smallint NOT NULL DEFAULT 1,
  revision integer NOT NULL DEFAULT 1,
  node_count integer NOT NULL,
  nodes jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS world_prefab_owner_idx ON world_prefab (owner_user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS character_weapon_look (
  pers_weapon_id integer PRIMARY KEY REFERENCES pers_weapon (pers_weapon_id) ON DELETE CASCADE,
  revision integer NOT NULL DEFAULT 1,
  look jsonb NOT NULL,
  world_asset_id integer REFERENCES world_asset (world_asset_id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS character_weapon_look_asset_idx ON character_weapon_look (world_asset_id);

CREATE TABLE IF NOT EXISTS game_world_exploration (
  world_id integer NOT NULL REFERENCES game_world (world_id) ON DELETE CASCADE,
  game_session_member_id integer NOT NULL REFERENCES game_session_member (game_session_member_id) ON DELETE CASCADE,
  published_revision integer NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  seen jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, game_session_member_id)
);
CREATE INDEX IF NOT EXISTS game_world_exploration_member_idx ON game_world_exploration (game_session_member_id);

ALTER TABLE game_world ADD COLUMN IF NOT EXISTS settings_revision integer NOT NULL DEFAULT 1;
ALTER TABLE game_world_version ADD COLUMN IF NOT EXISTS created_by_user_id integer REFERENCES "user" (user_id) ON DELETE SET NULL;

ALTER TABLE character_appearance ALTER COLUMN recipe DROP NOT NULL;
ALTER TABLE character_appearance ADD COLUMN IF NOT EXISTS draft jsonb;
ALTER TABLE character_appearance ADD COLUMN IF NOT EXISTS draft_revision integer NOT NULL DEFAULT 1;
ALTER TABLE character_appearance ADD COLUMN IF NOT EXISTS world_asset_id integer REFERENCES world_asset (world_asset_id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS character_appearance_asset_idx ON character_appearance (world_asset_id);

-- Модель істоти, яку майстер призначив замість вбудованої.
ALTER TABLE game_world_actor ADD COLUMN IF NOT EXISTS world_asset_id integer REFERENCES world_asset (world_asset_id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS game_world_actor_asset_idx ON game_world_actor (world_asset_id);
-- Вигляд, який майстер склав істоті в конструкторі.
ALTER TABLE game_world_actor ADD COLUMN IF NOT EXISTS creature_look jsonb;
-- Істота лишається на призначеній версії моделі, доки майстер не призначить модель ще раз.
ALTER TABLE game_world_actor ADD COLUMN IF NOT EXISTS asset_version integer;

-- Стан світу читає швидкість героя й межі кампанії за персонажем; без цих індексів кожне читання переглядає таблиці повністю.
CREATE INDEX IF NOT EXISTS pers_infusion_pers_idx ON pers_infusion (pers_id);
CREATE INDEX IF NOT EXISTS pers_magic_item_pers_idx ON pers_magic_item (pers_id);
CREATE INDEX IF NOT EXISTS game_session_member_pers_idx ON game_session_member (pers_id);

COMMIT;
