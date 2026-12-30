import { Color, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Material } from "three";
import { findNoise, smooth } from "@/rules/world3d/templates/terrain";
import type { Biome, TerrainPaint } from "@/rules/world3d/nodes";
import { finishSteps, type Steps } from "@/rules/world3d/movement/steps";
import { isUnderVault, type Ground } from "./build-terrain";
import { findRim, findRimHeight } from "./build-outskirts";
import { buildCoverShapes, COVER_SPECIES, findCoverMix, findSprig, MOWN, PAVED_EDGE, ROCK_EDGE, type Mix, type CoverName, type CoverShape } from "./cover-species";
import type { GroundTraits } from "./ground-map";
import { findPlantTone } from "./biome-looks";
import { findChangesSteps, isTouched, watchReads } from "./grass-plots";
import { createDice, type Dice } from "./mesh-writer";
import { findLowest, fringeRimsSteps, isDrowned, strewTalusSteps } from "./talus";
import { plantUndergrowth } from "./undergrowth";

const PATCH = 20;
/// У скільки разів латка ширша: рідкісних рослин мало, а тінь куща ще й подвоює виклики малювання.
const SPREAD: Partial<Record<CoverShape, number>> = { bush: 8, spray: 8, brushwood: 8, sapling: 8, crag: 8, ledge: 8, rubble: 4, stones: 4, rosette: 4, bloom: 4, reeds: 4 };
/// Далі за цю межу, метри, пучок малюється без частини похилих пер: вони зливаються з килимом.
const FAR_COVER = 8;
const STEP = 0.5;
/// Ділянка перевирощування, у клітинках рослин: вісім метрів від нуля світу.
const PLOT = 16;
const PLANTS_PER_METER = 3;
/// За краєм карти рослини рідшають, а не обриваються по лінійці.
const FRINGE = 12;
const findFringe = (far: number) => (1 - far / 26) ** 2.5 * (1 - smooth(4, FRINGE, far));
/// Очерет і квіти ростуть гуртами, решта — упереміш.
const GREGARIOUS: ReadonlySet<CoverName> = new Set(["tussock", "heath", "daisy", "dandelion", "violet", "marigold", "fern", "tallFern", "thicket", "boulder", "slab", "rubble"]);
const WADING: ReadonlySet<CoverName> = new Set(["reed", "hummock"]);
/// Під водою росте лише водяне: решта стирчала б крізь гладь. Каміння лежить і на мілині.
export const isSoaked = (ground: Ground, plant: Plant) => !WADING.has(plant.name) && !ROCKY.has(COVER_SPECIES[plant.name].shape) && COVER_SPECIES[plant.name].shape !== "stones" && isDrowned(ground, { ...plant, size: 0 }, 0.02);
/// Тінь від карток суцільна: у куща вона й має бути плямою, а траві задорога.
const SHADY: ReadonlySet<CoverShape> = new Set(["crag", "bush"]);
/// Похил разом із розкидом висоти: пучки й камені не стоять рівно, наче кеглі.
const LEANS: Partial<Record<CoverShape, number>> = { tuft: 1, clump: 1, crag: 1.5, rubble: 1.3, ledge: 0.4, stones: 1.2, rosette: 1.4 };
/// Прогалину між гуртами вкриває лише низьке: решта видів тримається гурту.
const LOW_COVER: ReadonlySet<CoverName> = new Set(["short", "clover", "stones", "violet", "dandelion", "slab", "boulder", "rubble"]);
const FIXED_SIZE: ReadonlySet<CoverShape> = new Set(["crag", "ledge", "rubble", "stones", "bush", "spray", "brushwood", "sapling", "reeds"]);
/// У гурті багато дрібних і кілька великих: однакові папороті й квіти читалися б відбитками.
const UNEVEN: ReadonlySet<CoverShape> = new Set(["rosette", "bloom"]);
const NAMES = Object.keys(COVER_SPECIES) as CoverName[];

