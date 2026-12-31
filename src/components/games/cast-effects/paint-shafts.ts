import { createRandom } from "@/rules/map-effects";
import type { LightForm } from "@/rules/world3d/spells/effect-steps";
import { LIFT } from "./draw-solid";
import { drawGlow, drawShade, findSprite, mix, mixColors, smooth, stampSprite } from "./effect-brushes";
import { drawBeam } from "./light-shapes";
import type { CloudDrawer } from "./paint-clouds";
import { drawSunbeam } from "./paint-volumes";
import { easeOut, fadeInOut, listHotColors, widenThin } from "./painting";

const FULL_TURN = Math.PI * 2;
const random = createRandom(311);
const SEATS = Array.from({ length: 64 }, () => ({ turn: random() * FULL_TURN, far: Math.sqrt(random()), late: random(), big: 0.7 + random() * 0.6 }));

const PILLARS = 3;
const PILLAR_SHARE = 0.42;
const PILLAR_BEAT_MS = 520;
/// Три стовпи стають один за одним, а далі спалахують по черзі — питання за питанням.
const drawTriad: CloudDrawer = (ctx, ms, cloud) => {
  const { step, field, density } = cloud, reach = field.meters;
  for (let pillar = 0; pillar < PILLARS; pillar++) {
    const age = ms - pillar * step.opensMs, turn = -Math.PI / 2 + pillar / PILLARS * FULL_TURN;
    if (age <= 0) continue;
    const beat = ms / PILLAR_BEAT_MS - pillar, flare = Math.max(0, Math.cos((beat % PILLARS) / PILLARS * FULL_TURN)) ** 3;
    drawSunbeam(ctx, age, { ...cloud, step: { ...step, lasts: step.lasts - pillar * step.opensMs, lean: 0.1 }, puffs: [], density: density * mix(0.5, 1.5, flare), field: { ...field, centre: { x: field.centre.x + Math.cos(turn) * reach, y: field.centre.y + Math.sin(turn) * reach * 0.85 }, meters: reach * PILLAR_SHARE } });
  }
};

const WELL_TONGUES = 15;
/// Світло бʼє з землі: осяяне коло під ногами, від його краю вгору тягнуться пасма, а в них пливуть іскри.
const drawWell: CloudDrawer = (ctx, ms, { step: { lasts, opensMs, tall = 2 }, anchor, field, palette, density, isOver }) => {
  const isHeld = field.meters < anchor.radius * 0.5, reach = isHeld ? Math.max(field.meters * 1.6, 0.28) : Math.max(field.meters, anchor.radius) * 1.12, high = tall * LIFT * (isHeld ? 1.5 : 1.15), hot = listHotColors(palette);
  const risen = easeOut(ms / opensMs), shown = Math.min(1, density * 1.5) * smooth(0, opensMs * 0.5, ms) * smooth(lasts, lasts * 0.7, ms);
  if (!isOver) {
    if (!isHeld) drawShade(ctx, anchor, reach * 3.4, palette.dark, 0.5 * shown);
    drawGlow(ctx, anchor, reach * 3.2 * risen, palette.body, 0.6 * shown);
    drawGlow(ctx, anchor, reach * 2.1 * risen, palette.core, 0.5 * shown);
  }
  for (let tongue = 0; tongue < WELL_TONGUES; tongue++) {
    const { late, big } = SEATS[tongue], turn = (tongue + late * 0.6) / WELL_TONGUES * FULL_TURN, down = Math.sin(turn);
    /// Пасма позаду фігури лишаються під нею, передні ледь прикривають край.
    if (down > 0.25 !== isOver && !isHeld) continue;
    const wave = 0.65 + 0.35 * Math.sin(ms / 330 + late * 20), long = high * big * wave * risen;
    stampSprite(ctx, findSprite("tongue", tongue, hot), { x: anchor.x + Math.cos(turn) * reach * 0.92, y: anchor.y + down * reach * 0.8 - long * 0.42, size: long * 1.25, stretch: isHeld ? 0.35 : 0.42, angle: -Math.PI / 2 + Math.cos(turn) * 0.12, alpha: (isOver ? 0.5 : 0.75) * wave * shown, isGlow: true });
  }
  for (const { turn, far, late, big } of SEATS.slice(0, isHeld ? 5 : 20)) {
    const life = (ms / 1700 * big + late) % 1;
    drawGlow(ctx, { x: anchor.x + Math.cos(turn) * reach * (0.7 + far * 0.4), y: anchor.y + Math.sin(turn) * reach * 0.8 - life * high * 1.2 }, widenThin(ctx, 0.09 * big, 3.6), palette.core, 0.95 * Math.sin(Math.PI * life) * shown);
  }
};

