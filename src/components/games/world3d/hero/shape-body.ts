import { listBodyMorphs, listTraitMorphs, type HeroBuild, type MorphShare } from "@/rules/world3d/hero-build";
import { fillBack } from "./fill-back";
import type { Figure, HeroCore, HeroLibrary, OpenMorphs } from "./hero-library";

export type Joint = { head: readonly [number, number, number]; tail: readonly [number, number, number] };
export type HeroBody = { spots: Float32Array; joints: Joint[]; height: number };
/// Множники довжини й товщини кісток: так кремезний дварф відрізняється від зменшеної людини.
export type BoneScales = Readonly<Record<string, { long?: number; thick?: number }>>;

export const listFigures = (feminine: number): Figure[] => [...(feminine < 1 ? ["male" as const] : []), ...(feminine > 0 ? ["female" as const] : [])];

/// Тіло в позі спокою: стоїть на нулі, має заданий зріст у метрах.
export function shapeBody(library: HeroLibrary, build: HeroBuild, height: number, scales: BoneScales = {}): HeroBody {
  const { core } = library;
  const spots = core.spots.slice();
  const bodyMorphs = listBodyMorphs(build);
  for (const figure of listFigures(build.feminine)) {
    const pack = library.bodies[figure];
    if (!pack) throw new Error(`Тіло ${figure} не завантажене`);
    applyMorphs(spots, pack, bodyMorphs, figure === "female" ? build.feminine : 1 - build.feminine);
  }
  applyMorphs(spots, library.traits, listTraitMorphs(build.traits));
  stretchBones(spots, core, scales);
  standOnGround(spots, core, height);
  const joints = findJoints(spots, core);
  fillBack(spots, core, build, joints[core.bones.findIndex(({ name }) => name === "neck_01")].head[1]);
  return { spots, joints, height };
}

export function applyMorphs(spots: Float32Array, pack: OpenMorphs, morphs: readonly MorphShare[], scale = 1) {
  if (!scale) return;
  for (const { name, share } of morphs) {
    const layout = pack.morphs[name];
    if (!layout) continue;
    const by = share * scale * pack.step;
    for (let at = layout[0]; at < layout[0] + layout[1]; at += 1) {
      const spot = pack.ids[at] * 3;
      spots[spot] += pack.moves[at * 3] * by;
      spots[spot + 1] += pack.moves[at * 3 + 1] * by;
      spots[spot + 2] += pack.moves[at * 3 + 2] * by;
    }
  }
}

export function findJoints(spots: Float32Array, core: HeroCore): Joint[] {
  return core.bones.map(({ head, tail }) => ({ head: findMiddle(spots, head), tail: findMiddle(spots, tail) }));
}

export function findMiddle(spots: Float32Array, ids: readonly number[]): [number, number, number] {
  const sum: [number, number, number] = [0, 0, 0];
  for (const id of ids) for (let axis = 0; axis < 3; axis += 1) sum[axis] += spots[id * 3 + axis] / ids.length;
  return sum;
}

function stretchBones(spots: Float32Array, core: HeroCore, scales: BoneScales) {
  if (!Object.keys(scales).length) return;
  const joints = findJoints(spots, core);
  const tools = core.bones.map(({ name }, at) => {
    const { long = 1, thick = 1 } = scales[name.replace(/_[lr]$/, "")] ?? {};
    const way = joints[at].tail.map((value, axis) => value - joints[at].head[axis]);
    const length = Math.hypot(...way) || 1;
    return { long, thick, way: way.map((value) => value / length) };
  });
  const moveBy = (bone: number, x: number, y: number, z: number, out: number[]) => {
    const { long, thick, way } = tools[bone];
    const { head } = joints[bone];
    const [dx, dy, dz] = [x - head[0], y - head[1], z - head[2]];
    const along = (dx * way[0] + dy * way[1] + dz * way[2]) * (long - thick);
    out[0] = placed[bone][0] + dx * thick + way[0] * along;
    out[1] = placed[bone][1] + dy * thick + way[1] * along;
    out[2] = placed[bone][2] + dz * thick + way[2] * along;
  };
  const placed: number[][] = [];
  core.bones.forEach(({ parent }, bone) => {
    placed[bone] = [...joints[bone].head];
    if (parent >= 0) moveBy(parent, ...joints[bone].head, placed[bone]);
  });
  const moved = [0, 0, 0];
  for (let spot = 0; spot < spots.length / 3; spot += 1) {
    const [x, y, z] = [spots[spot * 3], spots[spot * 3 + 1], spots[spot * 3 + 2]];
    const sum = [0, 0, 0];
    let total = 0;
    for (let at = spot * 4; at < spot * 4 + 4; at += 1) {
      const share = core.boneShares[at] / 255;
      if (!share) continue;
      moveBy(core.boneIds[at], x, y, z, moved);
      for (let axis = 0; axis < 3; axis += 1) sum[axis] += moved[axis] * share;
      total += share;
    }
    if (total) spots.set(sum.map((value) => value / total), spot * 3);
  }
}

function standOnGround(spots: Float32Array, core: HeroCore, height: number) {
  let [low, high] = [Infinity, -Infinity];
  for (let spot = 0; spot < core.body; spot += 1) {
    low = Math.min(low, spots[spot * 3 + 1]);
    high = Math.max(high, spots[spot * 3 + 1]);
  }
  const scale = height / (high - low);
  for (let at = 0; at < spots.length; at += 3) {
    spots[at] *= scale;
    spots[at + 1] = (spots[at + 1] - low) * scale;
    spots[at + 2] *= scale;
  }
}
