import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import type { FlatPart } from "@/rules/world3d/assets/read-part";

/// Наскільки дорожче за зсув коштує зіпсоване освітлення: для одної поверхні і, у частках розміру моделі, для шарів.
const NORMAL_WEIGHTS = [0.5, 0.5, 0.5];
const LAYER_NORMAL_WEIGHT = 0.03;
/// 3 мм на фігурі заввишки 1,8 м: два шари одягу, між якими сантиметр, ще не проходять один крізь одного.
const SAFE_SHIFT = 3 / 1800;
const FINEST_SHIFT = SAFE_SHIFT / 64;
const COARSEST_SHIFT = 0.1;
/// Спрощення рідко влучає рівно в ціль; на стільки більше чи менше трикутників — ще не привід шукати далі.
const CLOSE_ENOUGH = 1.15;
const SEARCH_STEPS = 8;
const SMALLEST_PART = 12;

/// Рівні від найдокладнішого. Кожен ріжемо з вихідної моделі, щоб зсуви не додавалися.
export async function simplifyLevels(parts: readonly FlatPart[], wanted: readonly number[]): Promise<FlatPart[][]> {
  await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
  const cuts = parts.length === 1 ? wanted.map((triangles) => [cutSurface(parts[0], triangles * 3)]) : cutLayers(parts, wanted);
  return cuts.map((cut) => parts.map((part, at) => packVertices(part, cut[at])));
}

export const countTriangles = (parts: readonly FlatPart[]) => parts.reduce((sum, { indices }) => sum + indices.length / 3, 0);
const countIndices = (cut: readonly Uint32Array[]) => cut.reduce((sum, { length }) => sum + length, 0);

/// Одна поверхня ні крізь що не вилізе: від найохайнішого способу до найгрубішого.
function cutSurface({ indices, positions, normals }: FlatPart, target: number): Uint32Array {
  if (indices.length <= target) return indices;
  let best = indices;
  for (const ways of [["Prune"], ["Prune", "Permissive"]] as const) {
    const [lighter] = MeshoptSimplifier.simplifyWithAttributes(best, positions, 3, normals, 3, NORMAL_WEIGHTS, null, target, 1, [...ways]);
    if (lighter.length) best = lighter;
    if (best.length <= target * CLOSE_ENOUGH) return best;
  }
  const [rough] = MeshoptSimplifier.simplifySloppy(indices, positions, 3, null, target, 1);
  return rough.length ? rough : best;
}

/// Усі частини зсуваються не далі за одну спільну межу, інакше піддоспішник вилазить крізь сталь.
/// Коли до бажаної ваги безпечно не дійти, лишаємо більше трикутників; за межу виходимо, лише щоб не перевищити вагу першого рівня.
function cutLayers(parts: readonly FlatPart[], wanted: readonly number[]): Uint32Array[][] {
  const whole = parts.map(({ indices }) => indices);
  if (countIndices(whole) <= wanted[wanted.length - 1] * 3) return wanted.map(() => whole);
  const size = findLongestSide(parts);
  const cutGently = (shift: number) => parts.map((part) => cutLayer(part, shift, size, ["Prune"]));
  const safest = cutGently(SAFE_SHIFT);
  const heaviest = countIndices(safest) <= wanted[0] * 3 ? safest
    : findFinest((shift) => parts.map((part) => cutLayer(part, shift, size, ["Prune", "Permissive"])), wanted[0] * 3, SAFE_SHIFT, COARSEST_SHIFT);
  return wanted.map((triangles) => {
    if (countIndices(whole) <= triangles * 3) return whole;
    return countIndices(heaviest) >= triangles * 3 ? heaviest : findFinest(cutGently, triangles * 3, FINEST_SHIFT, SAFE_SHIFT, heaviest);
  });
}

function findLongestSide(parts: readonly FlatPart[]): number {
  const lowest = [Infinity, Infinity, Infinity], highest = [-Infinity, -Infinity, -Infinity];
  for (const { positions } of parts) positions.forEach((value, at) => {
    lowest[at % 3] = Math.min(lowest[at % 3], value);
    highest[at % 3] = Math.max(highest[at % 3], value);
  });
  return Math.max(...highest.map((value, axis) => value - lowest[axis]));
}

/// Найменший зсув, за якого модель уже вкладається в запас.
function findFinest(cut: (shift: number) => Uint32Array[], target: number, finest: number, coarsest: number, best = cut(coarsest)): Uint32Array[] {
  for (let step = 0; step < SEARCH_STEPS && countIndices(best) * CLOSE_ENOUGH < target; step += 1) {
    const middle = Math.sqrt(finest * coarsest);
    const next = cut(middle);
    if (countIndices(next) <= target) [best, coarsest] = [next, middle];
    else finest = middle;
  }
  return best;
}

function cutLayer({ indices, positions, normals }: FlatPart, shift: number, size: number, ways: ("Prune" | "Permissive")[]): Uint32Array {
  /// Бібліотека міряє нормалі від розміру частини, а межа тут одна на всю модель.
  const weight = LAYER_NORMAL_WEIGHT * size / (MeshoptSimplifier.getScale(positions, 3) || size);
  const fewest = shift > SAFE_SHIFT ? Math.min(indices.length, SMALLEST_PART * 3) : 0;
  return MeshoptSimplifier.simplifyWithAttributes(indices, positions, 3, normals, 3, [weight, weight, weight], null, fewest, shift * size, ["ErrorAbsolute", ...ways])[0];
}

function packVertices(part: FlatPart, kept: Uint32Array): FlatPart {
  const indices = kept.slice();
  const [places, count] = MeshoptEncoder.reorderMesh(indices, true, true);
  const pick = <Values extends Float32Array | Uint16Array>(from: Values | null, width: number): Values | null => {
    if (!from) return null;
    const to = new (from.constructor as new (length: number) => Values)(count * width);
    places.forEach((place, at) => {
      if (place !== 0xffffffff) for (let step = 0; step < width; step += 1) to[place * width + step] = from[at * width + step];
    });
    return to;
  };
  return {
    material: part.material, indices, positions: pick(part.positions, 3)!, normals: pick(part.normals, 3)!,
    uvs: pick(part.uvs, 2), colors: pick(part.colors, 4), joints: pick(part.joints, 4), weights: pick(part.weights, 4),
    morphs: part.morphs && { ...part.morphs, shapes: part.morphs.shapes.map(({ positions, normals }) => ({ positions: pick(positions, 3)!, normals: pick(normals, 3)! })) },
  };
}
