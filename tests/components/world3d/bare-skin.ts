import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type BufferGeometry, Matrix4, Ray, Triangle, Vector3 } from "three";
import { Cage, CageLinks, linkChest } from "@/components/games/world3d/hero/cage";
import { findSmoothNormals, measureTorso } from "@/components/games/world3d/hero/compile-hero";
import { loadBody, loadHeroLibrary, type Figure, type HeroLibrary } from "@/components/games/world3d/hero/hero-library";
import { loadHeroPack } from "@/components/games/world3d/hero/hero-pack";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { shapeBody } from "@/components/games/world3d/hero/shape-body";
import { buildWear, type WearPack } from "@/components/games/world3d/hero/tailored-parts";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";

const ROOT = "/world3d/figures";
const CELL = 0.02;
/// У метрах: наскільки тканина може зайти під шкіру; як далеко над нею ще її закриває; те саме під подолом, нижче за HEM.
const [DEEPEST, HIGHEST, SKIRT, HEM] = [0.025, 0.1, 0.6, 0.93];

export const readPublic = async (path: string) => new Response(readFileSync(join(process.cwd(), "public", path)));
export const loadWear = (name: string, detail: number) => loadHeroPack<WearPack>(`${ROOT}/wear/${name}-${detail}.bin`) as Promise<WearPack>;
export const loadHeadHides = async () => (await loadHeroPack<object>(`${ROOT}/head/human-0.bin`)).read("hides");

export async function loadMannequins() {
  const library = await loadHeroLibrary(ROOT);
  library.bodies = { male: await loadBody(ROOT, "male"), female: await loadBody(ROOT, "female") };
  const links = new CageLinks(library.author.spots, library.core.body, 0.03, 0.035, 0.02);
  const chestLinks = linkChest(library.author.spots, library.core.body);
  return { library, dress: (figure: Figure, build?: object) => dressMannequin(library, links, chestLinks, figure, build) };
}

function dressMannequin(library: HeroLibrary, links: CageLinks, chestLinks: CageLinks, figure: Figure, build?: object) {
  const { core, author } = library;
  const { body: usual } = DEFAULT_APPEARANCE;
  const look = buildLookFromRecipe({ ...DEFAULT_APPEARANCE, body: { ...usual, femininity: figure === "female" ? 1 : 0, build: { ...usual.build, ...build } } });
  const body = shapeBody(library, look.build, look.height, look.scales);
  const normals = findSmoothNormals(body.spots, core.corners, core.index);
  const [wide, plain] = [measureTorso(body, core), measureTorso(author, core)];
  const scales = wide.map((value, axis) => value / plain[axis]);
  const cage = new Cage(links, body.spots, scales);
  const chest = look.build.feminine ? new Cage(chestLinks, body.spots, scales) : null;
  return {
    body, normals,
    findCovered: (pack: WearPack) => findCovered(body.spots, normals, finish(buildWear(core, [pack], { body: cage, chest, head: null, feminine: look.build.feminine }, new Matrix4()))),
  };
}

function finish<T>(steps: Generator<void, T>): T {
  for (let step = steps.next(); ; step = steps.next()) if (step.done) return step.value;
}

