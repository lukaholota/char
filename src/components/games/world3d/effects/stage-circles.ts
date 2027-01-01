import { Vector3 } from "three";
import type { CirclesStep, StrandsStep } from "@/rules/world3d/spells/effect-steps";
import { isPointInVolume, type SpellVolume } from "@/rules/world3d/volumes";
import { createDice } from "../mesh-writer";
import { findFieldReach, findWallHeight, findZoneBound } from "../spell-field";
import type { EffectShow, EffectStage } from "./effect-stage";
import { pickFloor } from "./stage-bodies";
import { listSpots } from "./stage-spots";

const RIGHT = new Vector3(1, 0, 0);
const AHEAD = new Vector3(0, 0, 1);
const UP = new Vector3(0, 1, 0);
/// Руна не світить яскравіше за речовину чарів: тонка, у кольорі школи, розкривається за мить.
const RUNE = { width: 0.5, wait: 0.3, travel: 0.1, glow: 0.8 };
const BRIGHT = { width: 1, wait: 1, travel: 0.32, glow: 1.6 };
const OPENS_SECONDS = 0.45;
/// Вінець обіймає чоло, а ширший сповзає на плечі: коло, що висить над головою, читається намальованим.
const BROW_RADIUS = 0.2;
const findCrownRise = (head: number, radius: number) => head - 0.02 - Math.max(0, radius - BROW_RADIUS) * 0.9;
const between = (roll: () => number, low: number, high: number) => low + (high - low) * roll();

type Ring = { rise?: number; radius: number; corners?: number; seed?: number; width?: number; wait?: number; tilt?: number };
type Body = { feet: number; head: number };

/// Висоти рахуються від справжнього тіла, тож і напіврослик, і велет обійняті однаково.
const RINGS: Readonly<Record<CirclesStep["form"], (step: CirclesStep, body: Body) => Ring[]>> = {
  /// Обводи тіла хитаються кожен по-своєму; рівні й гранчасті вони читаються складеними коробками.
  wrap: ({ radius, corners, count, isRune }, { feet, head }) => Array.from({ length: count }, (_, index) => {
    const share = count > 1 ? index / (count - 1) : 0.5;
    return { rise: feet + (head - feet) * (0.1 + share * 0.72), radius: radius * (1 - 0.18 * share), corners: isRune ? corners : 0, width: isRune ? undefined : 0.05 - 0.012 * (index % 3), wait: index * 0.12, tilt: isRune ? 0 : (index % 2 ? -1 : 1) * (0.12 + 0.07 * (index % 3)) };
  }),
  crown: ({ radius, corners, count }, { head }) => Array.from({ length: count }, (_, index) => {
    const across = radius * (1 - index * 0.32);
    return { rise: findCrownRise(head, across), radius: across, corners: index ? corners : 0, width: 0.05, wait: index * 0.1 };
  }),
  palm: ({ radius, corners, count }) => Array.from({ length: count }, (_, index) => ({ radius: radius * (1 - index * 0.3), corners: index ? 0 : corners, width: 0.022, wait: index * 0.08 })),
  sigil: ({ radius, corners, count }, { feet }) => [
    { rise: feet + 0.05, radius, width: 0.034 + radius * 0.012 }, { rise: feet + 0.05, radius: radius * 0.42, wait: 0.2 },
    ...Array.from({ length: count }, (_, index) => ({ rise: feet + 0.05, radius: radius * 0.94, corners, seed: index / (count * corners), wait: 0.1 + index * 0.08 })),
  ],
};

export function drawCircles(stage: EffectStage, show: EffectShow, step: CirclesStep) {
  const side = step.form === "palm" ? new Vector3().crossVectors(UP, show.towards).normalize() : RIGHT;
  const rising = step.form === "palm" ? new Vector3().crossVectors(show.towards, side).normalize() : AHEAD;
  const look = step.isRune ? RUNE : BRIGHT;
  const [line, halo] = step.isRune ? [show.colors.body, show.colors.edge] : [show.colors.core, show.colors.body];
  for (const { at, when } of listSpots(show, step)) {
    const body = { feet: stage.findFloor(at).y, head: stage.findHead(at).y };
    RINGS[step.form](step, body).forEach(({ rise, radius, corners = 0, seed = 0, width = 0.034, wait = 0, tilt = 0 }, index) => {
      const lean = new Vector3(0, tilt, 0);
      const spin = show.isCalm ? 0 : (step.form === "sigil" ? 0.12 : 0.6) * (step.form !== "sigil" && index % 2 ? -1 : 1);
      stage.ribbons.draw({
        mode: "ring", points: [at.clone().setY(rise ?? at.y), side.clone().add(lean), rising.clone().addScaledVector(lean, 0.6), new Vector3(radius, spin, corners)], bornAt: when + wait * look.wait, travel: look.travel,
        lasts: step.lasts / 1000 - wait * look.wait, seed, width: width * look.width, jag: step.breaksAt ? 1 : 0, dark: 0, glow: look.glow * (step.form === "sigil" ? 0.8 : 1), isHeadless: step.form === "sigil", cutAt: (step.breaksAt ?? 0) / 1000,
      }, line, halo);
    });
  }
}

