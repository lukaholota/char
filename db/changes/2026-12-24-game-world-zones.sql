-- 3D-світ: тривалі зони заклинань — чия, з якого кидка, де, скільки ще триває й чи таємна.
BEGIN;

CREATE TABLE IF NOT EXISTS game_world_zone (
  zone_id serial PRIMARY KEY,
  world_id integer NOT NULL REFERENCES game_world (world_id) ON DELETE CASCADE,
  spell_key varchar(80) NOT NULL,
  spell_name varchar(255) NOT NULL,
  spell_id integer,
  ruleset "Ruleset" NOT NULL,
  volume jsonb NOT NULL,
  anchor_actor_id integer REFERENCES game_world_actor (world_actor_id) ON DELETE CASCADE,
  owner_member_id integer REFERENCES game_session_member (game_session_member_id) ON DELETE SET NULL,
  owner_creature_id integer REFERENCES game_map_creature (game_map_creature_id) ON DELETE SET NULL,
  roll_key uuid,
  roll_author_id integer,
  started_round integer,
  started_at timestamptz NOT NULL DEFAULT now(),
  duration_seconds integer,
  is_concentration boolean NOT NULL DEFAULT false,
  is_hidden boolean NOT NULL DEFAULT false
);
ALTER TABLE game_world_zone DROP CONSTRAINT IF EXISTS game_world_zone_owner_check;
ALTER TABLE game_world_zone ADD CONSTRAINT game_world_zone_owner_check CHECK (num_nonnulls(owner_member_id, owner_creature_id) <= 1);
ALTER TABLE game_world_zone DROP CONSTRAINT IF EXISTS game_world_zone_duration_check;
ALTER TABLE game_world_zone ADD CONSTRAINT game_world_zone_duration_check CHECK (duration_seconds > 0);
CREATE INDEX IF NOT EXISTS game_world_zone_world_idx ON game_world_zone (world_id);
CREATE INDEX IF NOT EXISTS game_world_zone_member_idx ON game_world_zone (owner_member_id);
CREATE INDEX IF NOT EXISTS game_world_zone_creature_idx ON game_world_zone (owner_creature_id);
CREATE INDEX IF NOT EXISTS game_world_zone_anchor_idx ON game_world_zone (anchor_actor_id);
CREATE INDEX IF NOT EXISTS game_world_zone_roll_idx ON game_world_zone (roll_key);

-- Вид шкоди, дія чи форма, які чаклун обрав для тривалого закляття на собі.
ALTER TABLE pers_effect ADD COLUMN IF NOT EXISTS spell_choice varchar(40);

COMMIT;
