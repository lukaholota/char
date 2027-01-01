import type { CastShow, Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { BODY_SHAPES, roughen } from "./beast-molds";
import type { BodyPose } from "./carving";
import { LIFT } from "./draw-solid";
import { drawFire, drawGlow, findSprite, mix, mixColors, smooth, stampSprite, type EffectPalette } from "./effect-brushes";
import { moldFigure, thinMold } from "./molded";
import { AIM_KEY, findAnchors, findBodyScale, type Anchor, type PaintLayer, type StepOf, type StepPainter } from "./painting";
import { drawWorm } from "./paint-worm";
import { drawShard, SHARD_PALETTES } from "./shards";

type BodyStep = StepOf<"body">;
type BodyMatter = BodyStep["matter"];
interface Body { step: BodyStep; isCreature: boolean; palette: EffectPalette; spot: Spot; size: number; heading: number; lean: number; layer: PaintLayer; height: number; pieces: Piece[]; seed: number }

/// Мапа дивиться згори на ціле тіло, тож постать стоїть трохи більшою, ніж міряна з ока глядача.
const AIM_SCALE = 1.2;
const CREATURE_AIM_SCALE = 1.4;
const FADES_MS = 900;
const FADES_SHARE = 0.3;

/// Істота чи частина тіла, видима згори: збирається зі своєї речовини, живе й тане нею ж; на шматки колеться лише камʼяне.
export const paintBodies: StepPainter<"body"> = (given, show, seed) => findAnchors(given, show).map((anchor) => {
  const step = { ...given, ...given.herd?.[anchor.index % given.herd.length] };
  const body = placeBody(step, anchor, show, seed + anchor.index * 31), closesAt = step.lasts - Math.min(FADES_MS, step.lasts * FADES_SHARE), isBreaking = isStony(step.matter);
  if (step.form === "worm") return { layer: body.layer, startsAt: anchor.startsAt, lasts: step.lasts, paint: (ctx, ms) => drawWorm(ctx, { ...body, anchor, opensMs: step.opensMs, lasts: step.lasts, colors: listMatterColors(step.matter, body.palette), carve: (mold) => BODY_SHAPES.worm.carve(mold, { stir: 0, open: 1 }) }, ms) };
  return {
    layer: body.layer, startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const loose = Math.max(1 - smooth(0, step.opensMs, ms), smooth(closesAt, step.lasts, ms)), pose = findPose(step, step.form === "eye" ? ms : Math.min(ms, closesAt)), spot = lunge(body, ms);
      const whole = moldBody(body, pose), mold = isBreaking ? whole : thinMold(whole, loose), size = body.size * mix(1, 0.72, 1 - smooth(0, step.opensMs, ms));
      castShadow(ctx, mold, { ...spot, size }, body, 1 - loose);
      if (step.glow) drawGlow(ctx, spot, size * 1.25, body.palette.body, 0.42 * step.glow * (1 - loose * 0.4));
      drawMatter(ctx, body, spot, ms, loose, smooth(0, step.opensMs * 0.3, ms) * smooth(step.lasts, mix(step.lasts, closesAt, 0.45), ms));
      if (body.isCreature) drawContour(ctx, mold, { ...spot, size, angle: body.lean }, CONTOURS[step.matter] * (GRIM.includes(step.form) ? 0.45 : 1) * smooth(isBreaking ? 0.5 : 0.3, 0, loose));
      if (step.matter === "plates") heatJoints(ctx, body, spot, size, ms, 1 - loose);
      drawPieces(ctx, mold, body.pieces, { ...spot, size, angle: body.lean }, isBreaking ? smooth(step.opensMs, step.opensMs * 0.5, ms) * loose + smooth(closesAt, step.lasts, ms) : 0);
      if (step.matter === "fire") burnBody(ctx, body, spot, size, ms, 1 - loose);
      if (step.form === "eye") drawEyeball(ctx, body, spot, size, pose.open, ms, 1 - loose);
      else lightEyes(ctx, body, spot, size, 1 - loose);
    },
  };
});