export type Plant = { name: CoverName; x: number; y: number; z: number; turn: number; size: number; squeeze: number; stretch: number; tone: number; dry: number; reach: number; soil: TerrainPaint; biome: Biome | null; mown?: number };
export type IsCovered = (x: number, y: number, z: number) => boolean;

type Plot = { tiles: ReadonlySet<number>; plants: readonly Plant[] };
type Patch = { plants: readonly Plant[]; mesh: InstancedMesh };
/// Уся вирощена трава й те, з чого вона виросла: за цим наступна правка перевирощує лише зачеплене.
export type Meadow = { ground: Ground; limit: number; share: number; shapes: Record<CoverShape, BufferGeometry>; plots: ReadonlyMap<string, Plot>; patches: ReadonlyMap<string, Patch> };

export const plantCover = (ground: Ground, limit: number, isCovered: IsCovered, taken = 0): Plant[] =>
  ground.edge ? [...finishSteps(growPlotsSteps(ground, findShare(ground.edge, limit, taken))).values()].flatMap(({ plants }) => plants).filter(({ x, y, z }) => !isCovered(x, y, z)) : [];

/// Густота йде сходинками по чотири відсотки: інакше один новий камінь під стіною змінив би межу для кожної рослини світу.
function findShare({ minX, minZ, maxX, maxZ }: NonNullable<Ground["edge"]>, limit: number, taken: number): number {
  const most = (maxX - minX) * (maxZ - minZ) * PLANTS_PER_METER;
  const share = Math.max(0.35 * Math.min(1, limit / most), (Math.min(most, limit) - taken) / most);
  return 2 ** (Math.floor(Math.log2(share) * 16) / 16);
}

function* growPlotsSteps(ground: Ground, share: number, before?: Meadow): Steps<Map<string, Plot>> {
  const { minX, minZ, maxX, maxZ } = ground.edge!;
  const [first, last] = [[minX, minZ].map((from) => Math.floor((from - FRINGE) / STEP)), [maxX, maxZ].map((to) => Math.ceil((to + FRINGE) / STEP))];
  const changes = before?.share === share ? yield* findChangesSteps(before.ground, ground) : null;
  const watched = watchReads(ground);
  const plots = new Map<string, Plot>();
  for (let plotRow = Math.floor(first[1] / PLOT); plotRow * PLOT < last[1]; plotRow += 1)
    for (let plotColumn = Math.floor(first[0] / PLOT); plotColumn * PLOT < last[0]; plotColumn += 1) {
      const key = `${plotColumn}:${plotRow}`;
      const old = changes && before!.plots.get(key);
      if (old && !isTouched(old.tiles, changes)) {
        plots.set(key, old);
        continue;
      }
      const plants: Plant[] = [];
      const tiles = watched.startNotes();
      for (let row = Math.max(first[1], plotRow * PLOT); row < Math.min(last[1], (plotRow + 1) * PLOT); row += 1) {
        for (let column = Math.max(first[0], plotColumn * PLOT); column < Math.min(last[0], (plotColumn + 1) * PLOT); column += 1) {
          const plant = plantCell(watched.ground, column, row, share);
          if (plant) plants.push(plant);
        }
        yield;
      }
      plots.set(key, { tiles, plants });
    }
  return plots;
}

/// Висока трава займає три чверті землі, а між куртинами через 10–14 м лежать низькі прогалини: нуль — прогалина, одиниця — серце куртини. Дрібна хвиля рве край, щоб гурт не був овалом.
export const findFlock = (x: number, z: number) => smooth(-0.85, 0.1, findNoise(x + 40, z - 17, 3.6) + findNoise(x - 63, z + 29, 0.8) * 0.2);
/// Нижче цього берег річки земляний, а не камʼяний: спільне для шейдера й скельної шкіри.
export const EARTHEN_FLOCK = 0.93;
/// Та сама хвиля для шейдера: під гуртом земля темніша, у прогалині світліша й суха.
export const FLOCK_SHADER = /* glsl */ `
float findWave(vec2 p){ return (sin(p.x*1.7+sin(p.y*1.3)*1.1)+sin(p.y*2.1+sin(p.x*.9)*1.4)+sin((p.x+p.y)*.7))/3.; }
float findFlock(vec2 p){ return smoothstep(-.85,.1,findWave((p+vec2(40.,-17.))/3.6)+findWave((p+vec2(-63.,29.))/.8)*.2); }`;

