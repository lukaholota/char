import { MathUtils, Vector3 } from "three";
import type { FigureStep } from "@/rules/world3d/spells/effect-steps";
import { drawGlyph, isGlyphName, type GlyphName, type Line, type Point } from "@/rules/world3d/spells/glyphs";
import type { EffectShow, EffectStage } from "./effect-stage";
import { swarmFigure, type FigureLines } from "./figure-motes";
import { findChest } from "./find-chest";
import type { GhostForm } from "./ghost-shapes";
import { USUAL_HEIGHT } from "./stage-props";
import { listSpots } from "./stage-spots";

type Stand = { at: Vector3; yaw: number };
type Figure = { draw: (seconds: number) => Line[]; stand: (stage: EffectStage, show: EffectShow, at: Vector3) => Stand; glow?: number; jag?: number; isBlunt?: boolean; travel?: number; isSpirit?: boolean; sway?: number; depth?: number };

/// Мить, у якій постать уже склалася: її показуємо, коли рух вимкнено.
const POSED_SECONDS = 1.2;
const ARC = 4 / 3;
const CORNERS = ["iA", "iB", "iC", "iD"] as const;
const HAND_RISE = 1.25;
const OWN_REACH = 0.5;
const FORMS_IN = 0.75;
const SWAY_SPEED = 1.7;
/// Більше за стільки постатей за раз лишаються без задньої грані, щоб запас стрічок не переписав сам себе.
const DEEP_SPOTS = 3;

const FIGURES: Record<Exclude<FigureStep["form"], GhostForm | GlyphName | "eyes">, Figure> = {
  cage: { draw: (seconds) => drawCage(seconds, 3), stand: standOnFloor, isSpirit: true },
  box: { draw: (seconds) => drawCage(seconds, 0), stand: standOnFloor, isSpirit: true },
  hourglass: { draw: drawHourglass, stand: hoverOverHead, isSpirit: true },
  eye: { draw: drawEye, stand: hoverOverHead, isSpirit: true, sway: 0.4, depth: 0.18 },
  wings: { draw: drawWings, stand: standOnBack, isSpirit: true },
  bones: { draw: drawBones, stand: standOnFloor, glow: 0.3, isBlunt: true },
  glint: { draw: drawGlint, stand: standInHand, glow: 2 },
  rays: { draw: drawRays, stand: standAtWaist },
  nerves: { draw: drawNerves, stand: standOnFloor, jag: 0.16 },
};

/// Річ, намальована світлом: рука, клітка, пісковий годинник, око чи крила. Напівпрозора серцевина тримає її видною й опівдні.
export function drawFigure(stage: EffectStage, show: EffectShow, step: FigureStep) {
  const { form, shift } = step;
  if (form === "hand" || form === "barrel" || form === "daggers") return raiseGhosts(stage, show, step, form);
  if (form === "eyes") return burnEyes(stage, show, step);
  const { draw, stand, glow = 1.5, jag = 0, isBlunt = false, travel = 0.3, isSpirit = false, sway = 0, depth = 0 } = isGlyphName(form) ? buildGlyphFigure(stage, show, form, step) : FIGURES[form];
  const { colors, roll, isCalm } = show;
  const [core, edge] = step.tint ? [colors[step.tint], colors[step.tint]] : [colors.core, colors.body];
  for (const [index, { at, when }] of listSpots(show, step).entries()) {
    const place = (seconds: number): FigureLines => {
      const spot = stand(stage, show, at);
      if (shift) shiftAside(spot.at, stage.base.stage.rig.now.yaw, shift);
      const swayed = isCalm ? spot : { at: spot.at, yaw: spot.yaw + sway * Math.sin(seconds * SWAY_SPEED) };
      return draw(isCalm ? POSED_SECONDS : seconds).map(({ points, width }) => ({ width, points: points.map((point) => turnAround(swayed, point, step.size)) as [Vector3, Vector3, Vector3, Vector3] }));
    };
    const lasts = step.lasts / 1000;
    const deep = index < DEEP_SPOTS ? depth * step.size : 0;
    const build = (seconds: number) => addBackFace(stage, place(seconds), deep);
    const backs = deep ? build(0).length / 2 : 0;
    const lines = build(0).map(({ points, width }, line) => stage.ribbons.draw({ mode: "seam", points, bornAt: when, travel: isCalm ? 0 : travel, lasts, seed: roll(), width: width * step.size, jag, dark: isBlunt ? 0.35 : 0.45, glow: line < backs ? glow * 0.55 : glow, isSpirit }, line < backs ? edge : core, line < backs ? colors.dark : edge));
    stage.follow({ until: when + lasts, step: (now) => build(Math.max(0, now - when)).forEach(({ points }, line) => points.forEach(({ x, y, z }, corner) => stage.ribbons.move(lines[line], CORNERS[corner], x, y, z))) });
    if (isSpirit && !isCalm) swarmFigure(stage, show, { place, foot: findFoot(stage, show, step, at), size: step.size, when, lasts, formsIn: Math.min(FORMS_IN, lasts * 0.4), core, body: edge });
  }
}

