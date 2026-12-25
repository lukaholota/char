import type { Gltf } from "./gltf-schema";
import { ASSET_LIMITS, AssetRefusal, requireWithin } from "./limits";
import { brokenGraph } from "./model-graph";
import { readAccessor } from "./read-accessor";
import type { OpenModel } from "./read-glb";

const WIDTHS = { translation: 3, rotation: 4, scale: 3, weights: 1 } as const;
export type TrackPath = keyof typeof WIDTHS;
/// node — номер вузла: у прочитаному файлі свій, у готовому скелеті (FileRig) — його власний.
export type Track = { node: number; path: TrackPath; times: Float32Array; values: Float32Array; mode: "LINEAR" | "STEP" | "CUBICSPLINE" };
export type Clip = { name: string; seconds: number; tracks: Track[] };

const STILL = 1e-5;
const isPath = (path: string): path is TrackPath => Object.hasOwn(WIDTHS, path);

/// Рухи з файла. Доріжки, які нічого не міняють, відпадають, тож кліп самої пози спокою рухом не вважається.
export function readClips(model: OpenModel): Clip[] {
  const { animations } = model.gltf;
  requireWithin(animations.length, ASSET_LIMITS.clips, "Анімацій у файлі", "Лишіть потрібні: спокій, ходьбу, удар, чари.");
  requireNumbers(model.gltf);
  const names = new Set<string>();
  return animations.flatMap((animation, at): Clip[] => {
    const seen = new Set<string>();
    const tracks = animation.channels.flatMap(({ sampler, target }): Track[] => {
      const { node, path } = target;
      if (node === undefined || !isPath(path) || seen.has(`${node}:${path}`)) return [];
      seen.add(`${node}:${path}`);
      const track = readTrack(model, animation.samplers[sampler], node, path);
      return track ? [track] : [];
    });
    const seconds = Math.max(0, ...tracks.map(({ times }) => times[times.length - 1]));
    if (!tracks.length || !seconds) return [];
    requireWithin(seconds, ASSET_LIMITS.clipSeconds, "Секунд в одній анімації", "Розріжте її на окремі рухи.");
    return [{ name: nameClip(animation.name, at, names), seconds: Math.round(seconds * 1000) / 1000, tracks }];
  });
}

/// Рахуємо за каналами, а не за семплерами: спільний семплер читається для кожного каналу окремо.
function requireNumbers({ animations, accessors }: Gltf) {
  const count = (at: number | undefined) => accessors[at ?? -1]?.count ?? 0;
  const numbers = animations.reduce((sum, { channels, samplers }) => channels.reduce((all, { sampler }) => all + count(samplers[sampler]?.input) + count(samplers[sampler]?.output) * 4, sum), 0);
  requireWithin(numbers, ASSET_LIMITS.clipNumbers, "Чисел в усіх анімаціях разом", "Приберіть зайві анімації або вимкніть Always Sample Animations у Blender.");
}

function nameClip(raw: string | undefined, at: number, names: Set<string>): string {
  const clean = raw?.replace(/[\p{C}\s]+/gu, " ").trim().slice(0, 80) || `Рух ${at + 1}`;
  let name = clean;
  for (let copy = 2; names.has(name); copy += 1) name = `${clean} ${copy}`;
  names.add(name);
  return name;
}

function readTrack(model: OpenModel, sampler: Gltf["animations"][number]["samplers"][number] | undefined, node: number, path: TrackPath): Track | null {
  const target = model.gltf.nodes[node];
  if (!target || !sampler) throw brokenGraph();
  const width = path === "weights" ? countShapes(model.gltf, target.mesh) : WIDTHS[path];
  /// Матрицю вузла анімувати не можна, а форми без сітки нема до чого прикласти.
  if (!width || (path !== "weights" && target.matrix)) return null;
  const times = Float32Array.from(readAccessor(model, sampler.input, ["SCALAR"], "час анімації").values);
  const values = Float32Array.from(readAccessor(model, sampler.output, [path === "weights" ? "SCALAR" : path === "rotation" ? "VEC4" : "VEC3"], "рух анімації").values);
  if (times[0] < 0 || times.some((time, at) => at > 0 && time <= times[at - 1])) throw new AssetRefusal("Файл пошкоджено: кадри анімації йдуть не за порядком. Збережіть його ще раз.");
  if (values.length !== times.length * width * (sampler.interpolation === "CUBICSPLINE" ? 3 : 1)) throw new AssetRefusal("Файл пошкоджено: в анімації кадрів одна кількість, а положень інша. Збережіть його ще раз.");
  if (path === "rotation" && sampler.interpolation !== "CUBICSPLINE") straightenTurns(values);
  const rest = path === "weights" ? new Array<number>(width).fill(0).map((_, at) => (target.weights ?? model.gltf.meshes[target.mesh!].weights)?.[at] ?? 0) : target[path];
  return dropRepeats({ node, path, times, values, mode: sampler.interpolation }, width, rest);
}

const countShapes = ({ meshes }: Gltf, mesh: number | undefined) => meshes[mesh ?? -1]?.primitives[0]?.targets.length ?? 0;

function straightenTurns(values: Float32Array) {
  for (let at = 0; at < values.length; at += 4) {
    const length = Math.hypot(values[at], values[at + 1], values[at + 2], values[at + 3]);
    if (length < 1e-6) values.set([0, 0, 0, 1], at);
    else for (let step = 0; step < 4; step += 1) values[at + step] /= length;
  }
}

/// Blender пише кожну кістку в кожному кадрі, хоч більшість стоїть: таким досить першого й останнього кадру.
function dropRepeats(track: Track, width: number, rest: readonly number[]): Track | null {
  const { times, values, mode } = track;
  if (mode === "CUBICSPLINE" || values.some((value, at) => Math.abs(value - values[at % width]) > STILL)) return track;
  if (rest.every((value, at) => Math.abs(value - values[at]) <= STILL)) return null;
  if (times.length <= 2) return track;
  return { ...track, times: Float32Array.of(times[0], times[times.length - 1]), values: Float32Array.of(...values.subarray(0, width), ...values.subarray(0, width)) };
}
