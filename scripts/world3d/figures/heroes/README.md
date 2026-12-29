# Герої: як зібрано

Єдиний конвеєр голови, волосся, одягу й речей у руках. Усе ліпиться кодом; стороннє — голова-основа ICT-FaceKit (MIT),
кисть Human Base Meshes (CC0), тіло MakeHuman (CC0) і скани тканин Poly Haven (CC0),
матеріал шкіри Einar (CC-BY, потрібна видима згадка). Права й суми — у
`public/world3d/figures/manifest.json`.

## Що потрібно

| Змінна | Що це |
|---|---|
| `HERO_LAB` | робоча тека поза репозиторієм: проміжні сітки, завантажені тканини |
| `HERO_BLENDER` | Blender 5.2 (типово `blender`); потрібен для кроку `bard` |
| `HERO_FACES` | тека `FaceXModel` з ICT-FaceKit (github.com/USC-ICT/ICT-FaceKit, MIT; сума архіву — у маніфесті); лише для `head` |
| `HERO_WORKERS` | скільки процесів малює карти голови (типово 6) |
| `HERO_PYTHON` | Python із `numpy`, `scipy`, `pillow`, `trimesh`, `embreex` (типово `python3`) |

Ще потрібен `bun`. Тіло (`core.bin`, `body-*.bin`, `traits.bin`, шкіра) збирає `../build.py`.

## Кроки

`./build.sh <крок>`; перший раз — у цьому порядку, далі лише те, що змінилось.

| Крок | Що робить | Скрипти |
|---|---|---|
| `body` | вихідне тіло-манекен для крою і його пакет `author.bin` | `dump-body.ts`, `bind_parts.py` |
| `head` | голова, карти, обличчя (зсуви для повзунків і видів) | `make_head`, `raster`, `form` + `sculpt`, `uvpack`, `strands`, `take_skin`, `paint_head`, `head_morphs` |
| `far-head [дерево]` | рівні 2 і 3 голови з готового рівня 0 (цього чи іншого дерева); `head` і `adopt` роблять це самі | `far_head` |
| `faces` | розрахунок десяти облич за промірами → `faces.json`; далі `head` | `design_faces` |
| `adopt <опис.json>` | голова виду або нова людина (після кроку `head` повторити) на нашій сітці → пакети, карти (`paint_head`), міміка й запис у `src/rules/world3d/heroes/head-bases.json`; формат опису — на початку скрипта | `adopt_head`, `../manifest.py` |
| `cloth` | 15 шарів тканин, 1024 і 512 | `fetch_cloth`, `paint_cloth` |
| `bard` | костюм барда, лютня, рапіра | `cut_soft` + `drape`, `cut_shells`, `cut_gear`, `cut_props`, `bake_suit`, `split_bard` |
| `hair [назва…]` | зачіски, бороди, брови, вії (потрібен `bard`: пасма лягають на комір) | `hair`, `strand_pack` |
| `part <модуль> <частина…>` | частина гардероба: крій, затінення, 4 рівні деталізації, прив'язка | `outfit_*`, `features`, `dragon`, `wear` |
| `props [назва…]` | зброя й щит | `cut_weapons`, `bind_parts` |
| `manifest` | перелік файлів із сумами | `../manifest.py` |

Нова частина: функція в `outfit_<назва>.py` повертає `Part` (місце, тканини з тримачами, схована шкіра, запас
трикутників) і стоїть у `PARTS`; далі `./build.sh part outfit_<назва> <частина>` і рядок у
`src/rules/world3d/heroes/wardrobe.ts`. Нова зачіска — запис у `STYLES` файлу `hair.py`.