/// Зіниця від суглоба голови: вбік, вгору й уперед, у метрах дорослого.
const EYE = { aside: 0.036, up: 0.085, ahead: 0.125 };
const GLARE_REACH = 0.2;

/// Дві гарячі цятки в очах, тонкий відблиск упоперек і мʼяке світіння, що тане.
function burnEyes(stage: EffectStage, show: EffectShow, step: FigureStep) {
  const { colors, roll } = show;
  const lasts = step.lasts / 1000;
  for (const { at, when } of listSpots(show, step)) {
    const actor = stage.findActor(at);
    const findHead = () => actor?.figure.findJoint?.("head");
    if (!actor || !findHead()) continue;
    const scale = actor.figure.height / USUAL_HEIGHT;
    const findEye = (side: number) => {
      const head = findHead()!;
      return new Vector3(EYE.aside * side, EYE.up, EYE.ahead).multiplyScalar(scale).applyQuaternion(head.turn).add(head.spot);
    };
    const findGlare = (side: number) => {
      const { yaw } = stage.base.stage.rig.now;
      const across = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(GLARE_REACH * step.size);
      const eye = findEye(side);
      return [-1, -0.3, 0.3, 1].map((share) => eye.clone().addScaledVector(across, share)) as [Vector3, Vector3, Vector3, Vector3];
    };
    const light = { bornAt: when, travel: 0, lasts, seed: roll(), dark: 0 };
    const orb = (eye: Vector3, width: number, glow: number) => stage.ribbons.draw({ ...light, mode: "orb", points: [eye, eye, eye, eye], width: width * step.size, jag: 1, glow }, colors.core, colors.edge);
    const eyes = [-1, 1].map((side) => ({
      side, core: orb(findEye(side), 0.028, 5), bloom: orb(findEye(side), 0.1, 0.9),
      glare: stage.ribbons.draw({ ...light, mode: "seam", points: findGlare(side), width: 0.007 * step.size, jag: 0, dark: 0.16, glow: 3 }, colors.core, colors.edge),
    }));
    stage.follow({ until: when + lasts, step: () => eyes.forEach(({ side, core, bloom, glare }) => {
      const eye = findEye(side);
      [core, bloom].forEach((index) => stage.ribbons.move(index, "iA", ...eye.toArray()));
      findGlare(side).forEach(({ x, y, z }, corner) => stage.ribbons.move(glare, CORNERS[corner], x, y, z));
    }) });
  }
}

/// Та сама постать трохи далі від камери й нижче: знак має товщину, і в повороті видно його бік.
function addBackFace(stage: EffectStage, front: FigureLines, deep: number): FigureLines {
  if (!deep) return front;
  const { yaw } = stage.base.stage.rig.now;
  const back = new Vector3(-Math.sin(yaw), -0.45, -Math.cos(yaw)).multiplyScalar(deep);
  return [...front.map(({ points, width }) => ({ width: width * 0.8, points: points.map((point) => point.clone().add(back)) as FigureLines[number]["points"] })), ...front];
}

