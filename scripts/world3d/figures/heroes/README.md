# Герої: як зібрано

Єдиний конвеєр голови, волосся, одягу й речей у руках. Усе ліпиться кодом; стороннє — лише голова-основа й кисть
(Human Base Meshes, CC0), тіло MakeHuman (CC0) і скани тканин Poly Haven (CC0). Права й суми — у
`public/world3d/figures/manifest.json`.

## Що потрібно

| Змінна | Що це |
|---|---|
| `HERO_LAB` | робоча тека поза репозиторієм: проміжні сітки, завантажені тканини |
| `HERO_BLENDER` | Blender 5.2 (типово `blender`); потрібен для кроків `head` і `bard` |
| `HERO_HEADS` | `human_base_meshes_bundle.blend` із архіву Human Base Meshes 1.4.1 (blender.org, demo files → asset bundles), sha256 `811f43accbb31a88266d932f8f5563b2d13586fca0ba2693aad1f5fe582b3515`; лише для `head` |
| `HERO_PYTHON` | Python із `numpy`, `scipy`, `pillow`, `trimesh`, `embreex` (типово `python3`) |

Ще потрібен `bun`. Тіло (`core.bin`, `body-*.bin`, `traits.bin`, шкіра) збирає `../build.py`.

## Кроки

`./build.sh <крок>`; перший раз — у цьому порядку, далі лише те, що змінилось.

| Крок | Що робить | Скрипти |
|---|---|---|
| `body` | вихідне тіло-манекен для крою і його пакет `author.bin` | `dump-body.ts`, `bind_parts.py` |
| `head` | голова, карти, обличчя (зсуви для повзунків і видів) | `export_head`, `raster`, `form` + `sculpt`, `uvpack`, `strands`, `paint_head`, `head_morphs` |
| `cloth` | 15 шарів тканин, 1024 і 512 | `fetch_cloth`, `paint_cloth` |
| `bard` | костюм барда, лютня, рапіра | `cut_soft` + `drape`, `cut_shells`, `cut_gear`, `cut_props`, `bake_suit`, `split_bard` |
| `hair [назва…]` | зачіски, бороди, брови, вії (потрібен `bard`: пасма лягають на комір) | `hair`, `strand_pack` |
| `part <модуль> <частина…>` | частина гардероба: крій, затінення, 4 рівні деталізації, прив'язка | `outfit_*`, `features`, `dragon`, `wear` |
| `props [назва…]` | зброя й щит | `cut_weapons`, `bind_parts` |
| `manifest` | перелік файлів із сумами | `../manifest.py` |

Нова частина: функція в `outfit_<назва>.py` повертає `Part` (місце, тканини з тримачами, схована шкіра, запас
трикутників) і стоїть у `PARTS`; далі `./build.sh part outfit_<назва> <частина>` і рядок у
`src/rules/world3d/heroes/wardrobe.ts`. Нова зачіска — запис у `STYLES` файлу `hair.py`.

Модулі частин: `outfit_knight`, `outfit_ranger`, `outfit_wizard`, `outfit_cleric`, `outfit_barbarian`;
`features` — шолом, капелюх, каптур, роги, ікла, хвости; `dragon` — голова й кисті драконородженого.
