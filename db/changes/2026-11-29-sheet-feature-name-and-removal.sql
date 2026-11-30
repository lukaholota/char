-- Лист персонажа: власна назва здібності (NAME:<kind>), здібність, прибрана з листа (HIDE:FEATURE),
-- і видалена гравцем копія навички чи здібності кампанії (HIDE:CAMP_SKILL / HIDE:CAMP_FEAT, ref_id — шаблон),
-- щоб синхронізація кампанії не повертала її. Нові колонки не потрібні — лише ширший перелік kind.
BEGIN;

ALTER TABLE pers_feature_description DROP CONSTRAINT pers_feature_description_kind_check;
ALTER TABLE pers_feature_description ADD CONSTRAINT pers_feature_description_kind_check CHECK (
  kind IN ('FEATURE', 'FEAT', 'INFUSION', 'NAME:FEATURE', 'NAME:FEAT', 'NAME:INFUSION', 'HIDE:FEATURE', 'HIDE:CAMP_SKILL', 'HIDE:CAMP_FEAT')
);

COMMIT;
