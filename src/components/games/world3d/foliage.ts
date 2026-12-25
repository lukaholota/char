import { Color, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Material } from "three";
import { findNoise } from "@/rules/world3d/templates/terrain";
import type { Biome, TerrainPaint } from "@/rules/world3d/nodes";
import type { Ground } from "./build-terrain";
import { findRim, findRimHeight } from "./build-outskirts";
import { buildCoverShapes, COVER_SPECIES, findCoverMix, findSprig, ROCK_EDGE, type CoverName, type CoverShape } from "./cover-species";
import { findPlantTone } from "./biome-looks";
import { createDice, type Dice } from "./mesh-writer";

const PATCH = 16;
/// У скільки разів латка ширша: рідкісних рослин мало, а тінь куща ще й подвоює виклики малювання.
const SPREAD: Partial<Record<CoverShape, number>> = { bush: 4, sapling: 4, stones: 4, rosette: 4, bloom: 3, reeds: 2, rubble: 2, crag: 2, ledge: 2 };
/// Далі за цю межу, метри, пучок малюється без частини похилих пер: вони зливаються з килимом.
const FAR_COVER = 8;
const STEP = 0.5;
const PLANTS_PER_METER = 3.2;
/// За краєм карти рослини рідшають, а не обриваються по лінійці.
const FRINGE = 26;
/// Очерет і квіти ростуть гуртами, решта — упереміш.
const GREGARIOUS: ReadonlySet<CoverName> = new Set(["reed", "tussock", "heath", "daisy", "dandelion", "violet", "marigold", "tallFern", "sapling", "thicket", "boulder", "slab", "rubble"]);
const WADING: ReadonlySet<CoverName> = new Set(["reed", "hummock"]);
/// Тінь від карток суцільна: у куща вона й має бути плямою, а траві задорога.
const SHADY: ReadonlySet<CoverShape> = new Set(["crag", "ledge", "rubble", "bush", "sapling"]);
/// Похил разом із розкидом висоти: пучки й камені не стоять рівно, наче кеглі.
const LEANS: Partial<Record<CoverShape, number>> = { tuft: 1, clump: 1, crag: 1.5, rubble: 1.3, ledge: 0.4, stones: 1.2 };
const NAMES = Object.keys(COVER_SPECIES) as CoverName[];

export type Plant = { name: CoverName; x: number; y: number; z: number; turn: number; size: number; squeeze: number; stretch: number; tone: number; dry: number; reach: number; soil: TerrainPaint; biome: Biome | null };
export type IsCovered = (x: number, y: number, z: number) => boolean;

/// Кожна клітинка світу має власний «кубик»: правка стежки не пересаджує решту луки.
export function plantCover(ground: Ground, limit: number, isCovered: IsCovered): Plant[] {
  if (!ground.edge) return [];
  const { minX, minZ, maxX, maxZ } = ground.edge;
  const share = Math.min(1, limit / ((maxX - minX) * (maxZ - minZ) * PLANTS_PER_METER));
  const plants: Plant[] = [];
  for (let row = Math.floor((minZ - FRINGE) / STEP); row * STEP < maxZ + FRINGE; row += 1)
    for (let column = Math.floor((minX - FRINGE) / STEP); column * STEP < maxX + FRINGE; column += 1) {
      const plant = plantCell(ground, column, row, share, isCovered);
      if (plant) plants.push(plant);
    }
  return plants;
}

