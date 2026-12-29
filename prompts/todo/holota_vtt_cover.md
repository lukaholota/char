# Обкладинка Holota VTT (Holota VTT cover)

- **Цільові шляхи:** `/images/home/games-living-map.webp` (2:3, велика картка) і `/images/categories/games-living-map.webp` (3:4, плитка на телефоні, кроп із тієї самої картинки)
- **Сюжет:** пергаментна мапа на ігровому столі оживає і виростає в 3D-світ: водоспад, млин, маленькі герої проти дракона; над столом руки майстра та золотий d20.

## Промпт

```text
Cinematic 8k dark fantasy illustration, vertical 2:3. A game master's ancient parchment map on a carved oak table is bursting to life into a breathtaking miniature 3D world: cliffs rise out of the ink lines, a glowing turquoise waterfall pours off the edge of the parchment onto the table, an old watermill with warm lit windows, a stone bridge, tiny pine forests. On the central rock a small band of heroes — a warrior raising a sword, an elven mage with a blazing violet spell, a horned tiefling rogue — faces a magnificent dragon that coils upward out of the unfolding map, wings half spread, ember light in its throat. A large golden d20 hangs in mid-air above them like a second sun, casting warm light and drifting golden sparks. At the top edge, the game master's hands in shadow reach over the world as if conjuring it. Strong contrast of warm amber candlelight and cold violet-blue magic, volumetric light rays, floating dust, shallow depth of field, tilt-shift sense of scale, rich painterly detail, Unreal Engine 5 render, epic composition with one clear focal point.

Composition: the dragon, heroes and d20 sit in the central vertical band so the image survives a 3:4 crop; the bottom quarter stays dark and calm for a title.

No text, no letters, no logos, no UI, no modern objects, no existing game or film characters.
```

## Після генерації

Покласти обидва файли за шляхами вище й у `findHomeCoverSrc` (`src/components/home/homeCategories.ts`) спрямувати `games` на нове імʼя: стара назва `games.webp` уже в кеші браузерів. Без ШІ ця обкладинка ховається так само, як нинішня.

## Фіолетовий варіант для першого ряду

Референси в порядку подання — `/images/home/characters.webp` і `/images/home/spells.webp`.
Обидва WebP збережено після правки освітлення нижче. Для плитки взято область 1023 × 1364 від верхнього лівого кута з відступом 86 пікселів згори.

```text
Create a new original vertical 2:3 dark fantasy cover for a tabletop roleplaying game. Reference 1 (adventurers) and reference 2 (sorcerer) are the two neighboring covers. Match their low-key violet palette, soft lost edges, restrained detail and deep shadows. Aim especially for the cinematic realism of reference 2, with the painterly restraint of reference 1. Do not copy their characters or magical symbols.

One quiet, uncanny moment. A live action film still, seen obliquely over the shoulder of a game master in a dark linen sleeve at a table. The shoulder is a soft black shape at the far left edge. A single believable human hand reaches in from upper left, relaxed fingers just above a flat, worn, hand-drawn parchment map. From the ink beneath the fingertips, a dragon's long dark head and neck are lifting into three-dimensional life, like smoke becoming solid. Its profile faces left, jaw closed, a small glint in the eye. The back of its neck and one folded wing fade into the black-violet room on the right. Its silhouette is unmistakable, large and simple. A soft pool of pale lavender light at the point where ink turns into a living creature illuminates the underside of the fingers and grazes the dragon's cheek. This is the only light source.

On the map in the middle foreground, three tiny dark adventurers seen from behind stand on a low ridge facing the dragon, one with a sword, one with a staff and one with horns. A single small, worn brass twenty-sided die resting on the paper beside them catches a faint violet reflection. The map, a few ink contours and the edge of the dark oak table give a clear sense of scale. No other props. Natural anatomy, matte materials, subtle film grain, realistic depth of field, restrained tonal range. Almost monochrome black, deep aubergine, muted indigo and luminous lavender. Large areas of shadow. The hand, dragon and figures should all fit in the central 75% of the frame for a 3:4 crop. Bottom quarter is almost black, quiet and out of focus. No text, logos, UI, ornate patterns, gold glow, fire, particles, glitter, blue neon, elaborate landscape, castles, candles, decorative motifs, glossy game art, cartoon styling or excessive microdetail.
```

## Правка освітлення

Перше зображення — фіолетовий варіант VTT, друге — знімок першого ряду з цією обкладинкою.

```text
Edit image 1, the VTT cover. Image 2 is a reference for contrast and light intensity only. Keep the exact composition and 2:3 crop of image 1, same shapes, size, positions and silhouettes of the hand, dragon, three heroes, die, parchment, wing, table and dark foreground. Make only a lighting and color grading change. The current image is washed out and too muted. Give it a dramatic, cinematic chiaroscuro with luminous, rich violet and blue-indigo light and deep near-black shadows. Create one concentrated bright lavender-white highlight in the mist directly beneath the fingertips, where they almost touch the crest of the dragon. It should be as luminous as the white-violet focal points in the neighboring cards in image 2. Let that intense light softly illuminate a wider area of mist behind the head in the upper middle of the scene, and catch the edges of the fingers and the top of the dragon's head. Sharper, brighter glint in the eye. Stronger violet backlight on the map around the three figures with crisp almost black silhouettes, a touch of warm brass sheen on the existing die. Shift the dull gray-mauve midtones to deeper, more saturated cool violet. Keep the shadowed corners and bottom quarter very dark. Preserve the restrained realistic, painterly look and the softness of the smoke. No new objects, no new effects, no spell circles, no orbs, no particles, no text, no decorations, no frames, no UI. Output just the single vertical artwork.
```
