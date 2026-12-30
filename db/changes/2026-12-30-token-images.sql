-- Кілька токенів і портрет на істоту. Лише додає: стовпець героя й таблицю наборів істот.
-- Застосувати ДО деплою коду: без них кімната не відкриється.
BEGIN;

ALTER TABLE game_session_member ADD COLUMN IF NOT EXISTS token_images jsonb;

CREATE TABLE IF NOT EXISTS game_creature_token_images (
  game_session_id integer NOT NULL REFERENCES game_session (game_session_id) ON DELETE CASCADE,
  creature_key varchar(120) NOT NULL,
  ruleset "Ruleset" NOT NULL,
  custom_name varchar(40) NOT NULL DEFAULT '',
  images jsonb NOT NULL,
  PRIMARY KEY (game_session_id, creature_key, ruleset, custom_name)
);

COMMIT;