const GRAINS = Array.from({ length: 170 }, (_, index) => ({ arm: index % 3, far: Math.sqrt((index + 0.5) / 170), loose: (random() - 0.5) * (0.5 + random()), late: random(), big: 0.6 + random() * 0.8 }));
const STORM_PUFFS = 22;
/// Буря зі світляних зерен: вони кружляють рукавами, швидше до середини, крізь повільну імлу, і гаснуть біля мʼякого краю.
const drawStorm: CloudDrawer = (ctx, ms, { step: { lasts, opensMs }, field, palette, density, isOver }) => {
  const { centre } = field, reach = field.meters / (field.shape === "circle" ? 1 : 2), opened = easeOut(ms / opensMs), shown = Math.min(1, density * 1.25) * smooth(0, opensMs * 0.6, ms) * smooth(lasts, lasts * 0.72, ms), haze = mixColors(palette.edge, palette.body, 0.55);
  if (!isOver) {
    drawShade(ctx, centre, reach * 2.4, palette.dark, 0.5 * shown);
    for (let puff = 0; puff < STORM_PUFFS; puff++) {
      const { turn, far, big, late } = SEATS[puff + 20], around = turn + ms / 1000 * mix(1.1, 0.35, far);
      stampSprite(ctx, findSprite("mist", puff, [mixColors(palette.dark, haze, 0.45), haze, palette.body]), { x: centre.x + Math.cos(around) * far * reach * 0.72 * opened, y: centre.y + Math.sin(around) * far * reach * 0.72 * opened, size: reach * big * 0.95, stretch: 0.62, angle: around + Math.PI / 2, alpha: (0.3 + 0.12 * Math.sin(ms / 400 + late * 9)) * shown });
    }
  }
  for (const [index, { arm, far, loose, late, big }] of GRAINS.entries()) {
    if (isOver && index % 3) continue;
    const turn = arm / 3 * FULL_TURN + far * 2.6 + loose + ms / 1000 * mix(3.4, 1.5, far), up = ((ms / 1500 * big + late) % 1) * 0.5, spot = { x: centre.x + Math.cos(turn) * far * reach * opened, y: centre.y + Math.sin(turn) * far * reach * opened - up };
    const flicker = 0.45 + 0.55 * Math.abs(Math.sin(ms / 260 * big + late * 20)), size = widenThin(ctx, 0.24 * big, 4.5), alpha = shown * flicker * smooth(1.02, 0.7, far) * Math.sin(Math.PI * mix(0.12, 0.95, up * 2));
    stampSprite(ctx, findSprite("glow", 0, [palette.body, palette.body]), { ...spot, size: size * 2.3, stretch: 0.42, angle: turn + Math.PI / 2, alpha: alpha * 0.6, isGlow: true });
    drawGlow(ctx, spot, size, palette.core, alpha);
  }
};

/// Смуга світла з долоні лишає жетони під собою видними, тож над ними вона прозоріша.
const drawRayFromPalm: CloudDrawer = (ctx, ms, { step: { opensMs, lasts, tall = 18 }, anchor, field, palette, density, isOver, towards }) => {
  const pulse = 0.85 + 0.15 * Math.sin(ms / 130);
  if (!isOver) drawGlow(ctx, anchor, field.meters * 3.4, palette.body, 0.6 * fadeInOut(ms, lasts, opensMs, 400));
  drawBeam(ctx, ms, { origin: anchor, angle: towards, meters: tall, width: field.meters * 1.7 }, { opensMs, lasts }, palette, (isOver ? 0.45 : 0.9) * pulse * Math.min(1, density * 1.4));
};

const SHAFTS: Record<LightForm, CloudDrawer> = { beam: drawSunbeam, triad: drawTriad, well: drawWell, storm: drawStorm, ray: drawRayFromPalm };
export const drawShaft: CloudDrawer = (ctx, ms, cloud) => SHAFTS[(cloud.step.form ?? "beam") as LightForm](ctx, ms, cloud);