/// Звідки постать бере порошинки: підлога під нею, і під зсунутою вбік теж.
function findFoot(stage: EffectStage, show: EffectShow, { shift }: FigureStep, point: Vector3): Vector3 {
  const foot = stage.findFloor(point);
  if (shift) shiftAside(foot, stage.base.stage.rig.now.yaw, [shift[0], shift[1]]);
  return foot;
}

/// Наскільки площину знаку відхилено назад, у частках нахилу камери: стоячи на підлозі, він лишається майже прямим.
const GLYPH_LEANS = { overhead: 0.85, face: 0.85, chest: 0.85, floor: 0.35 };
const CLEAR_OF_BODY = 0.5;
const FACE_REACH = 0.35;
const ABOVE_FLOOR = 0.08;

function buildGlyphFigure(stage: EffectStage, { isCalm }: EffectShow, name: GlyphName, { motion = "rise", stands = "overhead", size }: FigureStep): Figure {
  const { rig } = stage.base.stage;
  const findLean = () => stands === "ground" ? Math.PI / 2 : rig.now.pitch * GLYPH_LEANS[stands];
  return {
    draw: (seconds) => {
      const lean = findLean();
      return drawGlyph(name, isCalm ? "rise" : motion, seconds, lean).map((line) => (stands === "ground" ? line : bulgeLine(line, lean)));
    },
    stand: (_stage, _show, point) => ({ at: findGlyphPlace(stage, point, stands, size), yaw: rig.now.yaw }),
    isBlunt: true,
    travel: motion === "rise" ? 0.6 : 0.15,
    isSpirit: true,
    sway: stands === "ground" ? 0 : 0.45,
    depth: stands === "ground" ? 0 : 0.24,
  };
}

const DOME = 0.5;
/// Середина знаку випнута до камери, тож у повороті він має обʼєм, а не лежить наліпкою.
function bulgeLine({ width, points }: Line, lean: number): Line {
  return { width, points: points.map(([side, up, ahead]) => {
    const out = DOME * Math.max(0, 1 - (side * side + up * up) / 1.6);
    return [side, up - out * Math.sin(lean), ahead - out * Math.cos(lean)];
  }) as unknown as Line["points"] };
}

/// Середина знаку: над головою й перед грудьми рахуємо від тіла, на підлозі — від каменя під ним.
function findGlyphPlace(stage: EffectStage, point: Vector3, stands: NonNullable<FigureStep["stands"]>, size: number): Vector3 {
  if (stands === "overhead") {
    const head = stage.findHead(point);
    return head.setY(head.y + 0.3 + size * 0.9);
  }
  const { yaw } = stage.base.stage.rig.now;
  const towardsCamera = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  if (stands === "face") return stage.findHead(point).addScaledVector(towardsCamera, FACE_REACH);
  if (stands === "ground") {
    const floor = stage.findFloor(point);
    return floor.setY(floor.y + ABOVE_FLOOR);
  }
  const actor = stands === "chest" ? stage.findActor(point) : null;
  const centre = actor ? findChest(actor) : stands === "chest" ? point.clone() : stage.findFloor(point).add(new Vector3(0, size * 1.05, 0));
  return centre.addScaledVector(towardsCamera, CLEAR_OF_BODY);
}

/// side — праворуч на екрані, ahead — від камери вглиб, up — догори; все в метрах.
const shiftAside = (at: Vector3, yaw: number, [side, ahead, up = 0]: NonNullable<FigureStep["shift"]>) => at.add(new Vector3(side * Math.cos(yaw) - ahead * Math.sin(yaw), up, -side * Math.sin(yaw) - ahead * Math.cos(yaw)));

const DAGGERS = 14;
const CUBE_METERS = 1.5;