/// Коли рослин мало, вони стоять купами: по одній вони читаються клаптями на голій землі.
const CROWDED = 0.6;
const PULLED = 0.14;
function findGathered(x: number, z: number, share: number): number {
  const edge = 0.83 - (1.5 * share) / CROWDED;
  return CROWDED * smooth(edge - 0.15, edge + 0.15, findNoise(x + 7, z - 41, 2.4));
}
/// Поза купами рослини ще тримаються країв: стін, тину, каменів, узбіч і гребенів.
const findPull = ({ sheltered, bare, hollow }: GroundTraits) => Math.max(smooth(0.2, 0.45, sheltered), smooth(0.08, 0.2, bare) * smooth(0.55, 0.4, bare), smooth(0.47, 0.36, hollow));

/// Кожна клітинка світу має власний «кубик»: правка стежки не пересаджує решту луки.
function plantCell(ground: Ground, column: number, row: number, share: number): Plant | null {
  const dice = createDice((Math.imul(column, 73856093) ^ Math.imul(row, 19349663) ^ Math.imul(ground.findGrowth((column + 0.5) * STEP, (row + 0.5) * STEP).seed, 83492791)) >>> 0);
  const [x, z, chance] = [(column + dice.roll()) * STEP, (row + dice.roll()) * STEP, dice.roll()];
  const gathered = share < CROWDED ? findGathered(x, z, share) : share;
  if (chance > Math.max(gathered, share < CROWDED ? PULLED : 0) * 2) return null;
  const [nearX, nearZ] = [x + dice.between(-0.6, 0.6), z + dice.between(-0.6, 0.6)];
  const rim = findRim(ground.edge!, x, z);
  const [rootX, rootZ] = rim.far ? mirrorInside(ground, nearX, nearZ) : [nearX, nearZ];
  const paint = ground.findPaint(rootX, rootZ);
  if (!paint) return null;
  const found = ground.map!.readTraits(rim.x, rim.z);
  const growth = ground.findGrowth(rootX, rootZ);
  const around = (share < CROWDED ? Math.max(gathered, PULLED * findPull(found)) : share) * growth.share * findFringe(rim.far);
  /// Добір виду лише зменшує шанс, тож дві третини клітинок відпадають ще до нього.
  if (chance > around) return null;
  const gap = 1 + findNoise(x - 21, z + 13, 1.9) * 1.5;
  const traits = { ...found, sheltered: found.sheltered * gap };
  const mown = ground.findMown?.(x, z) ?? 0;
  const isEdging = paint === "rock" && traits.damp < 0.45 && isNextTo(ground, GREENERY, rootX, rootZ);
  const isByPaving = paint !== "cobble" && isNextTo(ground, PAVED, rootX, rootZ);
  const isAtLawn = !mown && isByLawn(ground, x, z);
  const { density, plants } = mown ? MOWN : isByPaving ? PAVED_EDGE : isEdging ? ROCK_EDGE : lowerByLawn(isAtLawn, gatherReeds(findCoverMix(paint, traits, growth.biome), x, z));
  /// Попід стінами ніхто не ходить і не косить: там прогалин немає.
  const flock = Math.max(findFlock(x, z), smooth(0.2, 0.45, found.sheltered) * 0.8);
  const crowd = (0.45 + 0.68 * flock) * (found.sheltered > 0.3 || found.damp > 0.45 ? Math.min(1, Math.max(0, gap)) : 1);
  if (chance > around * Math.min(1, density * crowd)) return null;
  const y = rim.far ? findRimHeight(ground, x, z, rim) : ground.findHeight(x, z);
  /// Земляний берег заростає й на схилі; деінде на стрімкому рослина висіла б.
  const steepest = found.damp > 0.1 && flock < EARTHEN_FLOCK ? 0.85 : 0.42;
  if (y === null || [[0.5, 0], [0, 0.5]].some(([dx, dz]) => Math.abs((ground.findHeight(rim.x + dx, rim.z + dz) ?? y) - (rim.far ? ground.findHeight(rim.x, rim.z) ?? y : y)) > steepest)) return null;
  const name = chooseSpecies(plants, x, z, flock, dice);
  if (traits.damp > 0.985 && (name !== "reed" || !isByShore(ground, x, z))) return null;
  /// Під стіною брила читалася б уламком будинку й заступала б прохід.
  if (found.sheltered > 0.3 && ROCKY.has(COVER_SPECIES[name].shape)) return null;
  if (traits.pool > 0.4 && !WADING.has(name)) return null;
  const hasTrails = !growth.biome || growth.biome === "meadow";
  const isOnTrail = hasTrails && TRAILS.has(ground.findPaint(x, z));
  if (isOnTrail && !UNDERFOOT.has(name) && !isNextTo(ground, GREENERY, x, z, TRAIL_EDGE)) return null;
  const isTrodden = isOnTrail || (hasTrails && isNextTo(ground, TRAILS, x, z, VERGE));
  if (isTrodden && !LOW_COVER.has(name)) return null;
  const grown = dice.roll();
  const size = (UNEVEN.has(COVER_SPECIES[name].shape) ? 0.45 + 0.95 * grown ** 1.7 : 0.65 + 0.65 * grown) * (FIXED_SIZE.has(COVER_SPECIES[name].shape) ? 1 : 0.75 + 0.55 * flock) * (isEdging || isTrodden || isAtLawn ? 0.6 : 1);
  const soil = mown ? "grass" : blendSoil(rim.far ? paint : ground.findPaint(x, z) ?? paint, ground.findPaint(rootX + dice.between(-2, 2), rootZ + dice.between(-2, 2)));
  return { name, mown, x, y: ROCKY.has(COVER_SPECIES[name].shape) ? findLowest(ground, x, y, z) : y, z, biome: growth.biome, soil, turn: dice.roll() * 6.283, size, squeeze: dice.between(0.8, 1.2), stretch: dice.between(0.62, 1.45), tone: dice.between(0.82, 1.14) * (name === "stones" ? 1 - traits.damp * 0.45 : 1), dry: soil === "autumn" ? 0.7 : soil === "meadow" ? 0.3 : 0, reach: COVER_SPECIES[name].reach * (COVER_SPECIES[name].shape === "bloom" ? 1 - rim.far / 26 : 1) * dice.between(0.5, 1.15) * (share < CROWDED && COVER_SPECIES[name].shape !== "bloom" ? 0.68 : 0.86) };
}

