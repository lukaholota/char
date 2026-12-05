-- #640: хоумбрю пам'ятає, з якої кампанії чи книги воно взяте, щоб у каталозі фільтрувати за цим джерелом.
-- NULL — автор джерела не вказав.
BEGIN;
SET LOCAL lock_timeout = '3s';

ALTER TABLE homebrew_entry
  ADD COLUMN source_name varchar(120);

COMMIT;