function raiseGhosts(stage: EffectStage, show: EffectShow, step: FigureStep, form: GhostForm) {
  for (const { at, when } of listSpots(show, step)) {
    if (form === "daggers") raiseDaggers(stage, show, step, at, when);
    else raiseGhost(stage, show, step, form, at, when);
  }
}

function raiseGhost(stage: EffectStage, show: EffectShow, step: FigureStep, form: "hand" | "barrel", point: Vector3, when: number) {
  const { colors, roll } = show;
  const isHand = form === "hand";
  const { at, yaw } = isHand ? standByPoint(stage, show, point) : standOnFloor(stage, show, point);
  const [core, edge] = isHand ? [colors.core, colors.body] : [colors.body, colors.edge];
  stage.ghosts.raise({ form, place: [at.x, at.y, at.z, when], path: [0, 0, yaw, 0], look: [step.lasts / 1000, step.size, roll(), 0] }, core, edge);
}

/// Кинджали кружляють у межах куба, кожен на своїй висоті й зі своїм нахилом; куб у повітрі лишається в повітрі.
function raiseDaggers(stage: EffectStage, { colors, roll }: EffectShow, step: FigureStep, point: Vector3, when: number) {
  const foot = Math.max(stage.findFloor(point).y, point.y - CUBE_METERS / 2);
  for (let index = 0; index < DAGGERS; index += 1) {
    const height = CUBE_METERS * (0.12 + (0.76 * (index + 0.5)) / DAGGERS);
    const spin = (index % 2 ? -1 : 1) * (1.5 + 1.1 * roll());
    stage.ghosts.raise({ form: "daggers", place: [point.x, foot, point.z, when + 0.012 * index], path: [0.26 + 0.3 * roll(), spin, index * 2.4, height], look: [step.lasts / 1000, step.size, roll(), 1.6 * roll() - 0.8] }, colors.core, colors.dark);
  }
}

const turnAround = ({ at, yaw }: Stand, [side, up, ahead]: Point, size: number) => new Vector3(
  at.x + (side * Math.cos(yaw) + ahead * Math.sin(yaw)) * size, at.y + up * size, at.z + (ahead * Math.cos(yaw) - side * Math.sin(yaw)) * size);
const findYaw = ({ towards }: EffectShow) => Math.atan2(towards.x, towards.z);

function standByPoint(stage: EffectStage, show: EffectShow, point: Vector3): Stand {
  const at = point.clone();
  if (at.distanceTo(show.origin) < OWN_REACH) at.addScaledVector(show.towards, 1);
  return { at: at.setY(stage.findFloor(at).y + HAND_RISE), yaw: findYaw(show) };
}
function standOnFloor(stage: EffectStage, _show: EffectShow, point: Vector3): Stand {
  return { at: stage.findFloor(point), yaw: 0 };
}
function hoverOverHead(stage: EffectStage, _show: EffectShow, point: Vector3): Stand {
  const at = stage.findHead(point);
  return { at: at.setY(at.y + 0.75), yaw: stage.base.stage.rig.now.yaw };
}
function standAtWaist(stage: EffectStage, show: EffectShow, point: Vector3): Stand {
  const at = stage.findFloor(point);
  return { at: at.setY(at.y + 1), yaw: findYaw(show) };
}
function standInHand(stage: EffectStage, show: EffectShow, point: Vector3): Stand {
  const actor = stage.findActor(point);
  const { at, yaw } = actor ? { at: actor.spot.clone().setY(actor.spot.y + actor.figure.height * 0.62), yaw: actor.yaw } : { at: point.clone(), yaw: findYaw(show) };
  return { at: at.add(new Vector3(Math.sin(yaw) * 0.42, 0, Math.cos(yaw) * 0.42)), yaw };
}
function standOnBack(stage: EffectStage, show: EffectShow, point: Vector3): Stand {
  const actor = stage.findActor(point);
  return actor ? { at: actor.spot.clone().setY(actor.spot.y + actor.figure.height * 0.72), yaw: actor.yaw } : { at: point.clone(), yaw: findYaw(show) };
}

