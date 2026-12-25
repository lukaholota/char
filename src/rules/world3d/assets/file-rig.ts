import { flatScale, holdPart, listJoints, placePart, readBindMatrices, renameJoints, settleWeights } from "./flatten-model";
import { requireWithin } from "./limits";
import { findNormalMatrix, IDENTITY, invertMatrix, multiply, type Matrix, type Turn, type Vector } from "./matrix";
import { brokenGraph, buildGraph, findHolder, listPlacedPrimitives, type Graph } from "./model-graph";
import type { Clip } from "./read-clips";
import type { OpenModel } from "./read-glb";
import { readMorphs } from "./read-morphs";
import { readPart, type FlatPart } from "./read-part";

export type Place = { move: Vector; turn: Turn; scale: Vector };
export type RigNode = { name: string; parent: number; place: Place | { matrix: Matrix } };
export type RigJoint = { node: number; inverse: Matrix };
/// Власний скелет моделі з її ж рухами. Вузол 0 — обгортка: повертає, масштабує й ставить усе разом.
export type FileRig = { nodes: RigNode[]; joints: RigJoint[]; clips: Clip[] };

const MOST_JOINTS = 255;
const WRAPPER = -1;

/// Сітка лишається там, де її привʼязали до кісток: лише так чужі рухи лягають на неї без зламів. null — рухи у файлі не зачіпають видимих частин.
export function buildFileRig(model: OpenModel, clips: readonly Clip[], place: Place): { parts: FlatPart[]; rig: FileRig } | null {
  const { gltf } = model;
  const graph = buildGraph(gltf);
  const placed = listPlacedPrimitives(gltf, graph, new Set());
  const palette = new Palette();
  const skins = gltf.skins.map(({ joints }, at) => palette.addSkin(joints, readBindMatrices(model, graph, at)));
  const movable = new Map([...listJoints(gltf, graph), ...clips.flatMap(({ tracks }) => tracks.flatMap(({ node, path }) => (path === "weights" ? [] : [node])))].map((node) => [node, node]));
  const morphs = readMorphs(model, placed, new Set());
  const parts = placed.map(({ primitive, node }, at) => {
    const skin = gltf.nodes[node].skin;
    const part = readPart(model, primitive, new Set());
    part.morphs = morphs(at, part);
    if (skin !== undefined && !skins[skin]) throw brokenGraph();
    if (skin !== undefined && part.joints) {
      settleWeights(part, skins[skin].bones.length);
      renameJoints(part, skins[skin].bones);
      if (skins[skin].move) placePart(part, skins[skin].move);
    } else {
      const holder = findHolder(node, graph, movable);
      const bone = palette.addHolder(holder);
      const rest = holder === WRAPPER ? IDENTITY : multiply(graph.worlds[holder], palette.joints[bone].inverse);
      placePart(part, multiply(invert(rest), graph.worlds[node]), findNormalMatrix(graph.worlds[node]).determinant < 0);
      holdPart(part, bone);
    }
    return part;
  });
  requireWithin(palette.joints.length, MOST_JOINTS, "Кісток разом із прикріпленими до них частинами", "Обʼєднайте дрібні частини або приберіть зайві кістки.");
  const rig = buildRig(model, graph, palette.joints, clips, place, new Set(parts.flatMap((part) => (part.morphs ? [part.morphs.node] : []))));
  return rig && { parts, rig };
}

function invert(matrix: Matrix): Matrix {
  const inverse = invertMatrix(matrix);
  if (!inverse) throw flatScale();
  return inverse;
}

/// Перелік кісток, спільний для всіх частин моделі.
class Palette {
  readonly joints: RigJoint[] = [];
  private readonly known = new Map<number, number>();

  /// Одяг і тіло часто мають однакові кістки, але різне місце привʼязки: тоді зсуваємо сітку, а не заводимо кістку вдруге.
  addSkin(nodes: readonly number[], inverses: readonly Matrix[]): { bones: number[]; move: Matrix | null } {
    const shared = nodes.flatMap((node, at) => (this.known.has(node) ? [at] : []));
    const find = (at: number) => this.joints[this.known.get(nodes[at])!].inverse;
    const move = shared.length ? multiply(invert(find(shared[0])), inverses[shared[0]]) : IDENTITY;
    if (!shared.every((at) => isSame(multiply(find(at), move), inverses[at]))) return { bones: nodes.map((node, at) => this.add(node, inverses[at])), move: null };
    const back = invert(move);
    return { bones: nodes.map((node, at) => this.known.get(node) ?? this.add(node, multiply(inverses[at], back))), move: isSame(move, IDENTITY) ? null : move };
  }

  addHolder(node: number): number {
    return this.known.get(node) ?? this.add(node, IDENTITY);
  }

  private add(node: number, inverse: Matrix): number {
    const bone = this.joints.push({ node, inverse }) - 1;
    if (!this.known.has(node)) this.known.set(node, bone);
    return bone;
  }
}
const isSame = (one: Matrix, other: Matrix) => one.every((value, cell) => Math.abs(value - other[cell]) <= 1e-4 * Math.max(1, Math.abs(value)));

function buildRig({ gltf }: OpenModel, { order, parents }: Graph, joints: readonly RigJoint[], clips: readonly Clip[], place: Place, shaped: ReadonlySet<number>): FileRig | null {
  const kept = new Set<number>();
  for (const { node } of joints) for (let at = node; at >= 0 && !kept.has(at); at = parents[at]) kept.add(at);
  const nodes: RigNode[] = [{ name: "Model", parent: -1, place }];
  const ownOf = new Map([[WRAPPER, 0]]);
  for (const node of order.filter((one) => kept.has(one))) {
    const { name, matrix, translation, rotation, scale } = gltf.nodes[node];
    ownOf.set(node, nodes.length);
    nodes.push({ name: name?.slice(0, 80) || `Bone ${node}`, parent: ownOf.get(parents[node])!, place: matrix ? { matrix } : { move: translation as Vector, turn: rotation as Turn, scale: scale as Vector } });
  }
  const taken = new Set<number>();
  const ready = joints.map(({ node, inverse }): RigJoint => {
    const own = ownOf.get(node)!;
    if (!taken.has(own)) return { node: (taken.add(own), own), inverse };
    /// Та сама кістка з іншою привʼязкою: у скелеті glTF вузол не може стояти двічі, тож їй потрібен двійник.
    return { node: nodes.push({ name: `${nodes[own].name} ${nodes.length}`, parent: own, place: { matrix: IDENTITY } }) - 1, inverse };
  });
  const moved = clips.flatMap(({ name, seconds, tracks }): Clip[] => {
    const own = tracks.flatMap((track) => (track.path === "weights" ? (shaped.has(track.node) ? [track] : []) : kept.has(track.node) ? [{ ...track, node: ownOf.get(track.node)! }] : []));
    return own.length ? [{ name, seconds, tracks: own }] : [];
  });
  return moved.length ? { nodes, joints: ready, clips: moved } : null;
}
