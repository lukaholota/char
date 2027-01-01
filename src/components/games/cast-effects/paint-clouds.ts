import { scatterField, turnPoint, type CastField, type Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { findFrontTime } from "@/rules/world3d/spells/effect-timing";
import { drawBeam, drawSheet } from "./light-shapes";
import type { LoneGas } from "./gas-forms";
import { LIFT } from "./draw-solid";
import { drawFire, drawGlow, drawShade, findSprite, mix, mixColors, smooth, SPRITE_VARIANTS, stampSprite, type EffectPalette } from "./effect-brushes";
import { LONE_GASES } from "./paint-lone-gases";
import { drawShaft } from "./paint-shafts";
import { drawFunnel, drawGas } from "./paint-volumes";
import { easeOut, fadeInOut, findAnchors, findBodyLayer, findStepField, listHotColors, listLobes, measureArea, type Anchor, type Painting, type StepOf, type StepPainter } from "./painting";

type CloudStep = StepOf<"cloud">;
interface Puff extends Spot { share: number; bornAt: number; size: number; turn: number; drift: number; variant: number }
export interface Cloud { step: CloudStep; field: CastField; puffs: Puff[]; palette: EffectPalette; density: number; isClosing: boolean; isAround: boolean; isWall: boolean; isSun: boolean; isOver: boolean; towards: number; anchor: Anchor }
export type CloudDrawer = (ctx: CanvasRenderingContext2D, ms: number, cloud: Cloud) => void;

const MOST_PUFFS = 96;
/// Хмара на тілі не сміє сховати фігуру.
const BODY_DENSITY = 0.6;
/// Коротший вогонь — це вибух, довший — жар усередині хмари.
const SMOULDERS_MS = 2500;

const isLoneGas = (form: CloudStep["form"]): form is LoneGas => form !== undefined && Object.hasOwn(LONE_GASES, form);

export const paintCloud: StepPainter<"cloud"> = (step, show, seed) => (isLoneGas(step.form) ? LONE_GASES[step.form] : paintZone)(step, show, seed);

const paintZone: StepPainter<"cloud"> = (step, show, seed) => findAnchors(step, show).flatMap((anchor): Painting[] => {
  const isBody = step.place !== "center";
  const isPocketed = !isBody && step.look === "fire" && step.meters !== null && step.lasts > SMOULDERS_MS && show.field?.shape === "circle" && step.meters < show.field.meters / 2;
  const field = findStepField(isPocketed ? null : step.meters, anchor, show, isBody);
  /// Крок крізь туман: пара біля старого місця не розходиться, а змикається.
  const isClosing = show.presentation.recipe === "step" && step.place === "source";
  /// Вогонь на самому заклиначі — щит довкола фігури, а не спалах на обличчі.
  const isAround = step.place === "source" && step.look === "fire" && field !== show.field;
  const puffs = scatterPuffs(step, field, seed + anchor.index * 37).map((puff, index, all) => (isAround ? seatAround(puff, anchor, index / all.length) : isBody ? clearFace(puff, anchor) : puff));
  /// Сяйво на повну силу, що заливає всю місцевість, має джерело: сонце над центром.
  const isSun = step.look === "glow" && step.strength >= 1 && show.presentation.steps.some((other) => other.kind === "wash" && other.look === "light" && other.meters === null);
  const cloud: Cloud = { anchor, towards: show.towards, isOver: false, isSun, isClosing, isAround, isWall: show.isWall, step, field, puffs, palette: show.presentation.palette, density: findDensity(step.strength) };
  const layers = isBody ? [{ layer: "ground", density: 1 }, { layer: field === show.field ? "air" : findBodyLayer(anchor), density: BODY_DENSITY }] as const : [{ layer: "ground", density: 1 }, ...listVolumeTop(step.look), ...(isSun ? [{ layer: "air" as const, density: 1 }] : [])] as const;
  return layers.map(({ layer, density }) => ({ layer, startsAt: anchor.startsAt, lasts: step.lasts, paint: (ctx, ms) => (isPocketed ? drawPockets : CLOUDS[step.look])(ctx, ms, { ...cloud, density: cloud.density * density, isOver: layer !== "ground" }) }));
});

/// Обʼємне тіло стоїть і над тими, хто в ньому: верхній шар прозоріший, щоб жетони лишалися видні.
const VOLUME_TOPS: Partial<Record<CloudStep["look"], number>> = { funnel: 0.55, gas: 0.35, shaft: 0.5 };
const listVolumeTop = (look: CloudStep["look"]) => (VOLUME_TOPS[look] ? [{ layer: "air" as const, density: VOLUME_TOPS[look] }] : []);

/// `strength` — густина на метр глибини: слабкий серпанок над широкою зоною має лишатися прозорим.
const findDensity = (strength: number) => Math.min(1, 0.12 + 0.86 * Math.sqrt(strength));

/// На тілі хмара тримається краю фігури, щоб обличчя лишалося видним.
function clearFace(puff: Puff, { x, y, radius }: Spot & { radius: number }): Puff {
  const away = Math.hypot(puff.x - x, puff.y - y) || 0.01, pushed = Math.max(away, radius * 1.05);
  return { ...puff, x: x + (puff.x - x) / away * pushed, y: y + (puff.y - y) / away * pushed, size: Math.min(puff.size, radius) };
}

const seatAround = (puff: Puff, { x, y, radius }: Spot & { radius: number }, share: number): Puff => ({ ...puff, x: x + Math.cos(share * Math.PI * 2) * radius * 1.3, y: y + Math.sin(share * Math.PI * 2) * radius * 1.3, size: radius * (1 + puff.drift * 0.4), bornAt: share * 260 });

function scatterPuffs({ opensMs, look }: CloudStep, field: CastField, seed: number): Puff[] {
  const random = createRandom(seed), area = measureArea(field), isFine = look === "jet" || look === "frost", isBreath = look === "murk" && field.shape === "cone";
  /// Вузька смуга лишається смугою: клуби не товщі за неї.
  const grain = field.shape === "line" ? field.width * 0.55 : 0;
  const count = Math.round(Math.min(MOST_PUFFS, Math.max(isFine ? 22 : 9, grain ? area / grain ** 2 : area * 0.85)));
  const size = (grain || Math.sqrt(area / count)) * (isFine ? 2.3 : isBreath ? 2 : 2.7);
  return scatterField(field, count, random, size * 0.3).map((spot) => ({
    ...spot, bornAt: opensMs * findFrontTime(spot.share), size: size * (0.75 + random() * 0.55), turn: random() * Math.PI * 2, drift: random() - 0.5, variant: Math.floor(random() * 4),
  }));
}

/// Клуб вилітає з початку зони й осідає на своєму місці, а далі повільно крутиться довкола центру.
function carryPuff({ x, y, bornAt }: Puff, ms: number, { field, step }: Cloud, travelMs = 260): Spot {
  const share = easeOut((ms - bornAt + travelMs) / travelMs), start = field.origin;
  const flown = { x: mix(start.x, x, share), y: mix(start.y, y, share) };
  const spin = step.swirl * ms / 1000 * 0.55;
  if (!spin || field.shape !== "circle") return flown;
  const turned = turnPoint(flown.x - start.x, flown.y - start.y, spin);
  return { x: start.x + turned.x, y: start.y + turned.y };
}

const drawFireball: CloudDrawer = (ctx, ms, cloud) => {
  const { step: { lasts, opensMs }, field, puffs, palette, density } = cloud, hot = listHotColors(palette);
  const cooled = [palette.dark, palette.edge, palette.body], soot = [mixColors(palette.dark, "#000000", 0.35), mixColors(palette.dark, "#cbbfb2", 0.45)];
  const burnsMs = lasts * 0.52, across = field.shape === "circle" ? field.meters * 2 : field.meters;
  const opened = easeOut(ms / Math.max(1, opensMs));
  for (const lobe of listLobes(field)) drawShade(ctx, lobe, lobe.across * 1.25 * opened, palette.dark, 0.35 * lobe.share * smooth(lasts, burnsMs, ms));
  for (const puff of puffs) {
    const age = ms - puff.bornAt, coolsAt = burnsMs * (0.55 + (puff.variant + 1) * 0.12);
    if (age <= 0) continue;
    const spot = carryPuff(puff, ms, cloud);
    const smoke = smooth(coolsAt * 0.5, coolsAt * 1.3, age) * smooth(lasts - puff.bornAt, lasts * 0.5, age) * 0.5 * density;
    stampSprite(ctx, findSprite("smoke", puff.variant, soot), { x: spot.x, y: spot.y - age / 1000 * 0.35, size: puff.size * (1 + age / lasts * 0.7), angle: puff.turn + puff.drift * age / 1200, alpha: smoke });
  }
  for (const puff of puffs) {
    const age = ms - puff.bornAt, coolsAt = burnsMs * (0.55 + (puff.variant + 1) * 0.12);
    if (age <= 0 || age > coolsAt * 1.5) continue;
    const spot = carryPuff(puff, ms, cloud), cooling = smooth(coolsAt * 0.62, coolsAt * 1.1, age), size = puff.size * (0.65 + 0.5 * easeOut(age / 300)), angle = puff.turn + puff.drift * age / 300;
    const alpha = smooth(coolsAt * 1.5, coolsAt * 0.8, age) * density;
    stampSprite(ctx, findSprite("flame", puff.variant, cooled), { ...spot, size, angle, alpha: alpha * cooling });
    stampSprite(ctx, findSprite("flame", puff.variant, hot), { ...spot, size, angle, alpha: alpha * (1 - cooling) });
  }
  if (field.shape === "circle") {
    const rim = smooth(opensMs * 2.6, opensMs * 0.8, ms), wide = across / 2 * opened;
    stampSprite(ctx, findSprite("ring", 1, hot), { ...field.centre, size: across * 1.12 * opened, angle: ms / 900, alpha: rim * 0.45 });
    for (let index = 0; index < RIM_TONGUES; index++) {
      const uneven = Math.sin(index * 5.3), angle = (index + uneven * 0.3) / RIM_TONGUES * Math.PI * 2 + ms / 2600, far = wide * (0.9 + uneven * 0.07);
      stampSprite(ctx, findSprite("tongue", index % SPRITE_VARIANTS, hot), { x: field.centre.x + Math.cos(angle) * far, y: field.centre.y + Math.sin(angle) * far, size: wide * (0.62 + uneven * 0.2), stretch: 0.6, angle: angle + uneven * 0.5, alpha: rim * 0.8, isGlow: index % 2 === 0 });
    }
  }
  if (cloud.isAround) return;
  for (const lobe of listLobes(field)) drawGlow(ctx, lobe, lobe.across * 1.1 * opened, palette.body, 0.5 * lobe.share * smooth(burnsMs * 1.2, opensMs * 0.4, ms));
  drawGlow(ctx, field.origin, across * 0.55 * opened, palette.core, 0.85 * smooth(burnsMs * 0.7, 0, ms));
};

const POCKETS = 9;
/// Довгий вогонь усередині диму проблискує то тут, то там по всій хмарі, а не лежить кулею посередині.
const drawPockets: CloudDrawer = (ctx, ms, { step: { lasts }, field, puffs, palette, density }) => {
  const shown = fadeInOut(ms, lasts, 400, lasts * 0.35) * density;
  puffs.slice(0, POCKETS).forEach(({ x, y, size, variant, turn }, index) => {
    const flare = smooth(0.2, 0.8, Math.sin(ms / (260 + index * 37) + turn * 5) * 0.5 + 0.5) * shown;
    drawFire(ctx, { x, y, size: Math.min(size, field.meters * 0.5) * (0.45 + index % 3 * 0.16) * (0.75 + flare * 0.25), seed: variant + index }, ms, palette, flare);
  });
};

/// Зона горить і далі: ватри займаються одна за одною вслід за хвилею.
const drawBlaze: CloudDrawer = (ctx, ms, { step: { lasts }, puffs, palette, density }) => {
  for (const puff of [...puffs].sort((left, right) => left.y - right.y)) {
    const age = ms - puff.bornAt;
    if (age > 0) drawFire(ctx, { x: puff.x, y: puff.y, size: puff.size * 0.62, seed: puff.variant + Math.round(puff.turn * 10) }, ms, palette, fadeInOut(age, lasts - puff.bornAt, 200, 500) * density);
  }
};

const RIM_TONGUES = 19;
const JET_CYCLE_MS = 420;

/// Струмінь бʼє з початку зони весь час показу: клуби народжуються в руках і гаснуть біля краю.
const drawJet: CloudDrawer = (ctx, ms, { step: { lasts, opensMs }, field, puffs, palette, density }) => {
  if (field.shape === "line") return drawBeam(ctx, ms, field, { opensMs, lasts }, palette, density);
  const hot = listHotColors(palette), closes = smooth(lasts, lasts - 350, ms);
  for (const lobe of listLobes(field)) drawGlow(ctx, lobe, lobe.across * 1.4, palette.edge, 0.35 * lobe.share * closes * smooth(0, opensMs, ms));
  for (const puff of puffs) {
    const share = (ms / JET_CYCLE_MS + puff.turn) % 1, reach = share * Math.min(1, ms / opensMs * 1.2);
    const edge = { x: field.origin.x + (puff.x - field.origin.x) / Math.max(0.2, puff.share), y: field.origin.y + (puff.y - field.origin.y) / Math.max(0.2, puff.share) };
    const spot = { x: mix(field.origin.x, edge.x, reach), y: mix(field.origin.y, edge.y, reach) };
    const angle = Math.atan2(edge.y - field.origin.y, edge.x - field.origin.x), alpha = fadeInOut(share, 1, 0.12, 0.45) * closes * density;
    stampSprite(ctx, findSprite("flame", puff.variant, hot), { ...spot, size: puff.size * (0.35 + share), angle: puff.turn + share, alpha });
    stampSprite(ctx, findSprite("tongue", puff.variant, hot), { ...spot, size: puff.size * (0.6 + share * 1.3), stretch: 0.5, angle, alpha, isGlow: true });
  }
};

const pullTo = (goal: Spot, spot: Spot, share: number): Spot => ({ x: mix(spot.x, goal.x, share), y: mix(spot.y, goal.y, share) });

/// Клуби туману, інею й мороку: зʼявляються з хвилею, поволі крутяться й тануть кожен у свій час.
function drawVapour(ctx: CanvasRenderingContext2D, ms: number, cloud: Cloud, look: "mist" | "smoke", colors: readonly string[], strength: number): void {
  const { step: { lasts }, field, puffs, density, isClosing } = cloud, closed = isClosing ? smooth(lasts * 0.2, lasts * 0.7, ms) : 0;
  for (const puff of puffs) {
    const age = ms - puff.bornAt, life = lasts - puff.bornAt - puff.variant * lasts * 0.06;
    if (age <= 0) continue;
    stampSprite(ctx, findSprite(look, puff.variant, colors), {
      ...pullTo(field.centre, carryPuff(puff, ms, cloud, 420), closed), size: puff.size * (0.7 + 0.5 * easeOut(age / 700)) * (1 - closed * 0.6), angle: puff.turn + puff.drift * ms / 900,
      alpha: fadeInOut(age, life, Math.min(260, life * 0.2), life * 0.5) * density * (isClosing ? 1 : strength),
    });
  }
}

const drawMist: CloudDrawer = (ctx, ms, cloud) => drawVapour(ctx, ms, cloud, "mist", [cloud.palette.edge, cloud.palette.body, cloud.palette.core], 0.74);
/// Клуби диму мають освітлений бік і просвіти між собою: рівно темний круг читався діркою в мапі.
const drawMurk: CloudDrawer = (ctx, ms, cloud) => {
  const { palette, field, step, puffs, density } = cloud, lit = [mixColors(palette.edge, "#6a5f58", 0.5), mixColors(palette.edge, palette.body, 0.5), mixColors(palette.body, palette.core, 0.35)];
  /// Подих рветься на освітлені клуби: суцільний конус читався пласкою плямою. Ледь помітний серпанок не густішає до білої завіси.
  const isBreath = field.shape === "cone", thickness = Math.min(1, step.strength * 10) ** 2;
  for (const lobe of listLobes(field)) drawShade(ctx, lobe, lobe.across * 1.1, palette.dark, (isBreath ? 0.14 : 0.36) * lobe.share * fadeInOut(ms, step.lasts, step.opensMs, step.lasts * 0.4) * density * thickness);
  const smoke = [palette.dark, mixColors(palette.dark, palette.edge, 0.45), mixColors(palette.edge, palette.body, 0.35)];
  drawVapour(ctx, ms, cloud, "smoke", smoke, mix(0.5, 0.78, density) * thickness * (isBreath ? 0.4 : 1));
  if (isBreath) return drawBillows(ctx, ms, cloud, [smoke, lit]);
  for (const puff of puffs) {
    const age = ms - puff.bornAt, { x, y } = carryPuff(puff, ms, cloud, 420);
    if (age > 0) stampSprite(ctx, findSprite("smoke", puff.variant + 1, lit), { x: x - puff.size * 0.13, y: y - puff.size * 0.17, size: puff.size * 0.62, angle: puff.turn * 2 - puff.drift * ms / 900, alpha: fadeInOut(age, step.lasts - puff.bornAt, 400, step.lasts * 0.45) * density * thickness * 0.34 });
  }
};
/// Подих — окремі клуби з тінню знизу й світлом зверху, між якими видно землю: суцільний конус читався пласкою плямою.
function drawBillows(ctx: CanvasRenderingContext2D, ms: number, cloud: Cloud, [smoke, lit]: readonly (readonly string[])[]): void {
  const { step: { lasts }, puffs, palette, density } = cloud;
  for (const puff of puffs.filter((_, index) => index % 3 === 0).sort((left, right) => left.y - right.y)) {
    const age = ms - puff.bornAt;
    if (age <= 0) continue;
    const { x, y } = carryPuff(puff, ms, cloud, 420), size = puff.size * (0.45 + 0.35 * easeOut(age / 900)), alpha = fadeInOut(age, lasts - puff.bornAt, 260, lasts * 0.4) * Math.min(1, density * 1.6), angle = puff.turn + puff.drift * ms / 500;
    drawShade(ctx, { x: x + size * 0.22, y: y + size * 0.28 }, size * 1.1, palette.dark, 0.6 * alpha);
    stampSprite(ctx, findSprite("smoke", puff.variant, smoke), { x, y, size, angle, alpha });
    stampSprite(ctx, findSprite("smoke", puff.variant + 2, lit), { x: x - size * 0.14, y: y - size * 0.18, size: size * 0.62, angle: -angle, alpha: alpha * 0.9 });
  }
}

const drawFrostBreath: CloudDrawer = (ctx, ms, cloud) => {
  const { palette, field, step: { opensMs, lasts } } = cloud;
  drawVapour(ctx, ms, cloud, "mist", [palette.edge, palette.body, palette.core], 0.85);
  drawGlow(ctx, field.origin, field.meters * 0.5, palette.core, 0.6 * smooth(opensMs, 0, ms) * smooth(lasts, 0, ms));
};

const CHILL_STREAMS = 34;
const CHILL_SPREAD = 0.42;
/// Морозний подих: із пальців бʼють густі струмені, а далі холод стелиться по землі й рветься на клапті.
const drawChill: CloudDrawer = (ctx, ms, cloud) => {
  const { palette: { edge, body, core }, field: { origin, meters, angle }, step: { opensMs, lasts }, density } = cloud, blows = smooth(0, opensMs * 0.25, ms) * smooth(lasts * 0.62, lasts * 0.34, ms);
  drawVapour(ctx, ms, cloud, "smoke", [mixColors(edge, body, 0.35), mixColors(body, core, 0.35), core], 0.62);
  if (blows) for (let stream = 0; stream < CHILL_STREAMS; stream++) {
    const life = (ms / (330 + stream % 5 * 45) + stream * 0.618) % 1, far = meters * (0.06 + life * (0.55 + stream % 4 * 0.13)), lean = angle + ((stream * 0.381) % 1 - 0.5) * 2 * CHILL_SPREAD;
    if (far > meters * easeOut(ms / opensMs) + 0.4) continue;
    stampSprite(ctx, findSprite("tongue", stream, [edge, body, core]), { x: origin.x + Math.cos(lean) * far, y: origin.y + Math.sin(lean) * far, size: 0.5 + far * 0.5, stretch: 0.36, angle: lean, alpha: 0.8 * density * blows * smooth(0, 0.1, life) * smooth(1, 0.35, life) });
  }
};

/// Широке сяйво без куль: у середині воно не яскравіше, ніж деінде, інакше читається лампою.
const BROAD_GLOW_METERS = 2;
const drawRadiance: CloudDrawer = (ctx, ms, cloud) => {
  const { step: { lasts, opensMs }, field, puffs, palette, density, isWall } = cloud;
  if (cloud.isSun && cloud.isOver) return drawSun(ctx, ms, cloud);
  const shown = fadeInOut(ms, lasts, Math.min(300, opensMs + 60), lasts * 0.55) * density, isBroad = field.shape === "circle" && field.meters > BROAD_GLOW_METERS;
  if (isWall) return drawSheet(ctx, ms, field, { opensMs, lasts }, palette, Math.min(1, density * 1.6));
  for (const lobe of listLobes(field)) {
    drawShade(ctx, lobe, lobe.across * 1.15, palette.dark, 0.3 * lobe.share * shown);
    drawGlow(ctx, lobe, lobe.across * 1.3, palette.edge, (isBroad ? 0.4 : 0.55) * lobe.share * shown);
    if (!isBroad) drawGlow(ctx, lobe, lobe.across * 0.75, palette.body, 0.6 * lobe.share * shown);
  }
  if (isBroad) for (const { x, y, size, turn, drift, variant, bornAt } of puffs) {
    stampSprite(ctx, findSprite("mist", variant, listHotColors(palette)), { x, y, size: size * 1.15, angle: turn + drift * ms / 1500, stretch: 0.7, alpha: 0.4 * shown * smooth(0, 400, ms - bornAt) });
  }
  for (const puff of puffs) {
    const age = ms - puff.bornAt, twinkle = 0.55 + 0.45 * Math.sin(ms / 130 + puff.turn * 9);
    if (age > 0) drawGlow(ctx, { x: puff.x, y: puff.y - age / 1000 * 0.4 }, puff.size * 0.8, puff.variant % 2 ? palette.body : palette.core, 0.42 * shown * twinkle);
  }
};

const SUN_METERS = 1;
const SUN_HEIGHT = 2;
const SUN_TONGUES = 17;
/// Куля з киплячим боком і нерівною короною, піднята над землею.
function drawSun(ctx: CanvasRenderingContext2D, ms: number, { step: { lasts, opensMs }, field: { centre }, palette }: Cloud): void {
  const risen = easeOut(ms / opensMs), shown = smooth(0, opensMs * 0.6, ms) * smooth(lasts, lasts * 0.65, ms), hot = listHotColors(palette), flames = [palette.dark, mixColors(palette.edge, "#ff8a1c", 0.6), palette.body];
  const sun = { x: centre.x, y: centre.y - SUN_HEIGHT * LIFT * risen }, across = SUN_METERS * (0.4 + 0.6 * risen);
  drawGlow(ctx, sun, across * 4.5, palette.edge, 0.55 * shown);
  for (let tongue = 0; tongue < SUN_TONGUES; tongue++) {
    const angle = (tongue + 0.4 * Math.sin(tongue * 4.7)) / SUN_TONGUES * Math.PI * 2 + ms / 4200, long = across * (0.75 + 0.5 * Math.abs(Math.sin(tongue * 2.9 + ms / 380)));
    stampSprite(ctx, findSprite("tongue", tongue, flames), { x: sun.x + Math.cos(angle) * (across * 0.45 + long * 0.28), y: sun.y + Math.sin(angle) * (across * 0.45 + long * 0.28), size: long, stretch: 0.5, angle, alpha: 0.9 * shown });
  }
  /// Світла пляма вгорі ліворуч і темний жар по краю: без них на освітленій мапі куля губилася.
  const radius = across * 0.6, skin = ctx.createRadialGradient(sun.x - radius * 0.3, sun.y - radius * 0.35, 0, sun.x, sun.y, radius);
  for (const [stop, color] of [[0, "#ffffff"], [0.5, "#fff3a8"], [0.85, "#ffc63a"], [1, "#d4780f"]] as const) skin.addColorStop(stop, color);
  ctx.save();
  ctx.globalAlpha *= shown;
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(sun.x, sun.y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  for (let boil = 0; boil < 7; boil++) {
    const angle = boil * 2.4 + ms / 900 * (boil % 2 ? 1 : -1), far = radius * 0.65 * Math.sqrt(boil / 7);
    stampSprite(ctx, findSprite("flame", boil, hot), { x: sun.x + Math.cos(angle) * far, y: sun.y + Math.sin(angle) * far, size: radius * 0.8, angle, alpha: 0.4 * shown });
  }
}

const PILLAR_LICKS = 23;
/// Стовп згори — це колодязь: світло чи вогонь падає в нього клубами, а край лиже нерівними язиками, а не обручем.
const drawPillar: CloudDrawer = (ctx, ms, cloud) => {
  if (cloud.field.shape === "line") return drawCurtain(ctx, ms, cloud);
  const { step: { lasts, opensMs }, field, puffs, palette, density } = cloud;
  const landed = easeOut(ms / Math.max(1, opensMs)), shown = smooth(0, opensMs * 0.5, ms) * smooth(lasts, lasts * 0.55, ms) * density, across = field.meters * 2;
  const tight = across * (1.7 - 0.7 * landed);
  drawShade(ctx, field.centre, tight * 1.5, palette.dark, 0.45 * shown);
  drawGlow(ctx, field.centre, tight * 1.55, palette.edge, 0.6 * shown);
  const hot = listHotColors(palette), wide = tight / 2;
  for (const { x, y, size, variant, turn } of puffs) {
    const pour = (ms / 700 + turn) % 1, spread = tight / across;
    stampSprite(ctx, findSprite("flame", variant, hot), { x: field.centre.x + (x - field.centre.x) * spread, y: field.centre.y + (y - field.centre.y) * spread - (1 - pour) * wide * 0.35, size: size * (0.7 + pour * 0.45), angle: turn + pour * 0.5, alpha: 0.5 * fadeInOut(pour, 1, 0.3, 0.5) * shown, isGlow: variant % 2 === 0 });
  }
  for (let lick = 0; lick < PILLAR_LICKS; lick++) {
    const uneven = Math.sin(lick * 5.3), angle = (lick + uneven * 0.35) / PILLAR_LICKS * Math.PI * 2 + ms / 3200, far = wide * (0.88 + uneven * 0.06 + 0.05 * Math.sin(ms / 140 + lick * 2.1));
    stampSprite(ctx, findSprite("tongue", lick, hot), { x: field.centre.x + Math.cos(angle) * far, y: field.centre.y + Math.sin(angle) * far, size: wide * (0.42 + uneven * 0.14), stretch: 0.75, angle: angle + uneven * 0.6, alpha: 0.75 * shown, isGlow: lick % 2 === 0 });
  }
  drawGlow(ctx, field.centre, tight * 1.05, palette.body, 0.6 * shown);
  drawGlow(ctx, field.centre, tight * 0.6, palette.core, 0.65 * shown);
};

/// Стовп, розтягнутий на стіну: світло ллється смугою, без колодязя посередині.
const drawCurtain: CloudDrawer = (ctx, ms, { step: { lasts, opensMs }, field, puffs, palette, density }) => {
  const shown = smooth(0, opensMs, ms) * smooth(lasts, lasts * 0.55, ms) * density, hot = listHotColors(palette);
  for (const lobe of listLobes(field)) drawGlow(ctx, lobe, lobe.across * 1.5, palette.edge, 0.55 * lobe.share * shown);
  for (const { x, y, size, variant, turn } of puffs) {
    const pour = (ms / 700 + turn) % 1;
    stampSprite(ctx, findSprite("flame", variant, hot), { x, y: y - (1 - pour) * field.width * 0.35, size: size * (0.7 + pour * 0.45), angle: turn + pour * 0.5, alpha: 0.6 * fadeInOut(pour, 1, 0.3, 0.5) * shown, isGlow: variant % 2 === 0 });
  }
};

const CLOUDS: Record<CloudStep["look"], CloudDrawer> = { fire: drawFireball, blaze: drawBlaze, jet: drawJet, frost: drawFrostBreath, chill: drawChill, mist: drawMist, murk: drawMurk, glow: drawRadiance, pillar: drawPillar, funnel: drawFunnel, gas: drawGas, shaft: drawShaft };