function plantCell(ground: Ground, column: number, row: number, share: number, isCovered: IsCovered): Plant | null {
  const dice = createDice((Math.imul(column, 73856093) ^ Math.imul(row, 19349663) ^ Math.imul(ground.findGrowth((column + 0.5) * STEP, (row + 0.5) * STEP).seed, 83492791)) >>> 0);
  const [x, z, chance] = [(column + dice.roll()) * STEP, (row + dice.roll()) * STEP, dice.roll()];
  if (chance > share * 2) return null;
  const [nearX, nearZ] = [x + dice.between(-0.6, 0.6), z + dice.between(-0.6, 0.6)];
  const rim = findRim(ground.edge!, x, z);
  const [rootX, rootZ] = rim.far ? mirrorInside(ground, nearX, nearZ) : [nearX, nearZ];
  const paint = ground.findPaint(rootX, rootZ);
  if (!paint) return null;
  const found = ground.map!.readTraits(rim.x, rim.z);
  const gap = 1 + findNoise(x - 21, z + 13, 1.9) * 1.5;
  const traits = { ...found, sheltered: found.sheltered * gap };
  const growth = ground.findGrowth(rootX, rootZ);
  const isEdging = paint === "rock" && traits.damp < 0.45 && isByGreen(ground, rootX, rootZ);
  const { density, plants } = isEdging ? ROCK_EDGE : findCoverMix(paint, traits, growth.biome);
  const crowd = (1 + findNoise(x + 40, z - 17, 5.5) * 0.45) * (found.sheltered > 0.3 || found.damp > 0.45 ? Math.min(1, Math.max(0, gap)) : 1);
  if (chance > share * Math.min(1, density * crowd) * growth.share * (1 - rim.far / FRINGE) ** 2.5) return null;
  const y = rim.far ? findRimHeight(ground, x, z, rim) : ground.findHeight(x, z);
  if (y === null || [[0.5, 0], [0, 0.5]].some(([dx, dz]) => Math.abs((ground.findHeight(rim.x + dx, rim.z + dz) ?? y) - (rim.far ? ground.findHeight(rim.x, rim.z) ?? y : y)) > 0.42)) return null;
  const name = chooseSpecies(plants, x, z, dice);
  if (traits.damp > 0.985 && (name !== "reed" || !isByShore(ground, x, z))) return null;
  if (traits.pool > 0.4 && !WADING.has(name)) return null;
  if (isCovered(x, y, z)) return null;
  const size = dice.between(0.55, 1.45) * (1 + findNoise(x - 9, z + 31, 4.5) * 0.42) * (share < 0.6 ? 1.2 : 1) * (isEdging ? 0.6 : 1);
  const soil = blendSoil(rim.far ? paint : ground.findPaint(x, z) ?? paint, ground.findPaint(rootX + dice.between(-2, 2), rootZ + dice.between(-2, 2)));
  return { name, x, y: ROCKY.has(COVER_SPECIES[name].shape) ? findLowest(ground, x, y, z) : y, z, biome: growth.biome, soil, turn: dice.roll() * 6.283, size, squeeze: dice.between(0.8, 1.2), stretch: dice.between(0.62, 1.45), tone: dice.between(0.82, 1.14) * (name === "stones" ? 1 - traits.damp * 0.45 : 1), dry: soil === "autumn" ? 0.7 : soil === "meadow" ? 0.3 : 0, reach: COVER_SPECIES[name].reach * (COVER_SPECIES[name].shape === "bloom" ? 1 - rim.far / FRINGE : 1) * dice.between(0.5, 1.15) * (share < 0.6 && COVER_SPECIES[name].shape !== "bloom" ? 0.68 : 0.86) };
}