const ROCKY: ReadonlySet<CoverShape> = new Set(["crag", "ledge", "rubble"]);

const LAWNS: ReadonlySet<TerrainPaint | null> = new Set(["grass", "meadow"]);
/// Біля межі двох трав стебла перемішано: з однакового тону по клітинку складалася б рівна лінія.
const blendSoil = (own: TerrainPaint, near: TerrainPaint | null): TerrainPaint => (LAWNS.has(own) && LAWNS.has(near) ? near! : own);

function mirrorInside({ edge }: Ground, x: number, z: number): readonly [number, number] {
  const { minX, minZ, maxX, maxZ } = edge!;
  const mirror = (at: number, min: number, max: number) => (at < min ? 2 * min - at : at >= max ? 2 * max - at - 0.001 : at);
  return [mirror(x, minX, maxX), mirror(z, minZ, maxZ)];
}

const GREENERY: ReadonlySet<TerrainPaint | null> = new Set(["grass", "meadow", "moss", "autumn"]);
const PAVED: ReadonlySet<TerrainPaint | null> = new Set(["cobble"]);
const isNextTo = (ground: Ground, paints: ReadonlySet<TerrainPaint | null>, x: number, z: number, reach = 0.8) => paints.has(ground.findPaint(x + reach, z)) || paints.has(ground.findPaint(x - reach, z)) || paints.has(ground.findPaint(x, z + reach)) || paints.has(ground.findPaint(x, z - reach));
/// Розкид заносить траву з луки аж на середину вузької стежки: там її витоптують, на краях вона лишається низькою.
const TRAILS: ReadonlySet<TerrainPaint | null> = new Set(["earth", "gravel", "cobble"]);
const TRAIL_EDGE = 0.25;
/// Земля стежки розмита в луку десь на стільки: вищий пучок стояв би там темним пасмом на голому.
const VERGE = 0.6;
/// Мапа блідне за своїм краєм ще кілька кроків. Високе листя без її світла лягало б там темними плямами.
const LAWN_VERGE = 1.9;
const isByLawn = ({ findMown }: Ground, x: number, z: number) => Boolean(findMown) && [[LAWN_VERGE, 0], [-LAWN_VERGE, 0], [0, LAWN_VERGE], [0, -LAWN_VERGE]].some(([dx, dz]) => findMown!(x + dx, z + dz));
const LAWN_EDGE: Mix["plants"] = { short: 52, clover: 13, dandelion: 6, violet: 3 };
const lowerByLawn = (isAtLawn: boolean, mix: Mix): Mix => (isAtLawn ? { density: mix.density, plants: LAWN_EDGE } : mix);
const UNDERFOOT: ReadonlySet<CoverName> = new Set(["stones", "clover"]);