type Strand = { points: readonly [Vector3, Vector3, Vector3, Vector3]; thick?: number; jag?: number };
const LOOKS = { web: { dark: 0.3, glow: 0.6 }, vines: { dark: 1, glow: 0.4 }, thorns: { dark: 1, glow: 0.45 } } as const;

export type StrandField = Pick<EffectShow, "volume" | "reach" | "center" | "colors">;
export type StrandLook = Pick<StrandsStep, "form" | "amount" | "width" | "within" | "climbs">;

export function growStrands(stage: EffectStage, show: EffectShow, step: StrandsStep) {
  layStrands(stage, show, step, { bornAt: show.startAt + (show.schedule.impact + step.at) / 1000, lasts: step.lasts / 1000 });
}

/// Росте від середини зони до країв і лише там, куди чари справді дістають. Жереб залежить від місця, тож разовий показ і тривала зона мають ті самі нитки.
export function layStrands(stage: Pick<EffectStage, "base" | "findFloor" | "ribbons">, { volume, reach, center, colors }: StrandField, { form, amount, width, within, climbs }: StrandLook, { bornAt, lasts, firstSlot }: { bornAt: number; lasts: number; firstSlot?: number }): number[] {
  if (!volume) return [];
  const { roll } = createDice(Math.abs(Math.round(volume.origin[0] * 31 + volume.origin[2] * 17)) + 1);
  const size = findFieldReach(volume);
  const strands = form === "web" ? spinWebs({ volume, reach, center, roll }, amount) : sproutStrands(stage, { volume, reach, center, roll }, { form, amount, within, climbs });
  return strands.map(({ points, thick = 1, jag = 0 }, index) => {
    const wait = Math.min(1, points[0].distanceTo(center) / size) * OPENS_SECONDS + roll() * 0.12;
    return stage.ribbons.draw({ mode: "seam", points, bornAt: bornAt + wait, travel: 0.4, lasts: lasts - wait, seed: roll(), width: width * thick, jag, ...LOOKS[form] }, colors.core, form === "web" ? colors.body : colors.edge, firstSlot === undefined ? undefined : firstSlot + index);
  });
}

type StrandPlace = Pick<EffectShow, "reach" | "center" | "roll"> & { volume: SpellVolume };
const SPOKES = 8;
const LEVELS = [0.42, 0.74];
/// Полотна в різних площинах: спиці тягнуться до стін чи межі зони, між ними — провислі перетинки.
function spinWebs({ volume, center, reach, roll }: StrandPlace, amount: number): Strand[] {
  const { center: middle, radius } = findZoneBound(volume);
  const sheets = Math.max(1, Math.round(amount / (SPOKES * (LEVELS.length + 1))));
  const stopAtWall = (spot: Vector3, share = 1) => {
    const way = spot.clone().sub(center);
    const far = way.length();
    return center.clone().addScaledVector(way, Math.min(1, ((reach?.read(way.toArray()) ?? far) * share) / Math.max(far, 0.01)));
  };
  return Array.from({ length: sheets }, (_, sheet) => {
    const turn = ((sheet + roll() * 0.5) / sheets) * Math.PI;
    const across = new Vector3(Math.cos(turn), 0, Math.sin(turn));
    const lean = new Vector3(-Math.sin(turn) * 0.75, 1, Math.cos(turn) * 0.75).normalize();
    const heart = middle.clone().addScaledVector(across, between(roll, -0.12, 0.12) * radius).setY(middle.y + between(roll, -0.35, -0.1) * radius);
    const tips = Array.from({ length: SPOKES }, (_, spoke) => {
      const angle = ((spoke + roll() * 0.5) / SPOKES) * Math.PI * 2;
      const tip = heart.clone().addScaledVector(across, Math.cos(angle) * radius * 0.72).addScaledVector(lean, Math.sin(angle) * radius * 0.5);
      return stopAtWall(tip.setY(Math.max(tip.y, center.y + 0.04)));
    });
    const hub = stopAtWall(heart, 0.8);
    const threads = tips.map((tip) => hang(hub, tip, 0.1));
    const rungs = LEVELS.flatMap((level) => tips.map((tip, spoke) => hang(hub.clone().lerp(tip, level), hub.clone().lerp(tips[(spoke + 1) % SPOKES], level), 0.16, 0.7)));
    return [...threads, ...rungs];
  }).flat();
}