/// Камінь на схилі сідає за нижнім краєм, інакше під ним видно щілину.
const ROCKY: ReadonlySet<CoverShape> = new Set(["crag", "ledge", "rubble"]);
const findLowest = (ground: Ground, x: number, y: number, z: number) => Math.min(y, ...[[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].map(([dx, dz]) => Math.max(y - 0.4, ground.findHeight(x + dx, z + dz) ?? y)));

const LAWNS: ReadonlySet<TerrainPaint | null> = new Set(["grass", "meadow"]);
/// Біля межі двох трав стебла перемішано: з однакового тону по клітинку складалася б рівна лінія.
const blendSoil = (own: TerrainPaint, near: TerrainPaint | null): TerrainPaint => (LAWNS.has(own) && LAWNS.has(near) ? near! : own);

function mirrorInside({ edge }: Ground, x: number, z: number): readonly [number, number] {
  const { minX, minZ, maxX, maxZ } = edge!;
  const mirror = (at: number, min: number, max: number) => (at < min ? 2 * min - at : at >= max ? 2 * max - at - 0.001 : at);
  return [mirror(x, minX, maxX), mirror(z, minZ, maxZ)];
}

const GREENERY: ReadonlySet<TerrainPaint | null> = new Set(["grass", "meadow", "moss", "autumn"]);
const isByGreen = (ground: Ground, x: number, z: number) => [[0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]].some(([dx, dz]) => GREENERY.has(ground.findPaint(x + dx, z + dz)));

const isByShore = (ground: Ground, x: number, z: number) => [[0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]].some(([dx, dz]) => ground.map!.readTraits(x + dx, z + dz).damp < 0.97);

/// Кожен вид любить свої місця: власний повільний шум збирає його в острівці.
function chooseSpecies(plants: Partial<Record<CoverName, number>>, x: number, z: number, dice: Dice): CoverName {
  const weights = NAMES.map((name, index) => {
    const liking = 0.5 + findNoise(x + index * 57.3, z - index * 31.7, 3.4 + (index % 3)) * 1.5;
    return !plants[name] || (name === "stones" && liking < 0.95) ? 0 : plants[name] * (GREGARIOUS.has(name) ? Math.max(0, liking) ** 5 : Math.max(0.04, liking) ** 2);
  });
  let left = dice.roll() * weights.reduce((sum, weight) => sum + weight, 0);
  return NAMES[Math.max(0, weights.findIndex((weight) => (left -= weight) <= 0))];
}

/// Менше рослин просить лише легкий профіль: йому й самі рослини простіші.
const RICH_FROM = 10_000;
/// Одна латка однієї форми — один виклик малювання; дальні рослини відкидаються ще до відеокарти.
export function growGrass(ground: Ground, material: Material, limit: number, isCovered: IsCovered): InstancedMesh[] {
  const patches = new Map<string, Plant[]>();
  for (const plant of plantCover(ground, limit, isCovered)) {
    const { shape } = COVER_SPECIES[plant.name];
    const size = PATCH * (SPREAD[shape] ?? 1);
    const key = `${shape}:${Math.floor(plant.x / size)}:${Math.floor(plant.z / size)}`;
    const patch = patches.get(key);
    if (patch) patch.push(plant);
    else patches.set(key, [plant]);
  }
  const shapes = buildCoverShapes(limit < RICH_FROM);
  return [...patches].map(([key, plants]) => buildPatch(shapes, key.split(":")[0] as CoverShape, material, plants.sort((left, right) => right.reach - left.reach)));
}

const [UP, SIDE] = [new Vector3(0, 1, 0), new Vector3(1, 0, 0)];

function buildPatch(shapes: Record<CoverShape, BufferGeometry>, shape: CoverShape, material: Material, plants: readonly Plant[]): InstancedMesh {
  const geometry = shapes[shape].clone();
  const sprigs = new Float32Array(plants.length * 4);
  const mesh = new InstancedMesh(geometry, material, plants.length);
  const [place, at, turn, lean, scale, tint] = [new Matrix4(), new Vector3(), new Quaternion(), new Quaternion(), new Vector3(), new Color()];
  plants.forEach((plant, index) => {
    const species = COVER_SPECIES[plant.name];
    const width = species.width * plant.size;
    const [red, green, blue] = findPlantTone(plant.biome);
    mesh.setMatrixAt(index, place.compose(at.set(plant.x, plant.y, plant.z), lean.setFromAxisAngle(SIDE, (LEANS[shape] ?? 0) * (plant.squeeze - 1)).premultiply(turn.setFromAxisAngle(UP, plant.turn)), scale.set(width, species.height * plant.size * plant.squeeze, width * plant.stretch)));
    mesh.setColorAt(index, tint.setRGB(species.tint[0] * red * (1 + plant.dry * 0.5), species.tint[1] * green * (1 + plant.dry * 0.12), species.tint[2] * blue * (1 - plant.dry * 0.3)).multiplyScalar(plant.tone));
    sprigs.set([...findSprig(species, plant.soil, plant.biome), plant.reach], index * 4);
  });
  geometry.setAttribute("sprig", new InstancedBufferAttribute(sprigs, 4));
  mesh.receiveShadow = true;
  mesh.castShadow = SHADY.has(shape);
  mesh.computeBoundingSphere();
  mesh.addEventListener("dispose", () => geometry.dispose());
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    const near = Math.max(0, mesh.boundingSphere!.center.distanceTo(camera.position) - mesh.boundingSphere!.radius);
    mesh.count = countSeen(plants, near);
    geometry.setDrawRange(0, near > FAR_COVER ? geometry.userData.farVertices ?? Infinity : Infinity);
  };
  return mesh;
}

function countSeen(plants: readonly Plant[], near: number): number {
  let [low, high] = [0, plants.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (plants[middle].reach > near) low = middle + 1;
    else high = middle;
  }
  return low;
}