/// Руки, крила, око й меч — частини закляття; решта — цілі істоти, яких мапа не сміє сховати.
const LIMBS: readonly BodyStep["form"][] = ["palm", "fist", "grasp", "claw", "jaw", "eye", "wings", "sword", "worm", "bird"];
const isStony = (matter: BodyMatter) => matter === "stone" || matter === "plates";

/// Що обіймає фігуру, мусить виступати з-під неї: ширина в її радіусах.
const LEAST_RADII = { grasp: 3.7, claw: 3.5, jaw: 3.5, wings: 4.6 } as const;
/// Дріада згори — ціла крона: з відстанями тривимірної сцени кілька зливалися б в один кущ.
const CROWN_SPREAD = 2;
/// Зграя ділить зліпки: кожна звірина довертає спільний зліпок щонайбільше на пів цього кута.
const HERD_TURN = Math.PI / 4;
/// Як високо над серединою фігури лежить те, що зависло над головою, — у радіусах фігури на метр висоти.
const RISE_ON_BODY = 0.78;

function placeBody(step: BodyStep, anchor: Anchor, { presentation: { palette }, towards }: CastShow, seed: number): Body {
  const { form, tall, rise, aside = 0, ahead = 0, turn = 0 } = step, isAimed = anchor.key === AIM_KEY, isCreature = !LIMBS.includes(form), spread = form === "dryad" ? CROWN_SPREAD : 1, scale = isAimed ? (isCreature ? CREATURE_AIM_SCALE : AIM_SCALE) : findBodyScale(anchor);
  const least = !isAimed && form in LEAST_RADII ? anchor.radius * LEAST_RADII[form as keyof typeof LEAST_RADII] : 0, isAround = least > 0 && !isFlyingBeside(step);
  const spot = isAround ? { x: anchor.x, y: anchor.y } : { x: anchor.x + aside * spread * scale, y: anchor.y + ahead * spread * scale - (isAimed ? rise * LIFT * scale : rise * RISE_ON_BODY * anchor.radius) };
  const isBeside = !isAimed && Math.hypot(spot.x - anchor.x, spot.y - anchor.y) > 0.2;
  const heading = form === "eye" || form === "jaw" ? 0 : form === "wings" ? -Math.PI / 2 : form === "sword" || form === "claw" ? Math.PI / 2 : form === "tentacles" ? (Math.round(turn) % 2) * Math.PI * 0.8 : isBeside ? Math.atan2(anchor.y - spot.y, anchor.x - spot.x) : towards + turn;
  return { step, isCreature, palette, spot, heading, lean: form === "grasp" || form === "claw" || form === "snake" ? heading : isCreature ? heading - Math.round(heading / HERD_TURN) * HERD_TURN : 0, seed, size: Math.max(isAround ? least : least * BESIDE_SHARE, tall * BODY_SHAPES[form].span * scale), layer: findLayer(step, isAimed), height: tall * (isCreature ? 0.42 : 0.22) + rise * 0.5, pieces: cutPieces(seed) };
}

/// Крила збоку від фігури — це пташка-вісник, а не крила за спиною: вона летить поруч і над жетоном.
const isFlyingBeside = ({ form, aside }: BodyStep) => form === "wings" && Boolean(aside);
const BESIDE_SHARE = 0.65;

/// Звір і крила стоять під фігурами; що хапає чи дивиться — над ними.
function findLayer(step: BodyStep, isAimed: boolean): PaintLayer {
  const { form } = step;
  if (isFlyingBeside(step)) return "top";
  if (form === "grasp" || form === "claw" || form === "jaw" || form === "eye" || form === "palm" || form === "fist" || form === "sword" || form === "worm" || form === "bird") return isAimed ? "air" : "top";
  return "ground";
}

/// Меч стоїть сторчма, тож середина його зображення вища за вістря на пів клинка.
const BLADE_REACH = 0.47;
const FALLS_FROM = 1.1;
const findPoint = ({ spot, size }: Body): Spot => ({ x: spot.x, y: spot.y + size * BLADE_REACH });