/// Ґрати падають згори й стають на камінь; коробка без ґрат має лише ребра.
function drawCage(seconds: number, bars: number): Line[] {
  const drop = 1.6 * (1 - MathUtils.smoothstep(seconds, 0, 0.28));
  const shift = (points: Line["points"], width: number): Line => ({ width, points: points.map(([side, up, ahead]) => [side, up + drop, ahead] as const) as unknown as Line["points"] });
  const straight = (from: Point, to: Point, width: number) => {
    const at = (share: number): Point => [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, from[2] + (to[2] - from[2]) * share];
    return shift([at(-0.06), at(0.33), at(0.67), at(1.06)], width);
  };
  const corners: readonly Point[] = [[-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1]];
  return corners.flatMap((from, index) => {
    const to = corners[(index + 1) % corners.length];
    const rails = [0.03, 2].map((up) => straight([from[0], up, from[2]], [to[0], up, to[2]], 0.045));
    const posts = Array.from({ length: bars + 1 }, (_, bar) => {
      const [side, ahead] = [from[0] + ((to[0] - from[0]) * bar) / (bars + 1), from[2] + ((to[2] - from[2]) * bar) / (bars + 1)];
      return straight([side, 0, ahead], [side, 2, ahead], bar ? 0.035 : 0.06);
    });
    return [...rails, ...posts];
  });
}

function drawRound(up: number, radius: number, turn: number, width: number): Line[] {
  return [0, Math.PI].map((start) => {
    const place = (along: number, out: number): Point => [Math.cos(start + turn) * along - Math.sin(start + turn) * out, up, Math.sin(start + turn) * along + Math.cos(start + turn) * out];
    return { width, points: [place(radius, 0), place(radius, radius * ARC), place(-radius, radius * ARC), place(-radius, 0)] };
  });
}

/// Скло стиснуте посередині, пісок стікає вниз, увесь годинник повертається.
function drawHourglass(seconds: number): Line[] {
  const turn = seconds * 0.9;
  const glass = Array.from({ length: 4 }, (_, index): Line => {
    const [x, z] = [Math.cos(turn + (index * Math.PI) / 2), Math.sin(turn + (index * Math.PI) / 2)];
    const place = (out: number, up: number): Point => [x * out, up, z * out];
    return { width: 0.07, points: [place(0.55, 1), place(-0.14, 0.2), place(-0.14, -0.2), place(0.55, -1)] };
  });
  const poured = MathUtils.clamp(seconds / 2.6, 0, 1);
  const heap = (up: number, width: number, height: number): Line => ({ width, points: [[0, up, 0], [0, up + height * 0.33, 0], [0, up + height * 0.66, 0], [0, up + height, 0]] });
  return [...glass, ...drawRound(1, 0.6, turn, 0.09), ...drawRound(-1, 0.6, turn, 0.09), heap(-0.95, 0.035, 1.1), heap(-1, 0.1 + 0.5 * poured, 0.2 + 0.35 * poured), heap(0.15, 0.1 + 0.4 * (1 - poured), 0.55 - 0.35 * poured)];
}

/// Повіки розходяться, зіниця озирається; саме око ледь закинуте назад, щоб його бачили й згори.
function drawEye(seconds: number): Line[] {
  const open = MathUtils.smoothstep(seconds, 0.15, 0.6) * (1 - 0.85 * Math.exp(-(((seconds - 1.75) / 0.09) ** 2)));
  const look = 0.24 * Math.sin(seconds * 1.9);
  const lean = ([side, up, ahead]: Point): Point => [side, up * 0.8 + ahead * 0.6, ahead * 0.8 - up * 0.6];
  const lid = (way: number, lift: number, width: number): Line => ({ width, points: [lean([-1, 0, 0]), lean([-0.45, lift * way, 0.12]), lean([0.45, lift * way, 0.12]), lean([1, 0, 0])] });
  const iris = [-1, 1].map((way): Line => ({ width: 0.11, points: [lean([look, -0.3 * open, 0.08]), lean([look + 0.4 * way, -0.3 * open, 0.08]), lean([look + 0.4 * way, 0.3 * open, 0.08]), lean([look, 0.3 * open, 0.08])] }));
  const lash = (side: number): Line => ({ width: 0.05, points: [lean([side * 0.55, 0.42 * open + 0.08, 0.1]), lean([side * 0.62, 0.5 * open + 0.12, 0.1]), lean([side * 0.72, 0.6 * open + 0.16, 0.1]), lean([side * 0.85, 0.7 * open + 0.2, 0.1])] });
  return [lid(1, 0.78 * open, 0.12), lid(-1, 0.62 * open, 0.09), ...iris, { width: 0.2, points: [lean([look, -0.13 * open, 0.1]), lean([look, -0.05, 0.1]), lean([look, 0.05, 0.1]), lean([look, 0.13 * open, 0.1])] }, ...[-1.1, 0, 1.1].map(lash)];
}

