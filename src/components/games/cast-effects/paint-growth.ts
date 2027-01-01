import { measure, type CastShow, type Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { listBlades, listPlantSpots, type PlantBlade, type PlantForm, type PlantPart } from "@/rules/world3d/spells/plant-forms";
import { drawGlow, drawShade, mix, mixColors, smooth, tracePath, type EffectPalette } from "./effect-brushes";
import { drawPalm } from "./palm";
import { easeOut, findAnchors, findBodyLayer, findBodyScale, holdFrames, widenThin, type Anchor, type StepOf, type StepPainter } from "./painting";

/// Згори стебла не видно, тож висота трохи зсуває рослину до верхнього краю мапи — туди ж, куди здіймається полумʼя.
const LIFT = 0.42;
const BENDS = 7;
const WAIT_SHARE = 0.4;
/// Квітка на долоні справжнього розміру на мапі була б цяткою.
const HELD_SCALE = 3.6;
const HELD_LEAST_PX = 46;
/// Долоню винесено за край фігури, щоб під нею не просвічував обідок.
const HELD_BEYOND = 0.4;
/// «Розкручується»: доки квітка росте, вона обертається на стільки радіан.
const UNWINDS = 3.2;
/// Насінину видно на долоні ще до першого листка.
const SEED_SCALE = 2;
const MANY_PLANTS = 24;

interface Plant extends Spot { turn: number; height: number; form: PlantForm; opened: number; glow: number }
interface Bone { x: number; z: number; up: number }

export const paintGrowth: StepPainter<"growth"> = (step, show, seed) => [...findAnchors(step, show), ...listShelteredAllies(step, show)].map((anchor) => {
  const random = createRandom(seed + anchor.index * 53), { palette, castFrom } = show.presentation, isHeld = step.radius === 0, scale = step.place === "center" ? 1 : findBodyScale(anchor), size = step.size * scale * (isHeld ? HELD_SCALE : 1.15);
  const plants = listPlantSpots(step.amount, step.radius, random, step.sown).map((spot) => ({ ...seatPlant(spot, step.radius, step.sown === "patch" || step.place === "center" ? null : anchor), height: spot.height, wait: isHeld ? 0 : spot.wait * WAIT_SHARE, turn: isHeld ? 0 : Math.atan2(spot.z, spot.x) }))
    .map((plant) => ({ ...plant, x: plant.x + anchor.x, y: plant.y + anchor.y })).toSorted((first, second) => first.y - second.y);
  const findTall = (ctx: CanvasRenderingContext2D) => isHeld ? widenThin(ctx, size, HELD_LEAST_PX) : size;
  const sprout = (ctx: CanvasRenderingContext2D, ms: number) => {
    for (const { wait, height, ...plant } of plants) {
      const opened = Math.min(1, ms / step.opensMs * (1 + wait) - wait);
      if (opened > 0) drawPlant(ctx, { ...plant, height: findTall(ctx) * height, form: step.form, opened, glow: step.glow, turn: plant.turn + (isHeld ? (easeOut(opened) - 1) * UNWINDS : 0) }, { ...palette, edge: step.petal ?? palette.edge });
    }
  };
  const draw = plants.length > MANY_PLANTS ? holdFrames(sprout, (ms) => ms >= step.opensMs) : sprout;
  return {
    layer: isHeld ? findBodyLayer(anchor) : "ground", startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const shown = smooth(step.lasts, step.lasts * 0.84, ms) * smooth(0, 120, ms), tall = findTall(ctx);
      ctx.save();
      if (isHeld) ctx.translate(Math.cos(show.towards) * tall * HELD_BEYOND, Math.sin(show.towards) * tall * HELD_BEYOND);
      if (isHeld && castFrom === "palm") drawPalm(ctx, { x: anchor.x, y: anchor.y, angle: show.towards, size: tall * 0.75 }, PALM, shown, 1);
      ctx.globalAlpha *= shown;
      draw(ctx, ms);
      ctx.restore();
    },
  };
});

/// Аура без названих цілей проростає й довкола союзників заклинача, що стоять у ній: «навколо живих силуетів».
export function listShelteredAllies({ place, from, at }: Pick<StepOf<"growth">, "place" | "from" | "at">, show: CastShow): Anchor[] {
  const { source, field, isCarried, marks, figures } = show;
  if (place !== "targets" || !isCarried || !field || !source || marks.length) return [];
  const side = findSide(source.key), [{ startsAt }] = findAnchors({ place: "source", from, at }, show);
  return figures.filter((figure) => figure.key !== source.key && findSide(figure.key) === side && measure(source, figure) <= field.meters).map((figure, index) => ({ ...figure, index: index + 1, startsAt }));
}

const findSide = (key: string) => key.slice(0, key.indexOf("-"));

/// Жива шкіра, а не світло: інакше долоня знову стає значком.
const PALM: EffectPalette = { core: "#ffe6cb", body: "#e6b48c", edge: "#b57b54", dark: "#2a1a10" };

/// Кільце сходів стоїть довкола фігури, а не під нею, хоч яка вона завбільшки.
function seatPlant({ x, z }: { x: number; z: number }, radius: number, body: Anchor | null): Spot {
  if (!body || !radius) return { x, y: z };
  const far = Math.hypot(x, z), beyond = body.radius * (1.08 + Math.max(0, far / radius - 0.72) * 0.75);
  return { x: x / far * beyond, y: z / far * beyond };
}

