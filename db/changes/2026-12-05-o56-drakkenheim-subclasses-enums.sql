-- O56 — підкласи Драккенгайму для звичайних класів (Sebastian Crowe's Guide to Drakkenheim).
-- Лише нові значення enum: нічого не видаляє й не змінює наявні рядки.
-- Застосовує власник до робочої бази; клон — scripts/apply-db-change.sh.
-- Джерело заклинань Dungeons of Drakkenheim (DODK) уже є в enum Source.

ALTER TYPE public."Subclasses" ADD VALUE IF NOT EXISTS 'CIRCLE_OF_CONTAMINATION';
ALTER TYPE public."Subclasses" ADD VALUE IF NOT EXISTS 'COLLEGE_OF_DOOMSAYERS';
ALTER TYPE public."Subclasses" ADD VALUE IF NOT EXISTS 'COMMANDER';
ALTER TYPE public."Subclasses" ADD VALUE IF NOT EXISTS 'COSMIC_PATRON';
ALTER TYPE public."Subclasses" ADD VALUE IF NOT EXISTS 'DELERIUM_SOUL';
ALTER TYPE public."Subclasses" ADD VALUE IF NOT EXISTS 'FLESH_PATRON';
ALTER TYPE public."Subclasses" ADD VALUE IF NOT EXISTS 'MALFEASANT';
ALTER TYPE public."Subclasses" ADD VALUE IF NOT EXISTS 'OATH_OF_HEXES';
ALTER TYPE public."Subclasses" ADD VALUE IF NOT EXISTS 'PATH_OF_THE_HAZE_RAGER';
ALTER TYPE public."Subclasses" ADD VALUE IF NOT EXISTS 'PATH_OF_THE_OLD_GODS';
ALTER TYPE public."Subclasses" ADD VALUE IF NOT EXISTS 'SHADOW_DOMAIN';
ALTER TYPE public."Subclasses" ADD VALUE IF NOT EXISTS 'SMUGGLER';
ALTER TYPE public."Subclasses" ADD VALUE IF NOT EXISTS 'URBAN_RANGER';
ALTER TYPE public."Subclasses" ADD VALUE IF NOT EXISTS 'WAY_OF_THE_ARCANE_HAND';
ALTER TYPE public."Subclasses" ADD VALUE IF NOT EXISTS 'WAY_OF_THE_SERPENT';