Модулі частин: `outfit_knight`, `outfit_paladin`, `outfit_ranger`, `outfit_wizard`, `outfit_sorcerer`,
`outfit_warlock`, `outfit_cleric`, `outfit_druid`, `outfit_monk` (кімоно й нарукавник після прив'язки править `settle_monk`, `build.sh` кличе його сам), `outfit_barbarian`; `layers` — спільні пояси, обмотки й складки;
`features` — шолом, капелюх, каптур, роги, ікла, хвости; `dragon` — голова й кисті драконородженого;
`beasts` — голови звірів (своя голова з очима, як у драконородженого).

## Голови звірів

Форму морди вирізає `take_beast.py` (`python -I take_beast.py <model.glb> <раса>-head.npz x0 x1 y0 y1 z0 z1`),
решту — шию, повіки, роги, шерсть і маску кольору — ліпить `beasts.py`. Під час зв'язування `wear.py`
прибирає відірвані пасма за правилом із `loose_tufts.py`. Моделі згенеровано ШІ.

| Раса | Звідки форма | Права | Узято | sha256 файлу |
|---|---|---|---|---|
| табаксі | «Bengal Cat», Mint, https://mint.gg/free-3d-models/bengal-cat | CC0 1.0 | 2026-12-26 | `3e6fb95de86381d9e26b18f004f840a1f26a475c5e87afb6736d730db2d52b1e` |
| леонін | «African Lion», Mint, https://mint.gg/free-3d-models/african-lion | CC0 1.0 | 2026-12-26 | `43fdd31e52233d3b5fe735abe1cb1fdc939f2a72ee5e30a9e7055c2e35df4963` |
| мінотавр | «Minotaur Creature», Mint, https://mint.gg/free-3d-models/minotaur-creature | CC0 1.0 | 2026-12-26 | `6a35920989ce097ea5065ef4331b232468b3214cec87f47f7a90a1271ac7fdca` |
| ааракокра | «Bald Eagle», Mint, https://mint.gg/free-3d-models/bald-eagle | CC0 1.0 | 2026-12-26 | `95b859edff6a638ec3b8b33307793ced86d5889abe7fe4f2ec6489b93886f528` |
| гаренгон | «Cottontail Rabbit», Mint, https://mint.gg/free-3d-models/cottontail-rabbit | CC0 1.0 | 2026-12-26 | `a8c59008566740d56f7a4e30be1603aefd2219d2e4125fd8476f7d96339e78e3` |
| совин | «Barn Owl», Mint, https://mint.gg/free-3d-models/barn-owl | CC0 1.0 | 2026-12-26 | `d8cb600b65b0be40eb93d50de0fe4c3f68ba2460c5008db63b8e831a12863aa2` |
| кенку | «Common Raven», Mint, https://mint.gg/free-3d-models/common-raven | CC0 1.0 | 2026-12-26 | `73c3932f16a11afa17345cf584260a53a8d40c62ecf6c7671b5d016a8b3736a8` |
| черепаха: голова й панцир | «Giant Tortoise», Mint, https://mint.gg/free-3d-models/giant-tortoise | CC0 1.0 | 2026-12-26 | `d4450cec029b46e5faa4ee5f8b7c9d5689ad3f7e7b8df788f564e39698ca5d86` |
| локсодон | «Elephant Head Model», 3Dee, https://sketchfab.com/3d-models/elephant-head-model-51e00df47e7b40848b2307491657ef0c | CC BY 4.0 | 2026-12-26 | `d5c768e6e199112c2306bbef45c635c9d88dc56a8fba66aa2d2f91f3da2b276a` |
| гіфф | «Hippopotamus», SDPM Esare, https://sketchfab.com/3d-models/hippopotamus-9090d29e8c5c49ea963c91faec699482 | CC BY 4.0 | 2026-12-26 | `5e70786ce8e3d3a22e4a8010f9ca3c7609dd15a945d26d1b8385aa89b6dde849` |
| ящеролюд | «Lizard Man - Hashanass», Ian Miller, https://sketchfab.com/3d-models/lizard-man-hashanass-3f894a8e1e444b5c8345bd7616b90b6b | CC BY 4.0 | 2026-12-26 | `ab68f6dd17382bdd223bde9307366df6e962cbe933f9fe874cf7e9361a10d16c` |
| ґрунґ | «Red-eyed Tree Frog», Mint, https://mint.gg/free-3d-models/red-eyed-tree-frog | CC0 1.0 | 2026-12-26 | `daa81149af2049a5b37f8d023c7516b25079797617909ae2cb744f9be23d2f1a` |
| кентавр: кінське тіло | «Bay Horse», Mint, https://mint.gg/free-3d-models/bay-horse | CC0 1.0 | 2026-12-26 | `47cc6fa8c44b2949723bb55b2fadb984a2b3848167ce32f85b349cfd496c2335` |
| три-крін: голова | «Green Praying Mantis», Mint, https://mint.gg/free-3d-models/green-praying-mantis | CC0 1.0 | 2026-12-26 | `8d836346b55a19b73cbfb8800b65ca5425c8bf7ef9090ea69db8ffc989bfbdde` |
| хадозі | «Realsitic Monkey», TdoubleU8, https://sketchfab.com/3d-models/realsitic-monkey-50e4b1da03494429b1265fc095f2c530 | CC BY 4.0 | 2026-12-26 | `1c203182e2766324a7e4407ae7a9632a675f39be6beeae79991b0df7d9c91e5f` |