const WIDTHS: Record<PlantPart, (share: number) => number> = {
  stem: (share) => 1 - share * 0.45, leaf: (share) => Math.sin(Math.PI * Math.min(1, share * 0.94 + 0.06) ** 0.75), petal: (share) => Math.sin(Math.PI * Math.min(1, share * 0.88 + 0.07) ** 1.15),
  heart: (share) => Math.sqrt(Math.max(0, 1 - (share * 2 - 1) ** 2)), seed: (share) => Math.sqrt(Math.max(0, 1 - (share * 2 - 1) ** 2)),
};

function drawPlant(ctx: CanvasRenderingContext2D, plant: Plant, palette: EffectPalette): void {
  const { x, y, height, glow, opened, form } = plant, blades = listBlades(form), stem = blades.find(({ part }) => part === "stem")!;
  const stalk = bendBlade(stem, plant.turn, findOpen(stem, opened), { x: 0, z: 0, up: 0 }), risen = smooth(0, 0.6, opened);
  drawShade(ctx, { x: x + height * 0.05, y: y + height * 0.05 }, height * 0.9 * risen, palette.dark, 0.5);
  if (glow) drawGlow(ctx, { x, y: y - height * LIFT * 0.4 }, height * 1.5 * risen, palette.body, 0.3 * glow);
  const colors = findPartColors(palette, glow), thin = widenThin(ctx, height * 0.012, 0.6);
  for (const blade of blades) {
    const open = findOpen(blade, opened);
    if (open <= 0 || (blade.part === "seed" && opened > 0.5)) continue;
    const root = blade.part === "stem" || blade.part === "seed" ? { x: 0, z: 0, up: 0 } : stalk[Math.min(BENDS, Math.round(blade.root / stem.length * BENDS))];
    const isSeed = blade.part === "seed", big = isSeed ? SEED_SCALE : 1;
    if (isSeed) drawGlow(ctx, { x: x + height * 0.15, y }, height * 0.9, palette.core, 0.7 * open * smooth(0.5, 0.2, opened));
    const spine = (blade.part === "stem" ? stalk : bendBlade({ ...blade, length: blade.length * big }, plant.turn, open, root)).map((bone) => ({ x: x + bone.x * height, y: y + (bone.z - bone.up * LIFT) * height }));
    drawBlade(ctx, spine, WIDTHS[blade.part], Math.max(thin, blade.width * big * height * mix(0.35, 1, open) / 2), thin, colors[blade.part]);
  }
  if (glow) drawGlow(ctx, { x: x + stalk[BENDS].x * height, y: y + (stalk[BENDS].z - stalk[BENDS].up * LIFT) * height }, height * 0.42 * risen, palette.core, 0.6 * glow);
}

const findOpen = ({ opensAt, open }: PlantBlade, opened: number) => smooth(opensAt, opensAt + open, opened);

function bendBlade({ turn, length, tilt, curl, part }: PlantBlade, spin: number, open: number, root: Bone): Bone[] {
  const bones = [root], long = length * (part === "seed" ? 1 : open) / BENDS, angle = turn + spin;
  for (let bend = 0; bend < BENDS; bend++) {
    const lean = part === "seed" ? Math.PI / 2 : (tilt + curl * bend / BENDS) * mix(0.25, 1, open), last = bones[bend];
    bones.push({ x: last.x + Math.cos(angle) * Math.sin(lean) * long, z: last.z + Math.sin(angle) * Math.sin(lean) * long, up: last.up + Math.cos(lean) * long });
  }
  return bones;
}

interface PartColors { fill: string; lit: string; line: string }
function findPartColors({ core, body, edge, dark }: EffectPalette, glow: number): Record<PlantPart, PartColors> {
  const tint = (color: string): PartColors => ({ fill: mixColors(color, core, glow * 0.45), lit: mixColors(color, core, 0.35 + glow * 0.45), line: mixColors(color, dark, 0.5) });
  return { stem: tint(mixColors(body, dark, 0.15)), leaf: tint(body), petal: tint(edge), heart: { fill: mixColors(core, "#d9952b", 0.45), lit: core, line: dark }, seed: tint("#6b3f18") };
}

/// Листок чи пелюстка: темний обвід, тіло й освітлена половина обабіч жилки.
function drawBlade(ctx: CanvasRenderingContext2D, spine: readonly Spot[], findWidth: (share: number) => number, half: number, thin: number, { fill, lit, line }: PartColors): void {
  const sides = spine.map((spot, index) => {
    const before = spine[Math.max(0, index - 1)], next = spine[Math.min(spine.length - 1, index + 1)], long = Math.hypot(next.x - before.x, next.y - before.y) || 1, wide = half * findWidth(index / (spine.length - 1));
    return { x: -(next.y - before.y) / long * wide, y: (next.x - before.x) / long * wide };
  });
  const left = spine.map(({ x, y }, index) => ({ x: x + sides[index].x, y: y + sides[index].y })), right = spine.map(({ x, y }, index) => ({ x: x - sides[index].x, y: y - sides[index].y }));
  ctx.beginPath();
  tracePath(ctx, [...left, ...right.toReversed()]);
  ctx.closePath();
  ctx.strokeStyle = line;
  ctx.lineWidth = thin * 2;
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.beginPath();
  tracePath(ctx, [...(sides[1].y < 0 ? left : right), ...spine.toReversed()]);
  ctx.fillStyle = lit;
  ctx.fill();
}
