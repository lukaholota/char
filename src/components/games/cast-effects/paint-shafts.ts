import type { Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import type { LightForm } from "@/rules/world3d/spells/effect-steps";
import { LIFT } from "./draw-solid";
import { drawGlow, drawShade, findSprite, mix, smooth, stampSprite, tracePath } from "./effect-brushes";
import { drawBeam } from "./light-shapes";
import type { Cloud, CloudDrawer } from "./paint-clouds";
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

const SHEETS = 5, SHEET_CLOTS = 9;
const DROPS = 46, DROP_MS = 620;
/// Полотнища світла крутяться довкола темнішого ока, крізь них навскіс сиплеться сяйний дощ.
const drawStorm: CloudDrawer = (ctx, ms, { step: { lasts, opensMs }, field, palette, density, isOver }) => {
  const { centre } = field, reach = field.meters / (field.shape === "circle" ? 1 : 2), opened = easeOut(ms / opensMs), shown = Math.min(1, density * 1.25) * smooth(0, opensMs * 0.6, ms) * smooth(lasts, lasts * 0.72, ms), hot = listHotColors(palette), veil = [palette.dark, palette.edge, palette.body];
  if (!isOver) {
    drawShade(ctx, centre, reach * 2.5, palette.dark, 0.62 * shown);
    drawGlow(ctx, centre, reach * 2.3 * opened, palette.edge, 0.4 * shown);
  }
  for (let sheet = 0; sheet < SHEETS; sheet++) {
    const { late, big } = SEATS[sheet + 30], ring = mix(0.34, 0.92, (sheet + late * 0.5) / SHEETS), start = sheet * 2.4 + ms / 1000 * mix(1.9, 0.95, ring), long = mix(2.1, 1.1, ring) * big;
    for (let clot = 0; clot < SHEET_CLOTS; clot++) {
      if (isOver && (clot + sheet) % 3) continue;
      const share = (clot + 0.5) / SHEET_CLOTS, turn = start - share * long, far = reach * opened * (ring + share * 0.1), tapers = Math.sin(Math.PI * share ** 0.7), flicker = 0.7 + 0.3 * Math.sin(ms / 170 + sheet * 2 + clot);
      const spot = { x: centre.x + Math.cos(turn) * far, y: centre.y + Math.sin(turn) * far, angle: turn + Math.PI / 2 + 0.18 };
      stampSprite(ctx, findSprite("mist", clot + sheet, veil), { ...spot, size: reach * 0.62 * (0.6 + tapers * 0.5), stretch: 0.5, alpha: 0.6 * tapers * shown });
      stampSprite(ctx, findSprite("tongue", clot + sheet, hot), { ...spot, size: reach * 0.5 * (0.6 + tapers * 0.6), stretch: 0.42, alpha: 0.75 * tapers * flicker * shown, isGlow: true });
    }
  }
  drawRain(ctx, ms, { centre, reach: reach * opened }, palette, shown * (isOver ? 1 : 0.7), isOver);
};

function drawRain(ctx: CanvasRenderingContext2D, ms: number, { centre, reach }: { centre: Spot; reach: number }, palette: Cloud["palette"], shown: number, isOver: boolean): void {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  for (let drop = 0; drop < DROPS; drop++) {
    const { turn, far, late, big } = SEATS[drop], beat = ms / DROP_MS / big + late, fall = beat % 1, moved = turn + Math.floor(beat) * 2.1;
    const foot = { x: centre.x + Math.cos(moved) * far * reach * 0.94, y: centre.y + Math.sin(moved) * far * reach * 0.94 }, up = (1 - Math.min(1, fall / 0.72)) * 2.1, tail = up + 0.45 * big;
    if (fall < 0.72 && isOver) {
      ctx.globalAlpha = 0.85 * shown * smooth(0, 0.2, fall);
      ctx.strokeStyle = palette.core;
      ctx.lineWidth = widenThin(ctx, 0.035, 1.3);
      ctx.beginPath();
      tracePath(ctx, [{ x: foot.x + up * 0.24, y: foot.y - up }, { x: foot.x + tail * 0.24, y: foot.y - tail }]);
      ctx.stroke();
    } else if (fall >= 0.72 && !isOver) drawGlow(ctx, foot, 0.5 * big, palette.core, 0.8 * smooth(1, 0.72, fall) * shown);
  }
  ctx.restore();
}

/// Смуга світла з долоні лишає жетони під собою видними, тож над ними вона прозоріша.
const drawRayFromPalm: CloudDrawer = (ctx, ms, { step: { opensMs, lasts, tall = 18 }, anchor, field, palette, density, isOver, towards }) => {
  const pulse = 0.85 + 0.15 * Math.sin(ms / 130);
  if (!isOver) drawGlow(ctx, anchor, field.meters * 3.4, palette.body, 0.6 * fadeInOut(ms, lasts, opensMs, 400));
  drawBeam(ctx, ms, { origin: anchor, angle: towards, meters: tall, width: field.meters * 1.7 }, { opensMs, lasts }, palette, (isOver ? 0.45 : 0.9) * pulse * Math.min(1, density * 1.4));
};

const SHAFTS: Record<LightForm, CloudDrawer> = { beam: drawSunbeam, triad: drawTriad, well: drawWell, storm: drawStorm, ray: drawRayFromPalm };
export const drawShaft: CloudDrawer = (ctx, ms, cloud) => SHAFTS[(cloud.step.form ?? "beam") as LightForm](ctx, ms, cloud);
