-- O55 — передісторії з Dungeons of Drakkenheim (Ghostfire Gaming), лише 2014.
-- Лише нові значення enum: нічого не видаляє й не змінює наявні рядки.

ALTER TYPE public."Source" ADD VALUE IF NOT EXISTS 'DODK';

ALTER TYPE public."BackgroundCategory" ADD VALUE IF NOT EXISTS 'CONTINENTAL_NOBILITY';
ALTER TYPE public."BackgroundCategory" ADD VALUE IF NOT EXISTS 'DEVOTED_MISSIONARY';
ALTER TYPE public."BackgroundCategory" ADD VALUE IF NOT EXISTS 'MAGEBORN';
ALTER TYPE public."BackgroundCategory" ADD VALUE IF NOT EXISTS 'SURVIVOR';
ALTER TYPE public."BackgroundCategory" ADD VALUE IF NOT EXISTS 'TREASURE_SEEKER';
