import { findActorBody } from "@/rules/world3d/actor-body";
import { runSlice, type Steps } from "@/rules/world3d/movement/steps";
import { buildLightReader, findSkyLighting, listShiningLamps } from "@/rules/world3d/sight/light";
import { buildWorldSight } from "@/rules/world3d/sight/sight";
import { BLOCKS_MOVE, BLOCKS_SIGHT, buildSceneSolids, findHalfX, type Solid } from "@/rules/world3d/solids";
import { findNearestSurface } from "@/rules/world3d/space";
import { placeLocal, type Vec3Mm } from "@/rules/world3d/units";
import type { EditorInk, InkShapes } from "./editor-ink";
import { drawLookout } from "./tools/look-tool";
import type { WorldEditor } from "./world-editor";

export const VIEW_MODES = ["light", "solids", "sight", "load", "missing"] as const;
export type ViewMode = (typeof VIEW_MODES)[number];

export const VIEW_TONES = {
  lampBright: "rgba(252,211,77,0.5)", lampDim: "rgba(252,211,77,0.22)", skyDim: "rgba(125,211,252,0.28)", dark: "rgba(2,6,23,0.62)",
  seen: "rgba(134,239,172,0.34)", dimlySeen: "rgba(252,211,77,0.24)", whole: "rgba(196,181,253,0.95)", seeThrough: "rgba(252,211,77,0.95)", veil: "rgba(253,164,175,0.95)",
} as const;

const CELL_MM = 762;
const CELL_HALF_MM = 340;
/// Точку на поверхні питають трохи над нею: сама поверхня теж спиняє промінь.
const ASK_ABOVE_MM = 100;
const LOOK_REACH_MM = 14_000;
/// shortcut: малюємо 500 найближчих тіл; більше на одному екрані не розібрати, решту видно, коли підвести камеру.
const MOST_SOLIDS = 500;
/// Перераховуємо, коли погляд відійшов на стільки, а не щокадру.
const MOVE_STEP_MM = 4000;
const SLICE_MS = 5;

type Scope = { editor: WorldEditor; centre: Vec3Mm };

export function lookThrough(editor: WorldEditor, viewMode: ViewMode | null) {
  if (editor.state.isLooking) editor.returnTool();
  editor.store.setState({ viewMode });
  editor.wake();
}

/// Розмітка ввімкненого режиму. Рахує шматками й тримає готове, доки не змінився світ, місце чи очі; вимкнений не рахує нічого.
export function openSceneView(editor: WorldEditor): (ink: EditorInk) => void {
  let known: { mode: ViewMode; key: readonly unknown[] } | null = null;
  let work: Steps<InkShapes[]> | null = null;
  let picture: readonly InkShapes[] = [];
  return (ink) => {
    const { viewMode: mode, lookout, document } = editor.state;
    if (!mode || mode === "load" || mode === "missing") { [known, work, picture] = [null, null, []]; return; }
    const centre = findCentre(editor);
    const key = [document, editor.session.stage.space, editor.session.sync.snapshot.runtime, ...centre, mode === "sight" ? lookout : null];
    if (known?.mode !== mode) picture = [];
    if (known?.mode !== mode || key.some((part, index) => part !== known?.key[index])) {
      known = { mode, key };
      work = PAINTERS[mode]({ editor, centre });
    }
    const done = work && runSlice(work, SLICE_MS);
    if (done) [picture, work] = [done.value, null];
    else if (work) editor.wake();
    picture.forEach((shapes) => ink.shapes(shapes));
    if (mode === "sight" && lookout.at) drawLookout(ink, lookout.at, lookout.size);
  };
}

function findCentre(editor: WorldEditor): Vec3Mm {
  const { x, y, z } = editor.session.stage.rig.want.target;
  const round = (metres: number, step: number) => Math.round((metres * 1000) / step) * step;
  return [round(x, MOVE_STEP_MM), editor.findFloor() ?? round(y, 1000), round(z, MOVE_STEP_MM)];
}