const FEATHERS = 6;
/// Крила розгортаються з-за плечей і змахують; махові пера довші за нижні.
function drawWings(seconds: number): Line[] {
  const spread = MathUtils.smoothstep(seconds, 0, 0.55);
  const flap = Math.sin(seconds * 4.4) * 0.26 * spread;
  return [-1, 1].flatMap((side) => Array.from({ length: FEATHERS }, (_, index): Line => {
    const angle = MathUtils.lerp(1.35, 1.02 - index * 0.34 + flap * (1 - index * 0.1), spread);
    const length = (1.15 - index * 0.11) * (0.5 + 0.5 * spread);
    const place = (share: number, sag: number): Point => [side * (0.1 + Math.cos(angle) * length * share), Math.sin(angle) * length * share + sag, -0.17 - 0.32 * share];
    return { width: 0.13 - index * 0.008, points: [place(0, -index * 0.03), place(0.35, 0.13), place(0.75, 0.08), place(1, -0.1)] };
  }));
}

const RIBS = 5;
/// Грудна клітка лежить горілиць і вилазить із землі, поруч дві руки тягнуться вгору й згинають пальці.
function drawBones(seconds: number): Line[] {
  const climb = (delay: number) => MathUtils.smoothstep(seconds, delay, delay + 0.8) - 1;
  const ribs = Array.from({ length: RIBS }, (_, index) => {
    const [ahead, reach, lift] = [index * 0.2 - 0.45, 0.4 - Math.abs(index - 1.5) * 0.045, 0.62 * climb(0.1 + index * 0.07)];
    return [-1, 1].map((side): Line => ({ width: 0.085, points: [[side * 0.04, lift - 0.05, ahead], [side * reach * 1.35, lift, ahead - 0.02], [side * reach * 1.25, 0.62 + lift, ahead + 0.05], [side * 0.05, 0.56 + lift, ahead + 0.1]] }));
  }).flat();
  const breast = 0.57 + 0.62 * climb(0.25);
  return [...ribs, { width: 0.12, points: [[0, breast, -0.42], [0, breast + 0.03, -0.12], [0, breast + 0.03, 0.18], [0, breast - 0.04, 0.5]] }, ...drawBoneArm(-0.72, 0.15, 1, climb(0), seconds), ...drawBoneArm(0.68, -0.3, 0.8, climb(0.35), seconds + 1.3)];
}
function drawBoneArm(side: number, ahead: number, length: number, climb: number, seconds: number): Line[] {
  const sway = 0.07 * Math.sin(seconds * 2.3);
  const curl = 0.5 + 0.35 * Math.sin(seconds * 3);
  const place = (out: number, up: number, front: number): Point => [side + (out + up * sway) * length, (up + climb * 1.25) * length, ahead + front * length];
  const shaft = (from: number, to: number): Line => ({ width: 0.075 * length, points: [place(from, -0.1, 0), place(from * 1.5, 0.2, 0), place(to * 1.5, 0.45, 0), place(to, 0.72, 0)] });
  const finger = (out: number, reach: number): Line => ({ width: 0.055 * length, points: [place(out * 0.35, 0.68, 0), place(out * 0.8, 0.86, 0.02), place(out * 1.15, 0.9 + reach, 0.04 + curl * 0.06), place(out * 1.2, 0.92 + reach * (1 - curl * 0.6), 0.1 + curl * 0.16)] });
  return [shaft(-0.055, -0.035), shaft(0.055, 0.035), finger(-0.2, 0.2), finger(-0.07, 0.27), finger(0.07, 0.26), finger(0.19, 0.18), { width: 0.055 * length, points: [place(-0.05, 0.68, 0), place(-0.2, 0.74, 0.05), place(-0.3, 0.8, 0.1), place(-0.28, 0.92, 0.16)] }];
}

