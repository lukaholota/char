import type { Gltf } from "./gltf-schema";
import { ASSET_LIMITS, AssetRefusal, requireWithin } from "./limits";
import { composeMatrix, IDENTITY, multiply, type Matrix } from "./matrix";

export type Primitive = Gltf["meshes"][number]["primitives"][number];
export type Placed = { primitive: Primitive; node: number };
export type Graph = { parents: number[]; worlds: Matrix[]; order: number[] };
const TRIANGLES = 4;

export function buildGraph({ nodes }: Gltf): Graph {
  const parents = nodes.map(() => -1);
  nodes.forEach(({ children }, parent) => children.forEach((child) => {
    if (!nodes[child] || parents[child] !== -1) throw brokenGraph();
    parents[child] = parent;
  }));
  const worlds: Matrix[] = nodes.map(() => IDENTITY);
  const order: number[] = [];
  let level = parents.flatMap((parent, node) => (parent < 0 ? [node] : []));
  for (let depth = 0; level.length; depth += 1) {
    requireWithin(depth, ASSET_LIMITS.depth, "Вкладених рівнів у моделі", "Застосуйте батьківські перетворення й приберіть зайві порожні обʼєкти.");
    for (const node of level) {
      const { matrix, translation, rotation, scale } = nodes[node];
      const local = matrix ?? composeMatrix(translation, rotation, scale);
      worlds[node] = parents[node] < 0 ? local : multiply(worlds[parents[node]], local);
      if (!worlds[node].every(Number.isFinite)) throw new AssetRefusal("Обʼєкт моделі має нескінченний розмір чи положення. Застосуйте масштаб: Ctrl+A → All Transforms.");
      order.push(node);
    }
    level = level.flatMap((node) => nodes[node].children);
  }
  if (order.length < nodes.length) throw brokenGraph();
  return { parents, worlds, order };
}

export const brokenGraph = () => new AssetRefusal("Обʼєкти моделі замкнено в коло або вкладено двічі. Збережіть файл із Blender ще раз.");

/// Лише те, що видно на сцені файла, і лише поверхні з трикутників.
export function listPlacedPrimitives(gltf: Gltf, graph: Graph, notes: Set<string>): Placed[] {
  const shown = new Set(gltf.scenes[gltf.scene ?? 0]?.nodes ?? graph.parents.flatMap((parent, node) => (parent < 0 ? [node] : [])));
  for (const node of graph.order) if (shown.has(graph.parents[node])) shown.add(node);
  const placed = graph.order.flatMap((node): Placed[] => {
    const { mesh } = gltf.nodes[node];
    return shown.has(node) && mesh !== undefined ? (gltf.meshes[mesh]?.primitives ?? []).map((primitive) => ({ primitive, node })) : [];
  });
  requireWithin(placed.length, ASSET_LIMITS.primitives, "Окремих частин у сцені", "Обʼєднайте їх (Ctrl+J у Blender).");
  const solid = placed.filter(({ primitive }) => primitive.mode === TRIANGLES && primitive.attributes.POSITION !== undefined);
  if (solid.length < placed.length) notes.add("Лінії, точки й смуги трикутників пропущено: лишилися звичайні поверхні.");
  if (!solid.length) throw new AssetRefusal("У моделі немає жодної поверхні з трикутників. Перевірте, що в Blender вибрано потрібні обʼєкти.");
  requireRoom(gltf, solid);
  return solid;
}

/// Рахуємо до читання: одна сітка, розставлена тисячу разів, займає мало у файлі й дуже багато в памʼяті.
function requireRoom({ accessors, materials }: Gltf, placed: readonly Placed[]) {
  const vertices = placed.map(({ primitive }) => accessors[primitive.attributes.POSITION]?.count ?? 0);
  const triangles = placed.map(({ primitive }, at) => Math.floor((primitive.indices === undefined ? vertices[at] : (accessors[primitive.indices]?.count ?? 0)) / 3));
  if (!sum(triangles)) throw new AssetRefusal("У моделі немає жодного трикутника. Перевірте, що в Blender вибрано потрібні обʼєкти.");
  requireWithin(sum(triangles), ASSET_LIMITS.triangles, "Трикутників у моделі", "Спростіть її в Blender модифікатором Decimate.");
  requireWithin(sum(vertices), ASSET_LIMITS.vertices, "Вершин у моделі", "Спростіть її в Blender модифікатором Decimate.");
  if (placed.some(({ primitive: { material } }) => material !== undefined && !materials[material])) throw new AssetRefusal("Файл пошкоджено: частина моделі посилається на матеріал, якого немає. Збережіть його ще раз.");
}
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

/// Найближчий предок (або сам вузол) із переліку; −1 — жодного.
export function findHolder(node: number, { parents }: Graph, boneOf: ReadonlyMap<number, number>): number {
  for (let at = node; at >= 0; at = parents[at]) if (boneOf.has(at)) return boneOf.get(at)!;
  return -1;
}