/// Без сонця саме лежить лише каміння; зелень у підземеллі є там, де майстер намалював траву чи мох.
const isStarved = ({ name, soil }: Plant) => !ROCKY.has(COVER_SPECIES[name].shape) && COVER_SPECIES[name].shape !== "stones" && !GREENERY.has(soil);

const isByShore = (ground: Ground, x: number, z: number) => [[0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]].some(([dx, dz]) => ground.map!.readTraits(x + dx, z + dz).damp < 0.97);

/// Рогіз стоїть поясом на кілька метрів берега, а між поясами води видно край: по три стебла всюди він читався бур'яном.
function gatherReeds(mix: Mix, x: number, z: number): Mix {
  if (!mix.plants.reed) return mix;
  const isBelt = findNoise(x + 11, z - 5, 2.6) > 0.08;
  return { density: isBelt ? Math.min(1, mix.density * 1.9) : mix.density, plants: { ...mix.plants, reed: isBelt ? mix.plants.reed * 8 : 0 } };
}

/// Низьке тримається прогалин, високе — куртин, а сухі стебла стоять і там, і там.
const findRoom = (name: CoverName, flock: number) => (LOW_COVER.has(name) ? 1 - 0.75 * flock : name === "dry" ? 1 : COVER_SPECIES[name].shape === "bloom" ? 1.6 * flock : 2 * smooth(0.2, 0.55, flock));

/// Кожен вид любить свої місця: власний повільний шум збирає його в острівці.
function chooseSpecies(plants: Partial<Record<CoverName, number>>, x: number, z: number, flock: number, dice: Dice): CoverName {
  const weights = NAMES.map((name, index) => {
    if (!plants[name]) return 0;
    const liking = 0.5 + findNoise(x + index * 57.3, z - index * 31.7, 3.4 + (index % 3)) * 1.5;
    return name === "stones" && liking < 0.95 ? 0 : plants[name] * findRoom(name, flock) * (GREGARIOUS.has(name) ? Math.max(0, liking) ** (COVER_SPECIES[name].shape === "bloom" ? 3 : 5) : Math.max(0.04, liking) ** 2);
  });
  let left = dice.roll() * weights.reduce((sum, weight) => sum + weight, 0);
  return NAMES[Math.max(0, weights.findIndex((weight) => (left -= weight) <= 0))];
}