/// Вершини шкіри, над якими вздовж нормалі є тканина.
function findCovered(spots: Float32Array, normals: Float32Array, cloth: BufferGeometry): Uint8Array {
  const [places, index] = [cloth.getAttribute("position").array, cloth.index!.array];
  const rooms = new Map<string, number[]>();
  const roomOf = (value: number) => Math.floor(value / CELL);
  for (let at = 0; at < index.length; at += 3) {
    const [low, high] = [Math.min, Math.max].map((pick) => [0, 1, 2].map((axis) => roomOf(pick(...[0, 1, 2].map((by) => places[index[at + by] * 3 + axis])))));
    for (let x = low[0]; x <= high[0]; x += 1) for (let y = low[1]; y <= high[1]; y += 1) for (let z = low[2]; z <= high[2]; z += 1) {
      const key = `${x},${y},${z}`;
      const room = rooms.get(key);
      if (room) room.push(at); else rooms.set(key, [at]);
    }
  }
  const [ray, hit, spot, ...corners] = [new Ray(), new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const isCrossed = (at: number, reach: number) => {
    corners.forEach((corner, by) => corner.fromArray(places, index[at + by] * 3));
    return ray.intersectTriangle(corners[0], corners[1], corners[2], false, hit) !== null && hit.distanceTo(ray.origin) <= reach;
  };
  return Uint8Array.from({ length: spots.length / 3 }, (_, at) => {
    ray.direction.fromArray(normals, at * 3).normalize();
    ray.origin.fromArray(spots, at * 3).addScaledVector(ray.direction, -DEEPEST);
    const reach = DEEPEST + (spots[at * 3 + 1] < HEM ? SKIRT : HIGHEST);
    for (let along = 0, last = ""; along <= reach; along += CELL / 8) {
      const key = ray.at(along, spot).toArray().map(roomOf).join();
      if (key !== last && rooms.get(key)?.some((face) => isCrossed(face, reach))) return 1;
      last = key;
    }
    return 0;
  });
}

/// Клапті прихованої шкіри, над жодним кутом яких нема тканини: площа в см² і середина.
export function listHoles({ core }: HeroLibrary, spots: Float32Array, hides: readonly ArrayLike<number>[], covers: readonly ArrayLike<number>[]) {
  const [hidden, covered] = [hides, covers].map((lists) => (corner: number) => lists.some((list) => list[corner]));
  const holes: { area: number; middle: Vector3; corners: Set<number> }[] = [];
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let at = 0; at < core.index.length; at += 3) {
    const face = [0, 1, 2].map((by) => core.corners[core.index[at + by]]);
    if (!face.every((corner) => hidden(corner) && !covered(corner))) continue;
    [a, b, c].forEach((spot, by) => spot.fromArray(spots, face[by] * 3));
    const middle = a.clone().add(b).add(c).divideScalar(3);
    const area = b.sub(a).cross(c.sub(a)).length() * 5000;
    const joined = holes.filter(({ corners }) => face.some((corner) => corners.has(corner)));
    const whole = { area, middle: middle.multiplyScalar(area), corners: new Set(face) };
    for (const hole of joined) {
      whole.area += hole.area;
      whole.middle.add(hole.middle);
      hole.corners.forEach((corner) => whole.corners.add(corner));
      holes.splice(holes.indexOf(hole), 1);
    }
    holes.push(whole);
  }
  return holes.map(({ area, middle }) => ({ area, middle: middle.divideScalar(area) })).sort((one, other) => other.area - one.area);
}

export const markIds = (ids: ArrayLike<number>, count: number) => {
  const marks = new Uint8Array(count);
  for (let at = 0; at < ids.length; at += 1) marks[ids[at]] = 1;
  return marks;
};

/// Площа плеча в см², яку згори видно майже чорною: там стирчить тканина, запечена під іншою.
export function measureDarkShoulders(pack: WearPack) {
  const [step, rests, shades, index] = [0.004, pack.read("rests"), pack.read("shades"), pack.read("index")];
  const [ray, hit, a, b, c, share] = [new Ray(), new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  let dark = 0;
  for (const side of [-1, 1]) for (let x = 0.12; x < 0.2; x += step) for (let z = -0.08; z < 0.08; z += step) {
    ray.set(new Vector3(x * side, 2, z), new Vector3(0, -1, 0));
    let [top, light] = [1.2, 255];
    for (let at = 0; at < index.length; at += 3) {
      const corners = [0, 1, 2].map((by) => index[at + by]);
      [a, b, c].forEach((spot, by) => spot.fromArray(rests, corners[by] * 3).multiplyScalar(pack.offsetStep));
      if (!ray.intersectTriangle(a, b, c, false, hit) || hit.y <= top) continue;
      Triangle.getBarycoord(hit, a, b, c, share);
      top = hit.y;
      light = share.toArray().reduce((sum, part, by) => sum + part * shades[corners[by] * 2], 0);
    }
    if (light < 60) dark += step * step * 1e4;
  }
  return dark;
}
