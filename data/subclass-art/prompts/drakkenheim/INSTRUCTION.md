# Як генерувати: drakkenheim

## Що кинути в ChatGPT

Прикріпи файл `all-prompts.txt` (21 промптів) і надішли першим повідомленням оцей текст:

---

У прикріпленому файлі 21 пронумерованих блоків. Кожен блок — готовий промпт для генерації
ОДНОГО окремого зображення, у якому вже все підставлено. Працюй автономно, без моєї участі, поки не
дійдеш до кінця списку.

Правила:
1. Генеруй по одному зображенню на повідомлення, суворо в порядку нумерації.
2. Кожне зображення — окремий кадр на весь екран, 16:9 (1672×941, якщо інструмент дає вибір; інакше
   найширший горизонтальний формат). НЕ роби колаж, сітку, галерею, контактний аркуш, розкадрування,
   диптих чи типтих і не клади кілька блоків в один кадр.
3. На зображенні не має бути жодного тексту: ні літер, ні цифр, ні підписів, ні назви файлу, ні
   водяних знаків, ні рамки чи полів.
4. Текст промпта бери з блока дослівно. Нічого не додавай, не скорочуй і не «покращуй».
5. Перед кожним зображенням напиши одним рядком «номер/усього імʼя-файлу» (наприклад `3/21 apothecary-exorcist`) — більше нічого.
6. Не питай підтвердження, чи продовжувати, не роби пауз і не підсумовуй. Зупиняйся лише після
   останнього блока.
7. Якщо зображення заблоковане фільтром безпеки, не зупиняйся: ОДИН раз повтори той самий блок, зробивши
   сцену спокійнішою — без будь-якої шкоди чи загрози людям і без зброї поруч із ними, але лишивши
   композицію, ракурс і колір. Якщо знову заблоковано — напиши `SKIPPED: імʼя-файлу` і йди до наступного блока.
8. Після останнього блока виведи одним рядком усі SKIPPED, якщо вони були.
9. Якщо обірвешся — я скажу номер, з якого продовжити.

Почни з блока 1.

---

## Якщо сесія не тягне весь файл

Поруч лежать ті самі промпти, порізані на 2 партій по 20 — `batch-01.txt` … Тоді
прикріплюй партію замість `all-prompts.txt`, текст першого повідомлення той самий. Нумерація в партіях
наскрізна, тож «продовжуй з номера N» працює й там.

## Що робити з результатом

Збережи кожне зображення під іменем із рядка над ним, усі в одну теку і скинь її в Завантаження — далі я
сконвертую у webp, розкладу по теках і підключу. Для підкласів одна картинка обслуговує обидві
редакції (відповідність нижче); портрети готових персонажів ідуть у `public/images/presets/`.

## Якщо ChatGPT зробив колаж або поставив текст

Відповідай: «Це колаж. Згенеруй тільки блок N: одне зображення на весь кадр 16:9, без тексту».
Не переробляй картинку руками.

## Якщо зображення не вийшло або SKIPPED

Правиться сюжет у `data/subclass-art/` (файл класу або `portraits.json`, один запис), далі
`bunx tsx scripts/build-subclass-art-prompts.ts drakkenheim apothecary barbarian bard cleric druid fighter monk paladin ranger rogue sorcerer warlock wizard` — і промпти перезберуться.

## Відповідність

| № | Файл | Що покриває |
|---|---|---|
| 1 | `apothecary-alienist.png` | APOTHECARY_ALIENIST |
| 2 | `apothecary-chemist.png` | APOTHECARY_CHEMIST |
| 3 | `apothecary-exorcist.png` | APOTHECARY_EXORCIST |
| 4 | `apothecary-mutagenist.png` | APOTHECARY_MUTAGENIST |
| 5 | `apothecary-pathogenist.png` | APOTHECARY_PATHOGENIST |
| 6 | `apothecary-reanimator.png` | APOTHECARY_REANIMATOR |
| 7 | `barbarian-old-gods.png` | PATH_OF_THE_OLD_GODS |
| 8 | `barbarian-haze-rager.png` | PATH_OF_THE_HAZE_RAGER |
| 9 | `bard-doomsayers.png` | COLLEGE_OF_DOOMSAYERS |
| 10 | `cleric-shadow.png` | SHADOW_DOMAIN |
| 11 | `druid-contamination.png` | CIRCLE_OF_CONTAMINATION |
| 12 | `fighter-commander.png` | COMMANDER |
| 13 | `monk-serpent.png` | WAY_OF_THE_SERPENT |
| 14 | `monk-arcane-hand.png` | WAY_OF_THE_ARCANE_HAND |
| 15 | `paladin-hexes.png` | OATH_OF_HEXES |
| 16 | `ranger-urban.png` | URBAN_RANGER |
| 17 | `rogue-smuggler.png` | SMUGGLER |
| 18 | `sorcerer-delerium-soul.png` | DELERIUM_SOUL |
| 19 | `warlock-cosmic.png` | COSMIC_PATRON |
| 20 | `warlock-flesh.png` | FLESH_PATRON |
| 21 | `wizard-malfeasant.png` | MALFEASANT |
