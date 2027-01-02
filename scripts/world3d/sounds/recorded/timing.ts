/// bun scripts/world3d/sounds/recorded/timing.ts
import { mkdirSync, writeFileSync } from "node:fs";

import { CLIPS, CLIPS_FILE } from "@/components/games/world3d/sound/sound-catalog";
import { listCastSounds, type CastShow } from "@/rules/cast-show";
import { repeatShots, scheduleEffect } from "@/rules/world3d/spells/effect-timing";
import { findSpellPresentation } from "@/rules/world3d/spells/spell-presentations";
import families from "./families.json";
import recipes from "./recipes.json";

const METERS = 9;
const DARTS = 3;

function listEvents(key: string) {
  const presentation = findSpellPresentation("RULES_2014", key)!;
  const schedule = scheduleEffect(presentation, repeatShots(presentation, DARTS, [METERS]));
  const marks = schedule.impacts.map((impactAt) => ({ key: "target", x: METERS, y: 0, radius: 1, outcome: "hit", isHurt: true, impactAt }));
  const show = { presentation, schedule, source: { key: "caster", x: 0, y: 0, radius: 1 }, aim: { x: METERS, y: 0 }, field: null, marks, seed: 1 } as unknown as CastShow;
  const seen: Record<string, number> = {};
  const current = listCastSounds(show).map(({ name, gain, delayMs }) => {
    const takes = CLIPS[name];
    const take = (seen[name] = (seen[name] ?? -1) + 1) % takes.length;
    return { start: takes[take][0], seconds: takes[take][1], gain, delayMs };
  });
  return { ...schedule, current };
}

mkdirSync(".shots/sound-proto", { recursive: true });
writeFileSync(".shots/sound-proto/timing.json", JSON.stringify({ sprite: `public/world3d/sounds/${CLIPS_FILE}`, spells: Object.fromEntries(Object.keys({ ...recipes, ...families.spells }).map((key) => [key, listEvents(key)])) }, null, 1));
