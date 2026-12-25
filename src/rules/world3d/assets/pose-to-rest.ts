import type { FlatModel } from "./flatten-model";
import type { SkeletonMatch } from "./match-skeleton";
import { add, cross, dot, findTurnBetween, multiplyTurns, normalize, NO_TURN, subtract, turnVector, type Turn, type Vector } from "./matrix";
import { listShapes, type FlatPart } from "./read-part";
import { findOwnBone, OWN_BONES } from "./skeleton";

/// heads — де в цієї моделі стоять наші 53 кістки в позі спокою: пропорції лишаються її власними.
export type RiggedModel = { parts: FlatPart[]; heads: Vector[] };
type Rest = { heads: Vector[]; turns: Turn[] };

/// Куди дивиться кістка: на цю дочірню. Тулуб, голова й стопи свого нахилу не змінюють.
const NEXT: Record<string, string> = {
  upperarm: "lowerarm", lowerarm: "hand", thigh: "calf", calf: "foot",
  ...Object.fromEntries(["index", "middle", "pinky", "ring", "thumb"].flatMap((finger) => [[`${finger}_01`, `${finger}_02`], [`${finger}_02`, `${finger}_03`]])),
};
const STEADY = /^(Root|pelvis|spine|clavicle|neck|head|foot|ball)/;
const findNext = (name: string) => (NEXT[name.slice(0, -2)] ? findOwnBone(NEXT[name.slice(0, -2)] + name.slice(-2)) : -1);

/// Переносить модель із її пози (T, A чи іншої) в позу спокою нашого скелета, щоб наші рухи лягли на неї без зламів. null — кістки стоять безглуздо.
export function poseToRest({ parts, bones }: FlatModel, match: SkeletonMatch): RiggedModel | null {
  const turnUpright = findUprightTurn(match, bones.map(({ at }) => at));
  if (!turnUpright) return null;
  const from = OWN_BONES.map((_, own) => (match.own.has(own) ? turnUpright(bones[match.own.get(own)!].at) : null));
  const rest = buildRest(from);
  if (!rest) return null;
  for (const part of parts) moveToRest(part, turnUpright, from, rest, match.bones);
  return standOnFloor(parts, rest.heads);
}

/// Обличчям до +Z, головою вгору: за тазом, головою і стегнами, з точністю до чверті оберту.
function findUprightTurn({ own }: SkeletonMatch, heads: readonly Vector[]): ((spot: Vector) => Vector) | null {
  const find = (name: string) => heads[own.get(findOwnBone(name))!];
  const up = snapToAxis(subtract(find("head"), find("pelvis")));
  const toLeft = subtract(find("thigh_l"), find("thigh_r"));
  const across = dot(toLeft, up);
  const left = snapToAxis([toLeft[0] - up[0] * across, toLeft[1] - up[1] * across, toLeft[2] - up[2] * across]);
  if (!up.some(Boolean) || !left.some(Boolean)) return null;
  const front = cross(left, up);
  return (spot) => [dot(left, spot), dot(up, spot), dot(front, spot)];
}

function snapToAxis(vector: Vector): Vector {
  const longest = vector.reduce((best, value, axis) => (Math.abs(value) > Math.abs(vector[best]) ? axis : best), 0);
  return vector.map((value, axis) => (axis === longest && Math.abs(value) > 1e-6 ? Math.sign(value) : 0)) as Vector;
}