const SNAP_S = 0.16;
/// Коли після появи хапає, клацає чи кидається вперед.
const STRIKES_AFTER_S = 0.12;

function findPose({ form, opensMs, lasts }: BodyStep, ms: number): BodyPose {
  const now = ms / 1000, opens = opensMs / 1000, strikes = opens + STRIKES_AFTER_S, struck = smooth(strikes, strikes + SNAP_S, now), sway = Math.sin(now * 2.7);
  if (form === "palm") return { stir: sway * 0.4, open: smooth(opens * 0.72, opens * 0.72 + 0.45, now) };
  if (form === "fist") return { stir: sway * 0.3, open: 1 - smooth(opens * 0.7, opens * 0.7 + 0.24, now) };
  if (form === "grasp" || form === "claw") return { stir: 0, open: 1 - struck * (0.88 + 0.12 * Math.sin(now * 5)) };
  if (form === "wings") return { stir: Math.sin(now * 3.4), open: smooth(opens * 0.45, opens * 1.1, now) * (0.92 + 0.08 * Math.sin(now * 3.4)) };
  if (form === "bird") return { stir: Math.sin(now * 14), open: smooth(opens * 0.3, opens, now) * (0.86 + 0.14 * Math.sin(now * 14)) };
  if (form === "jaw") return { stir: 0, open: smooth(opens * 0.4, opens * 0.9, now) - struck + 0.35 * smooth(strikes + 0.7, strikes + 1, now) };
  if (form === "eye") return { stir: sway, open: smooth(opens * 0.75, opens * 1.05, now) * (1 - bump(opens + 1, 0.24, now)) * smooth(lasts / 1000, lasts / 1000 - 0.5, now) };
  /// Зібране з кісток чи плит стоїть цілим: дихання знову розсувало б частини.
  if (form === "skeleton" || form === "golem") return { stir: sway, open: smooth(opens * 0.2, opens * 0.85, now) };
  return { stir: sway, open: smooth(opens * 0.4, opens * 1.05, now) };
}

const bump = (from: number, long: number, now: number) => smooth(from, from + long * 0.4, now) * smooth(from + long, from + long * 0.5, now);

const LUNGE_SHARE = 0.13;
const LUNGING = ["fist", "bear", "wolf", "rat", "spider", "snake", "drake", "imp", "ogre", "skeleton", "golem", "flame", "shade"] as const;
function lunge({ step: { form, opensMs }, spot, heading, size }: Body, ms: number): Spot {
  if (form === "sword") return { x: spot.x, y: spot.y - size * (BLADE_REACH + FALLS_FROM * (1 - Math.min(1, ms / opensMs) ** 2.6)) };
  if (!LUNGING.some((known) => known === form)) return spot;
  const far = size * LUNGE_SHARE * (bump(opensMs / 1000 + 0.2, 0.75, ms / 1000) - 0.35 * bump(opensMs / 1000 - 0.05, 0.4, ms / 1000));
  return { x: spot.x + Math.cos(heading) * far, y: spot.y + Math.sin(heading) * far };
}