const spreadAround = (center: Vector3, within: number, roll: () => number) => {
  const [turn, out] = [roll() * Math.PI * 2, Math.sqrt(roll()) * within];
  return center.clone().add(new Vector3(Math.cos(turn) * out, 0, Math.sin(turn) * out));
};

/// Лоза від кореня вгору по перешкоді поруч і через її верх; без перешкоди поруч нічого не додає.
const WALL_SEARCH = 30;
const LEDGE = { reach: [0.25, 0.5, 0.75, 1, 1.25], sides: 8, low: 0.35, high: 2.4 };
function climb(stage: Pick<EffectStage, "findFloor">, root: Vector3, strands: Strand[], roll: () => number): boolean {
  const turn = roll() * Math.PI * 2;
  for (const far of LEDGE.reach) for (let side = 0; side < LEDGE.sides; side += 1) {
    const way = new Vector3(Math.cos(turn + (side / LEDGE.sides) * Math.PI * 2), 0, Math.sin(turn + (side / LEDGE.sides) * Math.PI * 2));
    const spot = root.clone().addScaledVector(way, far);
    const top = stage.findFloor(spot.setY(root.y + WALL_SEARCH));
    if (top.y - root.y < LEDGE.low) continue;
    const rise = Math.min(top.y - root.y, LEDGE.high * between(roll, 0.6, 1));
    const foot = root.clone().addScaledVector(way, far - 0.3);
    const lip = top.clone().addScaledVector(way, -0.3).setY(root.y + rise + 0.08);
    const tip = top.y - root.y > rise ? lip.clone().add(new Vector3(between(roll, -0.3, 0.3), 0.25, between(roll, -0.3, 0.3))) : top.clone().addScaledVector(way, between(roll, 0, 0.35)).setY(top.y + 0.04);
    strands.push({ points: [foot.clone().setY(root.y - 0.05), foot.clone().addScaledVector(way, between(roll, -0.1, 0.15)).setY(root.y + rise * 0.7), lip, tip], thick: between(roll, 0.8, 1.4) });
    return true;
  }
  return false;
}

function hang(from: Vector3, to: Vector3, sag: number, thick = 1): Strand {
  const drop = from.distanceTo(to) * sag;
  const place = (share: number) => from.clone().lerp(to, share).setY(from.y + (to.y - from.y) * share - drop);
  return { points: [from, place(1 / 3), place(2 / 3), to], thick };
}

function sproutStrands(stage: Pick<EffectStage, "base" | "findFloor">, { volume, reach, center, roll }: StrandPlace, { form, amount, within, climbs }: Omit<StrandLook, "width">): Strand[] {
  const strands: Strand[] = [];
  for (let attempt = 0; attempt < amount * 5 && strands.length < amount; attempt += 1) {
    const root = within ? stage.findFloor(spreadAround(center, within, roll)) : pickFloor(stage, volume, roll);
    if (!root) continue;
    const offset = root.clone().sub(center);
    if ((reach?.read(offset.toArray()) ?? Infinity) < offset.length() - 0.25) continue;
    const turn = roll() * Math.PI * 2;
    const place = (along: number, rise: number, bend = 0) => root.clone().add(new Vector3(Math.cos(turn + bend) * along, rise, Math.sin(turn + bend) * along));
    if (form === "thorns" && volume.shape === "wall") {
      const height = findWallHeight(volume) * between(roll, 0.4, 1.15);
      const tip = place(between(roll, 0.8, 2.2), height * between(roll, 0.05, 0.75));
      if (!isPointInVolume(volume, [tip.x * 1000, tip.y * 1000, tip.z * 1000])) continue;
      strands.push({ points: [place(0, -0.05), place(0.5, height * 0.9, between(roll, -1, 1)), place(0.9, height, between(roll, -0.8, 0.8)), tip], thick: between(roll, 0.5, 1.3), jag: -2.6 });
    } else if (climbs && climb(stage, root, strands, roll)) continue;
    else if (form === "thorns") strands.push({ points: [place(0, -0.05), place(0.03, 0.1), place(0.09, 0.2), place(0.2, between(roll, 0.25, 0.5))], thick: between(roll, 0.7, 1.4) });
    else if (roll() < 0.4) strands.push({ points: [place(0, -0.05), place(0.3, 0.55), place(0.1, between(roll, 0.7, 1.1), 1.6), place(0.35, 0.6, 2.6)], thick: between(roll, 0.6, 1) });
    else {
      const tip = stage.findFloor(place(between(roll, 0.7, 1.4), 0.3));
      if (Math.abs(tip.y - root.y) > 0.8) continue;
      const height = between(roll, 0.35, 0.8);
      strands.push({ points: [place(0, -0.05), place(0.25, height, 0.5), tip.clone().lerp(root, 0.25).setY(root.y + height), tip], thick: between(roll, 0.7, 1.3) });
    }
  }
  return strands;
}