/// Менше рослин просить лише легкий профіль: йому й самі рослини простіші.
const RICH_FROM = 10_000;
/// Кущ, папороть чи камінь важать як стільки пучків трави.
const GROUP_COST = 3;
export const growGrass = (ground: Ground, material: Material, limit: number, isCovered: IsCovered): InstancedMesh[] => listGrass(finishSteps(growGrassSteps(ground, material, limit, isCovered)));
export const listGrass = ({ patches }: Meadow) => [...patches.values()].map(({ mesh }) => mesh);

/// isPaved — де не лежить і каміння під кручами. З попередньою травою перевирощує лише ділянки, які читали змінену землю, і лишає ті самі латки, де рослини не змінилися. Наслідок той самий, що й з нуля.
export function* growGrassSteps(ground: Ground, material: Material, limit: number, isCovered: IsCovered, previous?: Meadow, isPaved: IsCovered = () => false, isOnRoof: IsCovered = () => false, isSunless = false): Steps<Meadow> {
  const before = previous?.limit === limit ? previous : undefined;
  const groupShare = Math.min(1, 0.2 + limit / 24_000);
  /// У печері стіну малює скеля зсередини: наполовину втоплена брила стирчить із неї чорною пластиною.
  const talus = (yield* strewTalusSteps(ground, groupShare)).filter(({ name, x, y, z }) => name !== "boulder" || !isUnderVault(ground.vaults, x, y, z));
  const groups = [...talus, ...yield* fringeRimsSteps(ground, groupShare), ...plantUndergrowth(ground, groupShare).filter(({ x, y, z }) => !isCovered(x, y, z))];
  yield;
  /// Гурти ростуть коштом килиму: разом вони не дорожчі за саму рівну траву.
  const share = ground.edge ? findShare(ground.edge, limit, groups.length * GROUP_COST) : 0;
  const plots: ReadonlyMap<string, Plot> = ground.edge ? yield* growPlotsSteps(ground, share, before) : new Map();
  const layout = new Map<string, Plant[]>();
  const seen = groups.filter((plant) => !isDrowned(ground, plant) && !ground.findMown?.(plant.x, plant.z));
  for (const { plants } of [...plots.values(), { plants: seen }]) {
    for (const plant of plants) if (!(isSunless && isStarved(plant)) && !isPaved(plant.x, plant.y, plant.z) && !isSoaked(ground, plant) && (plants === seen || !isCovered(plant.x, plant.y, plant.z))) putInPatch(layout, ground, plant, isOnRoof(plant.x, plant.y, plant.z));
    yield;
  }
  const patches = new Map<string, Patch>();
  const isLight = limit < RICH_FROM;
  const shapes = before?.shapes ?? buildCoverShapes(isLight);
  yield;
  for (const [key, plants] of layout) {
    const old = before?.patches.get(key);
    if (old && isSamePlants(old.plants, plants)) patches.set(key, old);
    else {
      const shape = key.split(":")[0] as CoverShape;
      const mesh = buildPatch(shapes, shape, material, [...plants].sort((left, right) => right.reach - left.reach));
      mesh.castShadow = !isLight && SHADY.has(shape);
      mesh.userData.isOnRoof = key.endsWith(ROOF_PATCH);
      patches.set(key, { plants, mesh });
    }
    yield;
  }
  return { ground, limit, share, shapes, plots, patches };
}

/// Трава на склепінні печери росте окремими латками: вона ховається разом із ним.
const ROOF_PATCH = ":roof";

/// Одна латка однієї форми — один виклик малювання; дальні рослини відкидаються ще до відеокарти.
function putInPatch(layout: Map<string, Plant[]>, { edge }: Ground, plant: Plant, isOnRoof: boolean) {
  const { shape } = COVER_SPECIES[plant.name];
  const size = PATCH * (SPREAD[shape] ?? 1);
  const [middleX, middleZ] = [(edge!.minX + edge!.maxX) / 2, (edge!.minZ + edge!.maxZ) / 2];
  const key = `${shape}:${Math.round((plant.x - middleX) / size)}:${Math.round((plant.z - middleZ) / size)}${isOnRoof ? ROOF_PATCH : ""}`;
  const patch = layout.get(key);
  if (patch) patch.push(plant);
  else layout.set(key, [plant]);
}