function buildRest(from: readonly (Vector | null)[]): Rest | null {
  const pelvis = from[findOwnBone("pelvis")]!;
  const height = from[findOwnBone("head")]![1] - pelvis[1];
  const scale = height / (OWN_BONES[findOwnBone("head")].head[1] - OWN_BONES[findOwnBone("pelvis")].head[1]);
  const rest: Rest = { heads: [], turns: [] };
  const anchors: number[] = [];
  for (const [own, { name, parent, head }] of OWN_BONES.entries()) {
    const spot = from[own];
    const anchor = parent < 0 ? -1 : anchors[parent];
    anchors.push(spot ? own : anchor);
    rest.heads.push(findRestHead());
    rest.turns.push(findRestTurn());

    function findRestHead(): Vector {
      if (name === "Root") return [0, 0, 0];
      if (spot && anchor < 0) return spot;
      if (spot) return add(rest.heads[anchor], turnVector(rest.turns[anchor], subtract(spot, from[anchor]!)));
      return add(rest.heads[parent], subtract(head, OWN_BONES[parent].head).map((value) => value * scale) as Vector);
    }
    function findRestTurn(): Turn {
      if (STEADY.test(name)) return NO_TURN;
      const held = rest.turns[parent];
      if (name.startsWith("hand")) return findHandTurn(name.slice(-1), from) ?? held;
      const next = findNext(name);
      if (!spot || next < 0 || !from[next]) return held;
      const now = turnVector(held, subtract(from[next]!, spot));
      return multiplyTurns(findTurnBetween(now, subtract(OWN_BONES[next].head, head)), held);
    }
  }
  const hasLimbs = OWN_BONES.every(({ name }, own) => !/^(upperarm|lowerarm|thigh|calf)/.test(name) || Math.hypot(...subtract(from[findNext(name)]!, from[own]!)) > height * 0.05);
  return height > 1e-6 && hasLimbs ? rest : null;
}

/// Кисть повертаємо за двома пальцями одразу: сам лише напрямок не каже, куди дивиться долоня.
function findHandTurn(side: string, from: readonly (Vector | null)[]): Turn | null {
  const [hand, middle, thumb] = [`hand_${side}`, `middle_01_${side}`, `thumb_02_${side}`].map(findOwnBone);
  const [wrist, knuckle, tip] = [from[hand], from[middle], from[thumb]];
  if (!wrist || !knuckle || !tip) return null;
  const own = OWN_BONES[hand].head;
  const reach = findTurnBetween(subtract(knuckle, wrist), subtract(OWN_BONES[middle].head, own));
  const axis = normalize(subtract(OWN_BONES[middle].head, own));
  const flatten = (vector: Vector) => normalize(subtract(vector, axis.map((value) => value * dot(vector, axis)) as Vector));
  const [now, wanted] = [flatten(turnVector(reach, subtract(tip, wrist))), flatten(subtract(OWN_BONES[thumb].head, own))];
  const angle = Math.atan2(dot(cross(now, wanted), axis), dot(now, wanted)) / 2;
  return multiplyTurns([...axis.map((value) => value * Math.sin(angle)), Math.cos(angle)] as Turn, reach);
}

function moveToRest(part: FlatPart, turnUpright: (spot: Vector) => Vector, from: readonly (Vector | null)[], { heads, turns }: Rest, ownOf: readonly number[]) {
  const { joints, weights } = part;
  if (!joints || !weights) return;
  joints.forEach((bone, slot) => (joints[slot] = weights[slot] > 0 ? ownOf[bone] : 0));
  for (const { positions, normals } of listShapes(part)) for (let vertex = 0; vertex < positions.length / 3; vertex += 1) {
    const read = (values: Float32Array) => turnUpright([values[vertex * 3], values[vertex * 3 + 1], values[vertex * 3 + 2]]);
    const [spot, normal] = [read(positions), read(normals)];
    const [moved, turned]: [Vector, Vector] = [[0, 0, 0], [0, 0, 0]];
    for (let slot = vertex * 4; slot < vertex * 4 + 4; slot += 1) {
      const own = joints[slot];
      if (!weights[slot]) continue;
      const placed = add(heads[own], turnVector(turns[own], subtract(spot, from[own]!)));
      const leaned = turnVector(turns[own], normal);
      for (let axis = 0; axis < 3; axis += 1) {
        moved[axis] += placed[axis] * weights[slot];
        turned[axis] += leaned[axis] * weights[slot];
      }
    }
    positions.set(moved, vertex * 3);
    normals.set(normalize(turned), vertex * 3);
  }
}

function standOnFloor(parts: FlatPart[], heads: Vector[]): RiggedModel {
  const pelvis = heads[findOwnBone("pelvis")];
  const floor = parts.reduce((least, { positions }) => positions.reduce((low, value, at) => (at % 3 === 1 && value < low ? value : low), least), Infinity);
  const shift: Vector = [-pelvis[0], -floor, -pelvis[2]];
  for (const { positions } of parts.flatMap(listShapes)) for (let at = 0; at < positions.length; at += 1) positions[at] += shift[at % 3];
  return { parts, heads: heads.map((head, own) => (own ? add(head, shift) : head)) };
}