const PAINTERS: Record<"light" | "solids" | "sight", (scope: Scope) => Steps<InkShapes[]>> = {
  light: function* ({ editor, centre }) {
    const { document, session: { stage: { space }, sync: { snapshot: { runtime } } } } = editor;
    const lamps = listShiningLamps(document, runtime);
    const readLight = buildLightReader(space, findSkyLighting(document.settings), lamps, buildThingTest(editor));
    const cells = yield* paintFloor({ editor, centre }, (point) => {
      const { sky, lamp } = readLight(point);
      if (sky === "bright") return null;
      if (lamp !== "dark") return lamp === "bright" ? VIEW_TONES.lampBright : VIEW_TONES.lampDim;
      return sky === "dim" ? VIEW_TONES.skyDim : VIEW_TONES.dark;
    });
    const near = lamps.filter(({ at, dimMm }) => Math.hypot(at[0] - centre[0], at[2] - centre[2]) < LOOK_REACH_MM + dimMm);
    return [...cells, { outlines: near.map(({ at, brightMm }) => buildCircle(at, brightMm)), color: VIEW_TONES.seeThrough }, { outlines: near.map(({ at, dimMm }) => buildCircle(at, dimMm)), color: VIEW_TONES.lampBright }];
  },
  sight: function* (scope) {
    const { document, state: { lookout }, session: { stage: { space }, sync: { snapshot: { runtime } } } } = scope.editor;
    if (!lookout.at) return [];
    const sight = buildWorldSight({ space, document, runtime, eyes: [{ at: lookout.at, body: findActorBody(lookout.size), darkvisionFeet: lookout.darkvision }] });
    const tones = { bright: VIEW_TONES.seen, dim: VIEW_TONES.dimlySeen, hidden: VIEW_TONES.dark };
    return yield* paintFloor(scope, (point) => tones[sight.findPointSight(point)]);
  },
  solids: function* ({ editor, centre }) {
    const outlines = { [VIEW_TONES.whole]: [] as Vec3Mm[][], [VIEW_TONES.seeThrough]: [] as Vec3Mm[][], [VIEW_TONES.veil]: [] as Vec3Mm[][] };
    const findGap = ({ at, halfX, halfZ }: Solid) => Math.hypot(at[0] - centre[0], at[2] - centre[2]) - Math.hypot(halfX, halfZ);
    const near = buildSceneSolids(editor.shownNodes, editor.session.sync.snapshot.runtime).map((solid) => ({ solid, gap: findGap(solid) })).filter(({ gap }) => gap < LOOK_REACH_MM).sort((a, b) => a.gap - b.gap).slice(0, MOST_SOLIDS);
    for (const { solid } of near) {
      outlines[findSolidTone(solid)].push(...outlineSolid(solid));
      yield;
    }
    return Object.entries(outlines).map(([color, shapes]) => ({ outlines: shapes, color }));
  },
};

export const buildThingTest = ({ document }: Pick<WorldEditor, "document">) => {
  const things = new Set(document.nodes.filter(({ kind }) => kind === "prop" || kind === "asset").map(({ id }) => id));
  return (id: string) => things.has(id);
};

/// Підлога колом навколо місця, куди дивиться майстер; judge дає барву клітинки або null.
function* paintFloor({ editor, centre: [cx, cy, cz] }: Scope, judge: (point: Vec3Mm) => string | null): Steps<InkShapes[]> {
  const { space } = editor.session.stage;
  const byTone = new Map<string, Vec3Mm[][]>();
  const reach = Math.floor(LOOK_REACH_MM / CELL_MM);
  for (let column = -reach; column <= reach; column += 1) for (let row = -reach; row <= reach; row += 1) {
    if (Math.hypot(column, row) > reach) continue;
    yield;
    const [x, z] = [cx + column * CELL_MM, cz + row * CELL_MM];
    const y = findNearestSurface(space.listSurfaces(x, z), cy, Infinity)?.y;
    const tone = y === undefined ? null : judge([x, y + ASK_ABOVE_MM, z]);
    if (y === undefined || !tone) continue;
    const quads = byTone.get(tone) ?? [];
    quads.push([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([dx, dz]): Vec3Mm => [x + dx * CELL_HALF_MM, y, z + dz * CELL_HALF_MM]));
    byTone.set(tone, quads);
  }
  return [...byTone].map(([color, outlines]) => ({ outlines, color, isFilled: true }));
}

function findSolidTone({ blocks }: Solid) {
  if (!(blocks & BLOCKS_MOVE)) return VIEW_TONES.veil;
  return blocks & BLOCKS_SIGHT ? VIEW_TONES.whole : VIEW_TONES.seeThrough;
}

const ROUND_SIDES = 12;

function outlineSolid(solid: Solid): Vec3Mm[][] {
  const { halfZ, isRound, halfX, bottomBack, bottomFront, topBack, topFront } = solid;
  const base = isRound
    ? Array.from({ length: ROUND_SIDES }, (_, side) => [Math.cos((side / ROUND_SIDES) * Math.PI * 2) * halfX, Math.sin((side / ROUND_SIDES) * Math.PI * 2) * halfX])
    : [[-findHalfX(solid, -halfZ), -halfZ], [findHalfX(solid, -halfZ), -halfZ], [findHalfX(solid, halfZ), halfZ], [-findHalfX(solid, halfZ), halfZ]];
  const lift = (back: number, front: number) => base.map(([x, z]): Vec3Mm => {
    const [px, , pz] = placeLocal(solid.at, solid.yaw, [x, 0, z]);
    return [px, back + (front - back) * ((z + halfZ) / (2 * halfZ)), pz];
  });
  const [bottom, top] = [lift(bottomBack, bottomFront), lift(topBack, topFront)];
  return [bottom, top, ...(isRound ? [] : bottom.map((corner, index) => [corner, top[index]]))];
}

const buildCircle = ([x, y, z]: Vec3Mm, radius: number) => Array.from({ length: 48 }, (_, index): Vec3Mm => [x + Math.cos((index / 24) * Math.PI) * radius, y, z + Math.sin((index / 24) * Math.PI) * radius]);