const isSamePlants = (old: readonly Plant[], next: readonly Plant[]) => old.length === next.length && next.every((plant, index) => plant === old[index] || isSamePlant(plant, old[index]));
const isSamePlant = (left: Plant, right: Plant) => (Object.keys(left) as (keyof Plant)[]).every((key) => left[key] === right[key]);

/// Папороть сягає коліна, рогіз — грудей, а підріст не переростає людину вдвічі: інакше вони ховають фігурки.
const TALLEST: Partial<Record<CoverName, number>> = { fern: 0.55, tallFern: 0.55, bracken: 0.55, reed: 1.3, sapling: 2.5 };
/// Лука під намальованою мапою не ховає ні меж клітинок, ні речей.
const MOWN_HEIGHT = 0.26;
export const findSize = ({ name, size, squeeze, mown }: Pick<Plant, "name" | "size" | "squeeze" | "mown">) => Math.min(size, (mown ? MOWN_HEIGHT : TALLEST[name] ?? Infinity) / (COVER_SPECIES[name].height * squeeze));

/// Середній тон аркуша трави. Намальована лука буває вдвічі світліша, і на ній така трава чорна.
const GRASS_TONE = 0.17;
/// Рослина трохи темніша за мапу під собою. Квітку лише пригашуємо: висвітлені пелюстки жовкнуть.
export const matchLawn = (mown: number, isBloom: boolean) => Math.min(isBloom ? 1 : 1.7, (0.75 * mown ** 2) / GRASS_TONE);

const [UP, SIDE] = [new Vector3(0, 1, 0), new Vector3(1, 0, 0)];

function buildPatch(shapes: Record<CoverShape, BufferGeometry>, shape: CoverShape, material: Material, plants: readonly Plant[]): InstancedMesh {
  const geometry = shapes[shape].clone();
  const sprigs = new Float32Array(plants.length * 4);
  const mesh = new InstancedMesh(geometry, material, plants.length);
  const [place, at, turn, lean, scale, tint] = [new Matrix4(), new Vector3(), new Quaternion(), new Quaternion(), new Vector3(), new Color()];
  plants.forEach((plant, index) => {
    const species = COVER_SPECIES[plant.name];
    const size = findSize(plant);
    /// Приземкуватий пучок на повну ширину лежав би на рівній луці пласкою плямою.
    const width = species.width * size * (plant.mown && shape === "tuft" ? 0.6 : 1);
    const [red, green, blue] = findPlantTone(plant.biome);
    const gain = plant.mown ? matchLawn(plant.mown, shape === "bloom") : 1;
    mesh.setMatrixAt(index, place.compose(at.set(plant.x, plant.y, plant.z), lean.setFromAxisAngle(SIDE, (LEANS[shape] ?? 0) * (plant.squeeze - 1)).premultiply(turn.setFromAxisAngle(UP, plant.turn)), scale.set(width, species.height * size * plant.squeeze, width * plant.stretch)));
    mesh.setColorAt(index, tint.setRGB(species.tint[0] * red * (1 + plant.dry * 0.5), species.tint[1] * green * (1 + plant.dry * 0.12), species.tint[2] * blue * (1 - plant.dry * 0.3)).multiplyScalar(plant.tone * gain));
    const [look, across, down] = findSprig(species, plant.soil, plant.biome);
    /// Аркуш повторюється, тож зайва ціла клітинка не зсуває, а шейдерові каже, що рослина світиться разом із мапою.
    sprigs.set([look, across + (plant.mown ? 1 : 0), down, plant.reach], index * 4);
  });
  geometry.setAttribute("sprig", new InstancedBufferAttribute(sprigs, 4));
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  mesh.addEventListener("dispose", () => geometry.dispose());
  /// Рідкий кущ кидає ту саму тінь; діапазон для камери перед самим кадром ставить onBeforeRender.
  if (shape === "bush") mesh.onBeforeShadow = () => geometry.setDrawRange(0, Math.floor(geometry.getAttribute("position").count / 12) * 6);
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
