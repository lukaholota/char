-- O54 — Аптекар (Apothecary, Sebastian Crowe's Guide to Drakkenheim) в обох редакціях.
-- Лише нові значення enum: нічого не видаляє й не змінює наявні рядки.
-- Застосовує власник до робочої бази; клон — scripts/apply-db-change.sh.
-- REANIMATOR уже зайнятий підкласом винахідника, тож практики мають префікс APOTHECARY_.

ALTER TYPE public."Classes" ADD VALUE IF NOT EXISTS 'APOTHECARY_2014';
ALTER TYPE public."Classes" ADD VALUE IF NOT EXISTS 'APOTHECARY_2024';

ALTER TYPE public."Subclasses" ADD VALUE IF NOT EXISTS 'APOTHECARY_ALIENIST';
ALTER TYPE public."Subclasses" ADD VALUE IF NOT EXISTS 'APOTHECARY_CHEMIST';
ALTER TYPE public."Subclasses" ADD VALUE IF NOT EXISTS 'APOTHECARY_EXORCIST';
ALTER TYPE public."Subclasses" ADD VALUE IF NOT EXISTS 'APOTHECARY_MUTAGENIST';
ALTER TYPE public."Subclasses" ADD VALUE IF NOT EXISTS 'APOTHECARY_PATHOGENIST';
ALTER TYPE public."Subclasses" ADD VALUE IF NOT EXISTS 'APOTHECARY_REANIMATOR';

-- Джерело 54 заклинань книги (spell.source, spell_classes.source).
ALTER TYPE public."Source" ADD VALUE IF NOT EXISTS 'SCGTD';