const STONE = ["#1c1815", "#5d554c", "#a79c8c", "#e8dfcf"];
const listMatterColors = (matter: BodyMatter, { dark, edge, body, core }: EffectPalette): string[] => ({
  hide: [dark, mixColors(dark, edge, 0.6), edge, mixColors(edge, body, 0.75), body], stone: STONE,
  smoke: [mixColors(dark, "#000000", 0.35), mixColors(dark, edge, 0.45), mixColors(edge, body, 0.35)], spirit: [edge, body, core],
  wisp: [mixColors(edge, body, 0.3), mixColors(edge, body, 0.75), mixColors(body, core, 0.6)],
  veil: [mixColors(dark, edge, 0.6), edge, mixColors(edge, body, 0.6), mixColors(body, core, 0.4)], plates: ["#120f0e", "#48423d", mixColors("#8b847b", edge, 0.14), "#ddd6c8"], fire: ["#0d0504", "#2e130b", mixColors("#6a2a12", edge, 0.3), body],
}[matter]);
/// Барви істоти беруть відтінок закляття, а світлість — власну: темна шкіра на темній землі зливалася б у пляму.
const LIGHT = "#fff1d6";
/// Ці лякають темрявою: висвітлені, вони виглядали б іграшковими.
const GRIM: readonly BodyStep["form"][] = ["tentacles", "shade"];
/// Тіло дріади деревне, а листя й волосся — барви закляття.
const BARK = "#c79f74";
const listCreatureColors = (form: BodyStep["form"], matter: BodyMatter, { core, dark, edge, body }: EffectPalette): string[] => {
  const deepest = mixColors(dark, "#050308", 0.6);
  if (GRIM.includes(form)) return [deepest, mixColors(dark, edge, 0.5), mixColors(edge, body, 0.55), mixColors(body, core, 0.45)];
  if ((form === "dryad" || form === "fey") && matter === "hide") return [deepest, mixColors(dark, edge, 0.5), liftTo(edge, 0.36), mixColors(liftTo(body, 0.5), BARK, 0.8), mixColors(liftTo(body, 0.8), BARK, 0.4)];
  return matter === "smoke" ? [deepest, edge, liftTo(body, 0.62), liftTo(body, 0.82)] : [deepest, mixColors(dark, edge, 0.7), liftTo(edge, 0.4), liftTo(body, 0.58), liftTo(body, 0.76)];
};
function liftTo(color: string, light: number): string {
  const [red, green, blue] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255), own = red * 0.3 + green * 0.59 + blue * 0.11;
  return own >= light ? color : mixColors(color, LIGHT, (light - own) / (0.95 - own));
}
const CREATURE_HEARTS: Record<BodyMatter, number> = { hide: 1, stone: 1, plates: 1, fire: 1, smoke: 1, spirit: 0.7, wisp: 0.6, veil: 0.5 };
const HEARTS: Record<BodyMatter, number> = { hide: 1, stone: 1, plates: 1, fire: 1, smoke: 0.86, spirit: 0.55, wisp: 0.48, veil: 0.45 };
const STIRS = 2;
const OPENS = 4;

/// Поза міняється східцями: кожна сходинка — готовий зліпок, тож кадр лише його ставить. `lean` довертає готовий зліпок: чотири руки з різних боків ділять один.
function moldBody({ step: { form, matter }, isCreature, palette, heading, lean }: Body, pose: BodyPose): HTMLCanvasElement {
  const shape = BODY_SHAPES[form], stir = Math.round(pose.stir * STIRS) / STIRS, open = Math.round(Math.min(1, Math.max(0, pose.open)) * OPENS) / OPENS;
  return moldFigure({
    name: `${form}${matter}${(heading - lean).toFixed(2)}:${stir}:${open}`, colors: isCreature && (matter === "hide" || matter === "smoke") ? listCreatureColors(form, matter, palette) : listMatterColors(matter, palette), heart: (isCreature ? CREATURE_HEARTS : HEARTS)[matter],
    carve: (ctx) => {
      ctx.rotate(heading - lean);
      ctx.globalCompositeOperation = "lighten";
      shape.carve(ctx, { stir, open });
      if (shape.isFurry || isStony(matter)) roughen(ctx, isStony(matter));
    },
  });
}

type Corner = readonly [across: number, down: number];
interface Piece { corners: Corner[]; tossX: number; tossY: number; spin: number; late: number }
const CUTS = 5;

/// Рвана сітка: сусідні шматки мають спільні кути, тож ціле не має швів.
function cutPieces(seed: number): Piece[] {
  const random = createRandom(seed), corners = Array.from({ length: (CUTS + 1) ** 2 }, (_, index): Corner => [index % (CUTS + 1), Math.floor(index / (CUTS + 1))].map((at) => (at === 0 || at === CUTS ? at : at + (random() - 0.5) * 0.7) / CUTS - 0.5) as unknown as Corner);
  return Array.from({ length: CUTS ** 2 }, (_, index) => {
    const [across, down] = [index % CUTS, Math.floor(index / CUTS)], at = (x: number, y: number) => corners[(down + y) * (CUTS + 1) + across + x], x = (across + 0.5) / CUTS - 0.5, y = (down + 0.5) / CUTS - 0.5, far = 0.5 + random() * 0.9;
    return { corners: [at(0, 0), at(1, 0), at(1, 1), at(0, 1)], tossX: x * far + (random() - 0.5) * 0.25, tossY: y * far + (random() - 0.5) * 0.25, spin: (random() - 0.5) * 1.6, late: random() * 0.4 };
  });
}

