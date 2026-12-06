# O56 — підкласи Драккенгайму для звичайних класів

**Стан:** 🔄 готово на `spells_test`, чекає DDL і деплою на прод · **Створено** 2026-12-05 за запитом власника «ти казав нам ще треба підкласи? зробиш?» після O54/O55.

## Джерело

*Sebastian Crowe's Guide to Drakkenheim* (SCGtD), той самий JSON, що в [O54](../o54-apothecary/README.md):
15 підкласів для класів PHB, 95 рис. Сім заклинань зі списку Порушника — з *Dungeons of Drakkenheim* (DoDk, [O55](../o55-drakkenheim-backgrounds/README.md)).

## Обсяг

| Питання | Рішення |
|---|---|
| Редакції | 2014 — текст книги; 2024 — легасі-підкласи за [O43](../o43-legacy-subclasses-2024/README.md) і Р52 (риси нижче 3-го рівня приходять на 3-му) |
| Заклинання DoDk | Усі 11 нових, як «додати все» в O54; три спільні з SCGtD уже є |
| Таблиця Делеріумної душі | За текстом книги (1-й рівень — *feather fall*), хоч у даних 5e.tools — *faerie fire* |
| Механіка | Списки заклинань (завжди підготовлені, відомі, розширені), замовляння, володіння й експертиза, рятівні кидки, опори, КБ Плоті, лічильники використань, третинний заклинач Мудрістю (Шлях містичної руки). Решта — текстом |

## Ключові результати

| KR | Що | Стан |
|---|---|---|
| KR56.0 | Погодження термінів ([terms.md](terms.md)) | ✅ «норм, +» |
| KR56.1 | Носій `data/drakkenheim-subclasses/`, переклад 2014, DDL `db/changes/2026-12-05-o56-drakkenheim-subclasses-enums.sql` | ✅ |
| KR56.2 | Сід 2014: підкласи, риси, списки заклинань, 11 заклинань DoDk | ✅ на тесті |
| KR56.3 | Механіка: третинний заклинач Мудрістю, КБ, лічильники, володіння | ✅ на тесті |
| KR56.4 | 2024: легасі-рядки під класами 2024 | ✅ на тесті |
| KR56.5 | Каталоги, гейти, прод | 🔄 гейти зелені, крім двох нижче; прод чекає |

## Журнал

**2026-12-05.** Підкласи й заклинання засіяні на `spells_test`
(`seed:drakkenheim-subclasses:test`, `seed:legacy-subclasses-2024:test`). Що варто знати:

- `prisma/schema.prisma` поправлено руками під нові enum-и; після DDL на проді — `bun run db:pull`.
- `classes.json` і `creator-content-*.json` згенеровано зі `spells_test` і вклеєно в чинні каталоги
  лише записами O56; каталог заклинань чекає `generate:spells` з проду.
- Легасі-рядки 2024 ділять рису з 2014, тож посилання на заклинання в рисах O56 ведуть на сторінки 2014.
- Описи 2024 «Contaminated Power» і «Octarine Spray» втратили список і таблицю при збиранні — відновлено з HTML 2014.
- Носій зареєстровано в `scripts/spell-links/spell-mentions.ts`; 100 зі 102 згадок заклинань — посилання.
- Кубики заклинань DoDk — у спільному блоці `src/rules/spell-dice.ts` для обох редакцій.
- Іконки: промпти — `data/spell-icons/prompts/drakkenheim-dodk.txt`; гліфи генерує власник, далі
  `build-spell-icon.ts` і `build-spell-icon-sprite.ts`. До того падає `spell-icon-sprite`.
- `spell-source-2014-catalog` падає з O54 — зеленіє після `generate:spells` з проду.
- `test:integration`: 3 тести оновлено під O56 (Містична рука — THIRD з WIS у 2014 і легасі-2024; заклинання DoDk
  звіряє свій носій). `catalog-spell-lists-match-server-2014` чекає `generate:spells` з проду. Ще 8 файлів
  (12 тестів) падають так само на чистому HEAD — до O56 стосунку не мають.

**2026-12-06.** DDL O54 і O56 накладено на робочу базу за дорученням власника («накладай»): 24 нові значення enum, сайт відповідає 200.
Гліфи 11 заклинань DoDk зібрано (`build-spell-icon.ts` → `data/spell-icons/built/`, спрайт 603 іконки); `spell-icon-*` зелені.
Аптекар 2024 знятий з релізу до Eldritch Experiments ([O54](../o54-apothecary/README.md)); легасі-підкласи O56 у 2024 лишаються.

**2026-12-06.** Усі 11 гліфів DoDk згенеровано за `drakkenheim-dodk.txt` і збережено в
`~/Downloads/drakkenheim-dodk-icons` як PNG 1254 × 1254 на чорному тлі. Імена звірено з промптами.
Далі — `build-spell-icon.ts`, `build-spell-icon-sprite.ts` і перевірка `spell-icon-sprite`.

**2026-12-06 — арт підкласів.** Бракувало 21 картинки: 6 практик Аптекаря й 15 підкласів O56. Сюжети записано в
`data/subclass-art/apothecary.json` і в плани класів. Кожен сюжет має свою місцевість і ракурс, без шаблону й бокового профілю;
фігура не обовʼязкова. Промпти лежать у `data/subclass-art/prompts/drakkenheim/` (`build-subclass-art-prompts.ts drakkenheim <плани…>`).
У старих планах 263 записи з готовим `.webp` позначено `done`. `all` досі падає на покритті `portraits` (пресети 2014 без портрета) —
це проблема не з цієї роботи.

Усі 21 ілюстрацію згенеровано. Оригінальні PNG збережено в `~/Downloads/drakkenheim-subclass-art`.
`place-subclass-art.ts` записав WebP 1672 × 941 у `public/images/subclasses/` і додав 21 ключ до маніфесту.
`subclass-art`, `subclass-art-wiring` та `image-assets` пройшли локально (358 тестів).

**Порядок на проді:** ~~DDL O54 і O56~~ ✅ → деплой коду з enum-ами → `seed:apothecary:prod`,
`seed:drakkenheim-subclasses:prod`, `seed:legacy-subclasses-2024:prod` → `generate:spells`,
`generate:classes`, `generate:creator-content` → `db:pull`. Сід раніше деплою зламає читання Prisma на проді.