const LEVEL_RAYS = 14;
/// Камінчик у руці: щільне серце й короткі промені, що повільно обертаються.
function drawGlint(seconds: number): Line[] {
  const beat = 1 + 0.1 * Math.sin(seconds * 3);
  const spoke = (index: number): Line => {
    const angle = (index * Math.PI) / 3 + seconds * 0.35;
    const [side, up, reach] = [Math.cos(angle), Math.sin(angle), (index % 2 ? 0.75 : 1.15) * beat];
    return { width: 0.05, points: [[-side * reach, -up * reach, 0], [-side * reach * 0.33, -up * reach * 0.33, 0], [side * reach * 0.33, up * reach * 0.33, 0], [side * reach, up * reach, 0]] };
  };
  return [{ width: 0.42, points: [[0, -0.36, 0], [0.03, -0.12, 0], [0.03, 0.12, 0], [0, 0.36, 0]] }, ...[0, 1, 2].map(spoke)];
}

/// Промені розлітаються від заклинача рівно до краю чарів і відриваються від нього.
function drawRays(seconds: number): Line[] {
  const far = 0.25 + 0.75 * MathUtils.smoothstep(seconds, 0, 0.26);
  const near = Math.min(0.2 + 0.7 * MathUtils.smoothstep(seconds, 0.24, 0.95), far - 0.05);
  return Array.from({ length: LEVEL_RAYS }, (_, index): Line => {
    const angle = (index / LEVEL_RAYS) * Math.PI * 2;
    const place = (share: number): Point => { const reach = MathUtils.lerp(near, far, share); return [Math.cos(angle) * reach, 0.05 * (index % 3 - 1) + 0.06 * share, Math.sin(angle) * reach]; };
    return { width: index % 2 ? 0.024 : 0.04, points: [place(0), place(0.33), place(0.67), place(1)] };
  });
}

const NERVES = 14;
const NERVE_HOLDS = 0.45;
const shuffle = (seed: number) => { const wave = Math.sin(seed * 127.1) * 43758.5453; return wave - Math.floor(wave); };
/// Розряди перескакують усередині кулі по черзі, а не всі разом, тож кадр не блимає.
function drawNerves(seconds: number): Line[] {
  return Array.from({ length: NERVES }, (_, index): Line => {
    const seed = index * 7.3 + Math.floor(seconds / NERVE_HOLDS + index / NERVES) * 3.7;
    const [turn, reach, up] = [shuffle(seed) * Math.PI * 2, 0.15 + 0.55 * shuffle(seed + 1), 0.05 + 0.5 * shuffle(seed + 2)];
    const bend = (share: number, salt: number): Point => {
      const angle = turn + share * (0.5 + shuffle(seed + 3)) + (shuffle(seed + salt) - 0.5) * 0.5;
      const far = reach + share * 0.22 * (shuffle(seed + salt + 1) - 0.3);
      return [Math.cos(angle) * far, Math.max(0.02, up + (shuffle(seed + salt + 2) - 0.5) * 0.35 * share), Math.sin(angle) * far];
    };
    return { width: 0.008 + 0.006 * shuffle(seed + 4), points: [bend(0, 5), bend(0.35, 8), bend(0.7, 11), bend(1, 14)] };
  });
}