function drawPieces(ctx: CanvasRenderingContext2D, mold: HTMLCanvasElement, pieces: Piece[], { x, y, size, angle }: Spot & { size: number; angle: number }, loose: number): void {
  if (loose <= 0.01) return stampSprite(ctx, mold, { x, y, size, angle });
  for (const { corners, tossX, tossY, spin, late } of pieces) {
    const away = smooth(late * 0.6, 1, loose), alpha = smooth(1, 0.35 + late, loose), middle = { x: (corners[0][0] + corners[2][0]) / 2 * size, y: (corners[0][1] + corners[2][1]) / 2 * size };
    if (alpha <= 0.02) continue;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(x + middle.x + tossX * away * size, y + middle.y + tossY * away * size);
    ctx.rotate(spin * away);
    ctx.scale(1 - away * 0.35, 1 - away * 0.35);
    ctx.beginPath();
    corners.forEach(([across, down]) => ctx.lineTo(across * size - middle.x, down * size - middle.y));
    ctx.clip();
    ctx.drawImage(mold, -middle.x - size / 2, -middle.y - size / 2, size, size);
    ctx.restore();
  }
}

const shadows = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
function findShadow(mold: HTMLCanvasElement): HTMLCanvasElement {
  const known = shadows.get(mold);
  if (known) return known;
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
  canvas.width = canvas.height = mold.width;
  if (ctx) {
    ctx.drawImage(mold, 0, 0);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  shadows.set(mold, canvas);
  return canvas;
}

const contours = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
const CONTOUR_SHARE = 0.018;
/// Дух лишається світлом, тож контур у нього ледь помітний.
const CONTOURS: Record<BodyMatter, number> = { hide: 0.9, stone: 0.9, plates: 0.95, fire: 0.5, smoke: 0.85, spirit: 0.5, wisp: 0.3, veil: 0.35 };

/// Темний обвід тримає постать окремо від будь-якої землі.
function findContour(mold: HTMLCanvasElement): HTMLCanvasElement {
  const known = contours.get(mold);
  if (known) return known;
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d"), shadow = findShadow(mold), away = mold.width * CONTOUR_SHARE;
  canvas.width = canvas.height = mold.width;
  if (ctx) for (let side = 0; side < 12; side++) ctx.drawImage(shadow, Math.cos(side / 6 * Math.PI) * away, Math.sin(side / 6 * Math.PI) * away);
  contours.set(mold, canvas);
  return canvas;
}

function drawContour(ctx: CanvasRenderingContext2D, mold: HTMLCanvasElement, at: Spot & { size: number; angle: number }, alpha: number): void {
  if (alpha > 0.02) stampSprite(ctx, findContour(mold), { ...at, alpha });
}

function castShadow(ctx: CanvasRenderingContext2D, mold: HTMLCanvasElement, { x, y, size }: Spot & { size: number }, body: Body, alpha: number): void {
  if (alpha <= 0.02) return;
  const shadow = findShadow(mold);
  if (body.step.form === "sword") return shadeBlade(ctx, shadow, { x, y, size }, body, alpha);
  const { height, isCreature, lean } = body;
  ctx.save();
  ctx.globalAlpha *= (isCreature ? 0.34 : 0.2) * alpha;
  for (const grown of [1, 1.07]) stampSprite(ctx, shadow, { x: x + height * 0.5, y: y + height * 0.42, size: size * grown, angle: lean });
  ctx.restore();
}

const SHADOW_TURN = Math.PI / 2 + 0.62;
/// Тінь сторчового меча лежить на землі від вістря праворуч униз і підповзає, поки він падає.
function shadeBlade(ctx: CanvasRenderingContext2D, shadow: HTMLCanvasElement, { x, y, size }: Spot & { size: number }, body: Body, alpha: number): void {
  const point = findPoint({ ...body, spot: { x, y }, size }), floor = body.spot.y, up = Math.max(0, floor - point.y);
  ctx.save();
  ctx.globalAlpha *= 0.34 * alpha;
  ctx.translate(point.x + up * 0.68, floor + up * 0.48);
  ctx.rotate(SHADOW_TURN);
  ctx.scale(0.8, 0.8);
  ctx.drawImage(shadow, -size / 2, -size * (0.5 + BLADE_REACH), size, size);
  ctx.restore();
  const struck = 1 - smooth(0, size * 0.25, up);
  if (struck) for (const side of [-1, 1]) stampSprite(ctx, findSprite("smoke", body.seed + side, ["#3a3029", "#9a8b78"]), { x: x + side * size * 0.07, y: floor, size: size * 0.24, stretch: 0.6, angle: side * 0.4, alpha: struck * 0.45 * alpha });
}

const PUFFS = 11;
const MOTES = 16;
/// Речовина, з якої постать постає й у яку розпадається: дим, камʼяний пил зі скалками чи світні порошинки.
function drawMatter(ctx: CanvasRenderingContext2D, { step: { form, matter }, isCreature, palette, size, seed }: Body, spot: Spot, ms: number, loose: number, shown: number): void {
  const random = createRandom(seed + 5), now = ms / 1000, isSmoke = matter === "smoke" || matter === "veil" || matter === "wisp", isAiry = matter === "spirit" || matter === "veil" || matter === "wisp", tones = matter === "smoke" ? listMatterColors("smoke", palette) : isAiry ? [palette.edge, palette.body] : matter === "fire" ? ["#1c1210", "#6b4a3c"] : ["#3a3029", "#9a8b78"];
  /// Довкола готової істоти чисто, дим лишається тільки на її появу й розпад.
  const thick = shown * (isSmoke ? (isCreature ? (GRIM.includes(form) ? 0.4 : 0) + loose * 0.6 : (isAiry ? 0.16 : 0.28) + loose * 0.5) : loose * (isAiry ? 0.45 : 0.6));
  if (thick > 0.02) for (let puff = 0; puff < PUFFS; puff++) {
    const angle = puff * 2.4 + random() + now * 0.25, far = size * (0.04 + random() * 0.34) * (1 + loose * 0.35);
    stampSprite(ctx, findSprite(isAiry ? "mist" : "smoke", puff, tones), { x: spot.x + Math.cos(angle) * far, y: spot.y + Math.sin(angle) * far, size: size * (0.26 + random() * 0.38), angle: angle + now * 0.3, alpha: thick });
  }
  if (isSmoke || loose < 0.03) return;
  for (let mote = 0; mote < MOTES; mote++) {
    const angle = random() * Math.PI * 2, far = size * (0.12 + random() * 0.5) * mix(0.75, 1.15, loose), at = { x: spot.x + Math.cos(angle) * far, y: spot.y + Math.sin(angle) * far }, big = 0.6 + random();
    if (isStony(matter)) drawShard(ctx, { ...at, angle: angle + now * 2, length: size * 0.055 * big, slim: 0.45, alpha: Math.sin(loose * Math.PI) }, SHARD_PALETTES.stone(palette));
    else drawGlow(ctx, { x: at.x, y: at.y - loose * size * 0.12 * big }, size * 0.08 * big, mote % 3 ? palette.body : palette.core, 0.75 * Math.sin(loose * Math.PI));
  }
}

/// Жар між плитами: крізь щілини видно світло, що дихає.
function heatJoints(ctx: CanvasRenderingContext2D, { step: { glow }, palette, seed }: Body, { x, y }: Spot, size: number, ms: number, alpha: number): void {
  const breath = 0.8 + 0.2 * Math.sin(ms / 260), hot = [palette.edge, palette.body, palette.core];
  for (const [across, down, wide] of [[0, 0, 0.62], [-0.05, 0.16, 0.44], [0.06, -0.16, 0.46]] as const) stampSprite(ctx, findSprite("flame", seed + wide * 10, hot), { x: x + across * size, y: y + down * size, size: size * wide, angle: ms / 1900 + wide * 9, alpha: Math.min(1, 0.5 + glow * 0.6) * breath * alpha });
}

const HEARTHS = [[-0.34, -0.12, 0.2], [-0.2, 0.13, 0.26], [0.02, -0.24, 0.2], [0.03, 0.2, 0.17], [0.27, 0.27, 0.12], [0.25, -0.25, 0.13], [0.08, 0, 0.15]] as const;
/// Полумʼя росте зі спини, плечей і кулаків, а груди й морда лишаються обвугленими.
function burnBody(ctx: CanvasRenderingContext2D, { palette, heading, seed }: Body, { x, y }: Spot, size: number, ms: number, alpha: number): void {
  const [cos, sin] = [Math.cos(heading), Math.sin(heading)];
  HEARTHS.map(([along, aside, wide], index) => ({ x: x + (along * cos - aside * sin) * size, y: y + (along * sin + aside * cos) * size, size: wide * size * (0.5 + alpha * 0.5), seed: seed + index * 3 })).sort((left, right) => left.y - right.y).forEach((hearth) => drawFire(ctx, hearth, ms, palette, alpha * 0.85));
}

function lightEyes(ctx: CanvasRenderingContext2D, { step: { form, matter }, palette, heading }: Body, spot: Spot, size: number, alpha: number): void {
  if (alpha < 0.1) return;
  const [cos, sin] = [Math.cos(heading), Math.sin(heading)], color = matter === "hide" || isStony(matter) ? "#ffb84d" : palette.core;
  for (const [along, aside] of BODY_SHAPES[form].eyes) {
    const eye = { x: spot.x + (along * cos - aside * sin) * size / 2, y: spot.y + (along * sin + aside * cos) * size / 2 };
    drawGlow(ctx, eye, size * 0.075, color, alpha);
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.fillStyle = mixColors(color, "#ffffff", 0.4);
    ctx.beginPath();
    ctx.arc(eye.x, eye.y, size * 0.011, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/// Живе око під повіками: воно водить зіницею й кліпає.
function drawEyeball(ctx: CanvasRenderingContext2D, { palette }: Body, { x, y }: Spot, size: number, open: number, ms: number, alpha: number): void {
  if (open < 0.05 || alpha < 0.05) return;
  const long = size * 0.31, tall = size * 0.2 * open, look = { x: Math.sin(ms / 530) * long * 0.4, y: Math.sin(ms / 810) * size * 0.03 }, iris = size * 0.125;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(-long, 0);
  ctx.quadraticCurveTo(0, -tall * 2, long, 0);
  ctx.quadraticCurveTo(0, tall * 2, -long, 0);
  ctx.clip();
  const white = ctx.createRadialGradient(-long * 0.2, -tall * 0.4, 0, 0, 0, long);
  white.addColorStop(0, "#fbf6ea");
  white.addColorStop(0.7, "#d9c9b4");
  white.addColorStop(1, "#5e4338");
  ctx.fillStyle = white;
  ctx.fillRect(-long, -long, long * 2, long * 2);
  const ring = ctx.createRadialGradient(look.x, look.y, iris * 0.2, look.x, look.y, iris);
  ring.addColorStop(0, palette.core);
  ring.addColorStop(0.5, palette.body);
  ring.addColorStop(0.88, palette.edge);
  ring.addColorStop(1, palette.dark);
  ctx.fillStyle = ring;
  ctx.beginPath();
  ctx.arc(look.x, look.y, iris, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#07040a";
  ctx.beginPath();
  ctx.ellipse(look.x, look.y, iris * 0.24, iris * 0.72, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(look.x - iris * 0.4, look.y - iris * 0.42, iris * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(0, -tall * 1.15, long, tall * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
