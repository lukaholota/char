import { Vector3, type BufferGeometry } from "three";
import type { Biome, TerrainPaint } from "@/rules/world3d/nodes";
import type { GroundTraits } from "./ground-map";
import { createDice, MeshWriter, type Dice, type Tint } from "./mesh-writer";
import { putReeds } from "./draw-trees";
import { findBiomeNumber } from "./biome-looks";
import { findLayerIndex, type SurfaceLayer } from "./surface-layers";

export type CoverShape = "tuft" | "clump" | "bloom" | "rosette" | "stones" | "crag" | "ledge" | "rubble" | "reeds" | "bush" | "spray" | "brushwood" | "sapling";
/// cell — клітинка аркуша 2×2: стовпець і ряд згори; reach — звідки рослину ще видно, метри.
export type CoverSpecies = { shape: CoverShape; layer: SurfaceLayer; cell: readonly [number, number]; width: number; height: number; reach: number; tint: Tint };

const grow = (layer: SurfaceLayer, cell: readonly [number, number], width: number, height: number, reach: number, tint: Tint = [1, 1, 1], shape: CoverShape = "clump"): CoverSpecies => ({ shape, layer, cell, width, height, reach, tint });

export const COVER_SPECIES = {
  short: grow("cover", [0, 0], 0.8, 0.4, 58, [1.9, 1.75, 1.9], "tuft"),
  lush: grow("cover", [0, 0], 0.8, 0.68, 72, [1.9, 1.7, 1.9], "tuft"),
  dry: grow("cover", [0, 1], 0.7, 0.92, 66),
  clover: grow("cover", [1, 1], 0.5, 0.36, 42, [1.05, 1, 1.2]),
  nettle: grow("flowers", [0, 0], 0.55, 0.62, 64, [0.76, 0.82, 0.5]),
  dandelion: grow("flowers", [1, 0], 0.42, 0.3, 78, [1, 1, 1], "bloom"),
  daisy: grow("flowers", [0, 1], 0.66, 0.52, 88, [1, 1, 1], "bloom"),
  violet: grow("flowers", [1, 1], 0.5, 0.4, 78, [0.9, 0.9, 1], "bloom"),
  marigold: grow("ferns", [0, 1], 0.38, 0.4, 50, [1.7, 1.5, 1.3]),
  fern: grow("ferns", [0, 0], 0.5, 0.55, 76, [0.82, 0.86, 0.72], "rosette"),
  bracken: grow("ferns", [1, 0], 0.62, 0.62, 80, [0.98, 0.62, 0.44], "rosette"),
  reed: grow("thatch", [0, 1], 1, 1, 90, [0.6, 0.92, 0.36], "reeds"),
  sedge: grow("cover", [0, 1], 0.75, 1.1, 80, [0.62, 0.78, 0.45]),
  tussock: grow("cover", [0, 1], 0.82, 1.05, 90, [0.86, 0.92, 0.55], "rosette"),
  heath: grow("twigs", [1, 1], 0.72, 0.8, 56, [0.19, 0.205, 0.105]),
  stones: grow("rock", [0, 1], 1, 1, 46, [0.92, 0.88, 0.8], "stones"),
  tallFern: grow("ferns", [0, 0], 0.85, 0.95, 95, [0.66, 0.8, 0.44], "rosette"),
  hummock: grow("cover", [0, 1], 1.3, 1.15, 95, [0.6, 0.72, 0.36], "rosette"),
  rowan: grow("twigs", [0, 1], 1.25, 1.9, 120, [0.74, 0.35, 0.21], "spray"),
  hazel: grow("twigs", [1, 0], 1.7, 1.35, 120, [0.78, 0.48, 0.25], "bush"),
  thicket: grow("twigs", [1, 1], 1.35, 0.85, 110, [0.14, 0.17, 0.08], "bush"),
  sapling: grow("firs", [0, 1], 1.15, 1.6, 120, [1, 1.05, 1], "sapling"),
  boulder: grow("rock", [0, 1], 1.35, 1.15, 120, [0.82, 0.79, 0.72], "crag"),
  slab: grow("rock", [0, 1], 2, 0.72, 120, [0.86, 0.83, 0.76], "ledge"),
  rubble: grow("rock", [0, 1], 1.15, 1, 110, [0.86, 0.83, 0.76], "rubble"),
  awn: grow("cover", [0, 1], 0.72, 0.8, 72, [0.72, 0.84, 0.5]),
  elder: grow("twigs", [0, 0], 1.3, 1.75, 120, [0.18, 0.21, 0.1], "spray"),
  brushwood: grow("bark", [0, 1], 1, 1, 80, [0.62, 0.52, 0.42], "brushwood"),
} satisfies Record<string, CoverSpecies>;
export type CoverName = keyof typeof COVER_SPECIES;

export type Mix = { density: number; plants: Partial<Record<CoverName, number>> };
const MIXES: Record<TerrainPaint, Mix> = {
  grass: { density: 0.8, plants: { short: 52, lush: 16, awn: 8, clover: 13, dandelion: 6, daisy: 3, dry: 4, violet: 3, fern: 1, heath: 1, stones: 1 } },
  meadow: { density: 0.86, plants: { lush: 30, awn: 16, short: 24, dry: 18, daisy: 5, dandelion: 4, violet: 3, marigold: 1, nettle: 3, heath: 1.2 } },
  moss: { density: 0.6, plants: { clover: 38, short: 22, fern: 18, lush: 8, tussock: 5, violet: 5, stones: 3 } },
  autumn: { density: 0.34, plants: { dry: 34, short: 26, bracken: 12, clover: 10, fern: 7, heath: 4, stones: 2, lush: 4 } },
  earth: { density: 0.1, plants: { dry: 26, short: 26, clover: 14, stones: 8, nettle: 4 } },
  gravel: { density: 0.08, plants: { stones: 36, dry: 26, clover: 12 } },
  mud: { density: 0.07, plants: { short: 30, sedge: 30, stones: 10 } },
  sand: { density: 0.05, plants: { dry: 60, stones: 18 } },
  rock: { density: 0.06, plants: { stones: 26, dry: 30, clover: 24, fern: 6 } },
  cobble: { density: 0.025, plants: { clover: 50, short: 40 } },
  snow: { density: 0.04, plants: { dry: 80, stones: 16 } },
  ash: { density: 0.04, plants: { stones: 80, dry: 14 } },
  salt: { density: 0, plants: {} }, ice: { density: 0, plants: {} },
};

/// На камені коріння мало: край луки доростають низькі пучки, а не обрив килима.
export const ROCK_EDGE: Mix = { density: 0.16, plants: { short: 40, dry: 20 } };
/// Крайні камені бруківки розсипані в траву, інакше площа кінчається рівною лінією.
export const PAVED_EDGE: Mix = { density: 0.6, plants: { stones: 44, short: 32, clover: 16, dry: 8 } };
/// Трава на луці, яку намалював майстер: він клав бойову мапу, а не хащу.
export const MOWN: Mix = { density: 0.86, plants: { short: 52, lush: 16, clover: 13, dandelion: 6, daisy: 3, violet: 3 } };
const BIOME_MIXES: Record<Biome, Mix> = {
  meadow: { density: 0.92, plants: { lush: 36, awn: 18, short: 26, daisy: 6, dandelion: 5, violet: 5, clover: 6, dry: 10 } },
  forest: { density: 0.46, plants: { tallFern: 20, short: 16, clover: 14, fern: 12, dry: 9, lush: 6, bracken: 3, thicket: 1.6, elder: 0.6, brushwood: 2, stones: 4, violet: 0.6 } },
  shore: { density: 0.3, plants: { dry: 24, awn: 8, tussock: 9, sedge: 5, clover: 5, stones: 16 } },
  marsh: { density: 0.72, plants: { hummock: 34, sedge: 22, reed: 14, tussock: 14, lush: 8 } },
  autumn: { density: 0.34, plants: { bracken: 30, dry: 22, rowan: 0.3, hazel: 0.3, thicket: 0.4, brushwood: 1.5, fern: 6, stones: 3 } },
  rocky: { density: 0.3, plants: { boulder: 0.5, slab: 1.5, rubble: 0.9, stones: 44, dry: 26, sedge: 8, clover: 9 } },
};
/// Де біом приживається; решта покриттів родить лише своє.
const FERTILE: ReadonlySet<TerrainPaint> = new Set(["grass", "meadow", "moss", "autumn", "earth", "mud", "sand", "gravel", "rock"]);

function findOwnMix(paint: TerrainPaint, biome: Biome | null): Mix {
  return biome && FERTILE.has(paint) ? BIOME_MIXES[biome] : MIXES[paint];
}

const TALL_EDGE: Mix = { density: 0.95, plants: { lush: 26, dry: 22, nettle: 40, clover: 8, tussock: 6, fern: 4, violet: 2, thicket: 3, elder: 1 } };
/// З такого витоптаного вже проступає ґрунт: рослина на ньому висіла б без трави довкола.
const WORN_OUT = 0.42;

export function findCoverMix(paint: TerrainPaint, traits: GroundTraits, biome: Biome | null): Mix {
  const mix = findStandingMix(paint, traits, biome);
  return traits.trodden ? { ...mix, density: traits.trodden > WORN_OUT ? 0 : mix.density * (1 - traits.trodden) } : mix;
}

/// Біля стежок трава рідшає, а вздовж стін, огорож і каменів, де ніхто не ходить і не косить, стоїть висока.
function findStandingMix(paint: TerrainPaint, { damp, bare, sheltered }: GroundTraits, biome: Biome | null): Mix {
  const own = findOwnMix(paint, biome);
  if (bare > 0.85) return { ...own, density: 0 };
  if (damp > 0.45 && biome !== "marsh" && paint !== "cobble" && paint !== "salt" && paint !== "ice") return { density: 0.55 * (paint === "rock" || paint === "gravel" ? 0.35 : 1), plants: { reed: 34, sedge: 20, tussock: 16, lush: 16, short: 12, stones: 12, rubble: 1.6, boulder: 0.5 } };
  if (own.density <= 0.3) return own;
  if (sheltered > 0.3 && bare < 0.6) return TALL_EDGE;
  if (bare < 0.2) return own;
  return bare > 0.42 ? { density: 0.36, plants: { nettle: 34, dry: 24, lush: 22, clover: 16, dandelion: 8, stones: 8 } } : { ...own, density: own.density * 0.8 };
}

export function buildCoverShapes(isLight: boolean): Record<CoverShape, BufferGeometry> {
  return { tuft: buildTuft(isLight), clump: buildClump(isLight), bloom: buildBloom(isLight), rosette: buildRosette(isLight), stones: buildStones(isLight), crag: buildRocks(CRAG, 61, isLight), ledge: buildRocks(LEDGE, 67, isLight), rubble: buildRocks(RUBBLE, 71, isLight), reeds: buildReeds(isLight), bush: buildBush(LOBES, isLight), spray: buildBush(SPRAY, isLight), brushwood: buildBrushwood(isLight), sapling: buildSapling(isLight) };
}

const INSET = 0.012;
const SHADED: Tint = [0.5, 0.5, 0.5];
const SPREAD: Tint = [1.05, 1.05, 1.05];
const LIT: Tint = [1.1, 1.1, 1.1];
const SKYWARD = [0, 1, 0] as const;
/// Стебло й голівка квітки хиляться однаково: різні числа відривали б цвіт від стебла.
const STEM_SWAY = 0.9;

/// Стебла гнуться назовні: згори видно листя, а не ребра карток. Нормалі дивляться вгору — світло м'яке, як на луці.
function putBlade(writer: MeshWriter, turn: number, half: number, isMirrored: boolean, bend: readonly (readonly [out: number, up: number])[], root = SHADED, pinch = 1, foot: readonly [number, number] = [0, 0], top = 0.5 - INSET) {
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  const path = writer.isLight && bend.length > 2 ? bend.filter((_, row) => row !== 1) : bend;
  const put = (row: number, side: number) => {
    const [out, up] = path[row];
    const share = row / (path.length - 1);
    const column = side > 0 !== isMirrored ? 0.5 - INSET : INSET;
    const tint: Tint = [0, 1, 2].map((channel) => root[channel] + (LIT[channel] - root[channel]) * share ** 0.7) as unknown as Tint;
    const reach = half * side * (pinch + (1 - pinch) * share);
    writer.vertex([foot[0] + sin * out + cos * reach, up, foot[1] + cos * out - sin * reach], [sin * 0.16, 0.98, cos * 0.16], column, INSET + share * (top - INSET), tint, share * share * STEM_SWAY * up);
  };
  for (let row = 1; row < path.length; row += 1) { put(row - 1, -1); put(row - 1, 1); put(row, 1); put(row - 1, -1); put(row, 1); put(row, -1); }
}

/// Стебла ростуть із витягнутої нерівної плями, а не з однієї точки: згори видно пера трави, а не кружальце.
function buildTuft(isLight: boolean) {
  const writer = putClump(new MeshWriter(isLight).use({ layer: "cover" }));
  const dice = createDice(19);
  for (let card = 0; card < (isLight ? 3 : 7); card += 1) {
    const long = dice.between(0.6, 1.15);
    putBlade(writer, card * 0.9 + dice.between(-0.4, 0.4), dice.between(0.3, 0.46), card % 2 === 0, [[-0.06, 0.03], [(card % 2 ? 0.46 : 0.66) * long, (card % 2 ? 0.62 : 0.4) * long]], SPREAD, 0.3, findFoot(dice));
  }
  const geometry = writer.build();
  if (!isLight) geometry.userData.farVertices = geometry.getAttribute("position").count - 4 * 6;
  return geometry;
}

const buildClump = (isLight: boolean) => putClump(new MeshWriter(isLight).use({ layer: "cover" })).build();
const findFoot = (dice: Dice): readonly [number, number] => [dice.between(-0.42, 0.42), dice.between(-0.24, 0.24)];

function putClump(writer: MeshWriter, root = SHADED) {
  const dice = createDice(7);
  for (let card = 0; card < (writer.isLight ? 3 : 6); card += 1) {
    const [isLow, long] = [card % 2 === 1, dice.between(0.5, 1.15)];
    const path = isLow ? [[0.04, -0.03], [0.24, 0.36], [0.66, 0.56]] : [[0.04, -0.03], [0.13, 0.5], [0.38, 0.94]];
    putBlade(writer, card * 1.1 + dice.between(-0.5, 0.5), isLow ? 0.26 : 0.34, isLow, path.map(([out, up]) => [out * long, up * long] as const), root, 0.72, findFoot(dice));
  }
  return writer;
}

/// Квітки лежать пелюстками до неба: згори видно цвіт, а не стебла.
function buildBloom(isLight: boolean) {
  const writer = new MeshWriter(isLight).use({ layer: "flowers" });
  const dice = createDice(97);
  for (let card = 0; card < 4; card += 1)
    putBlade(writer, card * 1.6 + dice.between(-0.4, 0.4), 0.42, card % 2 === 0, [[0.02, -0.03], [0.14, 0.4], [0.34, 0.72]], SHADED, 0.42, findFoot(dice), 0.36);
  for (let head = 0; head < (isLight ? 4 : 8); head += 1) {
    const [turn, out, up, wide] = [head * 2.39996, 0.1 + 0.24 * Math.sqrt(head), dice.between(0.55, 1), [0.04, 0.022, 0.03][head % 3]];
    const [middle, lean] = [[Math.sin(turn) * out, Math.cos(turn) * out], [Math.sin(turn) * 0.35, Math.cos(turn) * 0.35]];
    const put = (x: number, z: number): readonly [number, number, number] => [middle[0] + x * wide, up - (x * lean[0] + z * lean[1]) * wide, middle[1] + z * wide];
    const sway = STEM_SWAY * up;
    writer.quad(put(-1, 1), put(1, 1), put(1, -1), put(-1, -1), { normals: [SKYWARD, SKYWARD, SKYWARD, SKYWARD], uvs: [[0.004, 0.379], [0.121, 0.379], [0.121, 0.496], [0.004, 0.496]], tints: [LIT, LIT, LIT, LIT], sway: [sway, sway, sway, sway] });
  }
  return writer.build();
}

function buildReeds(isLight: boolean) {
  const writer = new MeshWriter(isLight);
  putReeds(writer, createDice(31), { at: [0, -0.08, 0], spread: 0.24, high: 1.7, blades: isLight ? 15 : 24, heads: 2, tone: [1, 1, 1] });
  return writer.build();
}

function buildRosette(isLight: boolean) {
  const writer = new MeshWriter(isLight).use({ layer: "ferns" });
  const dice = createDice(77);
  for (let frond = 0; frond < (isLight ? 5 : 8); frond += 1) {
    /// Молоді пера стоять у серці, старі лягають врозтіч: рівне коло однакових пер згори було пʼятипалою лапкою.
    const [rise, long] = frond % 3 === 2 ? [dice.between(1.3, 1.65), dice.between(0.35, 0.6)] : [dice.between(0.6, 1.1), dice.between(0.6, 1.08)];
    putBlade(writer, frond * 2.39996 + dice.between(-0.35, 0.35), 0.42 * (0.45 + 0.55 * long), frond % 2 === 0, [[0.02, 0], [0.32 * long, 0.46 * rise], [0.68 * long, 0.6 * rise], [0.98 * long, 0.42 * rise]], SHADED, 0.45);
  }
  return writer.build();
}

/// Гілки різняться тоном, але тримаються кольору куща: сильніший зсув у зелене робить осіннє листя салатовим.
const LEAF_TONES: readonly Tint[] = [[1, 1, 1], [0.95, 1.18, 0.95], [0.78, 1.02, 0.9], [0.68, 0.72, 0.75], [0.85, 0.88, 0.85], [1.12, 1.1, 0.85]];
/// Кущ — кілька округлих куп різної висоти з просвітами між ними, а не один конус.
const LOBES: readonly (readonly [x: number, y: number, z: number, reach: number])[] = [[-0.16, 0.5, 0.06, 0.3], [0.2, 0.38, 0.14, 0.27], [0.04, 0.3, -0.24, 0.25], [-0.26, 0.24, -0.16, 0.2], [0.3, 0.2, -0.12, 0.17]];

/// Другий обрис: стрункі пагони з вузького низу, що розходяться вгорі віялом.
const SPRAY: typeof LOBES = [[0.02, 0.84, 0.02, 0.17], [0.19, 0.7, 0.1, 0.18], [-0.2, 0.62, -0.08, 0.19], [0.07, 0.44, -0.17, 0.17], [-0.05, 0.3, 0.1, 0.16]];

/// Хмиз: сухі гілки лежать навхрест, нижчі за коліно, тож не вдають перешкоди.
function buildBrushwood(isLight: boolean) {
  const writer = new MeshWriter(isLight).use({ layer: "bark" });
  const dice = createDice(113);
  for (let stick = 0; stick < (isLight ? 5 : 10); stick += 1) {
    const [turn, long, thick, low] = [stick * 2.39996 + dice.between(-0.5, 0.5), dice.between(0.35, 0.8), dice.between(0.012, 0.03), dice.between(0, 0.14)];
    const [x, z, out, side] = [dice.between(-0.3, 0.3), dice.between(-0.3, 0.3), Math.sin(turn) * long, Math.cos(turn) * long];
    writer.tube([[x - out * 0.5, low, z - side * 0.5], [x + dice.between(-0.06, 0.06), low + 0.05, z + dice.between(-0.06, 0.06)], [x + out * 0.5, low + dice.between(-0.05, 0.12), z + side * 0.5]], [thick, thick * 0.8, thick * 0.35], 3, { capStart: false, capEnd: false });
  }
  return writer.build();
}

function buildBush(lobes: typeof LOBES, isLight: boolean) {
  const writer = new MeshWriter(isLight).use({ layer: "twigs" });
  const [dice, loose] = [createDice(41), isLight ? 1.35 : 1];
  for (let twig = 0; twig < (isLight ? 40 : 66); twig += 1) {
    const [x, y, z, reach] = lobes[twig % lobes.length];
    const [lift, turn] = [dice.between(-0.45, 1), twig * 2.39996 + dice.between(-0.4, 0.4)];
    const flat = Math.sqrt(1 - lift * lift);
    const out = [Math.sin(turn) * flat, lift, Math.cos(turn) * flat] as const;
    const [long, half, roll] = [dice.between(0.12, 0.21) * loose, dice.between(0.065, 0.105) * loose, dice.between(-0.9, 0.9)];
    const way = [out[0] + dice.between(-0.4, 0.4), out[1] * 0.6 + dice.between(0, 0.6), out[2] + dice.between(-0.4, 0.4)] as const;
    const put = (across: number, along: number): readonly [number, number, number] => [x + out[0] * reach * 0.7 + way[0] * along * long + Math.cos(turn) * across * half, Math.max(0.01, y + out[1] * reach * 0.7 + way[1] * along * long + across * roll * half), z + out[2] * reach * 0.7 + way[2] * along * long - Math.sin(turn) * across * half];
    const normal = [out[0] * 0.75, 0.4 + lift * 0.45, out[2] * 0.75] as const;
    const [tone, shade] = [LEAF_TONES[Math.floor(dice.roll() * LEAF_TONES.length)], dice.between(0.85, 1.15) * (0.86 + 0.14 * Math.max(0, lift)) * (0.86 + y * 0.4)];
    const [dark, lit] = [0.8, 1].map((part) => tone.map((channel) => channel * shade * part) as unknown as Tint);
    writer.quad(put(-1, 0), put(1, 0), put(1, 1), put(-1, 1), { normals: [normal, normal, normal, normal], uvs: [[INSET, INSET], [0.5 - INSET, INSET], [0.5 - INSET, 0.5 - INSET], [INSET, 0.5 - INSET]], tints: [dark, dark, lit, lit], sway: [0.02, 0.02, 0.12 * y, 0.12 * y] });
  }
  return writer.build();
}

/// Молода ялинка: яруси вузьких лап, що нижчі, то довші; широкі картки читалися б листям салату.
function buildSapling(isLight: boolean) {
  const writer = new MeshWriter(isLight).use({ layer: "firs" });
  const dice = createDice(23);
  const [boughs, wide] = isLight ? [26, 0.34] : [46, 0.29];
  for (let bough = 0; bough < boughs; bough += 1) {
    const [share, turn] = [bough / (boughs - 1), bough * 2.39996 + dice.between(-0.3, 0.3)];
    const [long, low, roll] = [(0.46 * (1 - share) ** 0.85 + 0.09) * dice.between(0.7, 1.15), 0.08 + share * 0.76, dice.between(-0.7, 0.7)];
    const [out, side] = [[Math.sin(turn), Math.cos(turn)], [Math.cos(turn), -Math.sin(turn)]];
    const half = long * wide + 0.03;
    const put = (across: number, along: number): readonly [number, number, number] => [out[0] * along * long + side[0] * across * half, low + along * (share ** 2 * 0.2 - 0.1 * (1 - share)) + across * roll * half, out[1] * along * long + side[1] * across * half];
    const [normal, shade] = [[out[0] * 0.6, 0.75, out[1] * 0.6] as const, dice.between(0.8, 1.15) * (0.6 + share * 0.5)];
    const [dark, lit]: Tint[] = [[shade * 0.45, shade * 0.45, shade * 0.45], [shade, shade, shade]];
    writer.quad(put(-1, 0), put(1, 0), put(1, 1), put(-1, 1), { normals: [normal, normal, normal, normal], uvs: [[INSET, INSET], [0.5 - INSET, INSET], [0.5 - INSET, 1 - INSET], [INSET, 1 - INSET]], tints: [dark, dark, lit, lit], sway: [0, 0, 0.1 * share, 0.1 * share] });
  }
  return writer.build();
}

/// Один помітний камінь і дрібнота при ньому, наполовину в землі.
function buildStones(isLight: boolean) {
  const writer = new MeshWriter(isLight).use({ layer: "rock" });
  const dice = createDice(53);
  for (let stone = 0; stone < (isLight ? 1 : 3); stone += 1) {
    const size = stone ? dice.between(0.035, 0.1) : 0.21;
    const [turn, out] = [stone * 1.9 + dice.roll(), stone ? 0.2 + dice.roll() * 0.22 : 0];
    writer.boulder([Math.sin(turn) * out, -size * 0.2, Math.cos(turn) * out], [size * 1.4, size * 0.7, size], dice, stone ? 0 : 1);
  }
  const geometry = writer.build();
  if (!isLight) geometry.userData.farVertices = geometry.getAttribute("position").count / 2;
  return geometry;
}

/// [x, z, низ, ширина, висота, глибина, нахил] — брили трьох різних обрисів, а не одне яйце в різних розмірах.
type Lump = readonly [x: number, z: number, low: number, wide: number, high: number, deep: number, lean: number];
const CRAG: readonly Lump[] = [[0, 0, -0.27, 1.05, 1.57, 0.74, 0.35], [0.46, 0.16, -0.27, 0.76, 0.99, 0.56, -0.4], [-0.36, -0.28, -0.26, 0.6, 0.86, 0.46, 0.45], [-0.52, 0.34, -0.21, 0.46, 0.6, 0.5, 0.2], [0.2, -0.5, -0.15, 0.32, 0.43, 0.28, 0]];
const LEDGE: readonly Lump[] = [[0, 0, -0.5, 1.2, 1.29, 0.86, 0.12], [-0.16, -0.08, -0.27, 0.84, 1.09, 0.62, 0.2], [0.5, 0.3, -0.37, 0.62, 0.95, 0.46, -0.3], [-0.52, 0.34, -0.25, 0.34, 0.61, 0.3, 0.4]];
const RUBBLE: readonly Lump[] = [[-0.3, 0.02, -0.19, 0.76, 0.76, 0.58, 0.25], [0.26, 0.3, -0.16, 0.52, 0.58, 0.6, -0.2], [0.34, -0.3, -0.17, 0.46, 0.67, 0.36, 0.5], [-0.16, 0.5, -0.1, 0.28, 0.32, 0.32, 0], [-0.1, -0.44, -0.12, 0.34, 0.37, 0.24, 0.15]];

function buildRocks(lumps: readonly Lump[], seed: number, isLight: boolean) {
  const writer = new MeshWriter(isLight).use({ layer: "rock" });
  const dice = createDice(seed);
  for (const [x, z, low, wide, high, deep, lean] of isLight ? lumps.slice(0, 3) : lumps) writer.at(x, low, z, () => writer.boulder([0, 0, 0], [wide, high, deep], dice, wide > 0.8 && !isLight ? 2 : wide < 0.4 ? 0 : 1, true), dice.roll() * 6.283, 0, lean);
  const stone = writer.build();
  /// Земля підсвічує каменю боки знизу, тож навислі грані не чорні.
  const normals = stone?.getAttribute("normal");
  const normal = new Vector3();
  for (let index = 0; normals && index < normals.count; index += 1) {
    normal.fromBufferAttribute(normals, index);
    normals.setXYZ(index, ...normal.setY(Math.max(-0.1, normal.y) + 0.25).normalize().toArray());
  }
  return stone;
}

const STANDING: ReadonlySet<CoverShape> = new Set(["bush", "spray", "sapling"]);
/// Шар рослини, шар ґрунту під нею й біом в одному числі та зсув клітинки: уся латка рослин малюється одним викликом.
/// Кущі й деревця стоять над травою, тож ґрунт їх не перефарбовує: замість нього нуль.
export const findSprig = ({ layer, cell, shape }: CoverSpecies, soil: TerrainPaint, biome: Biome | null): readonly [number, number, number] =>
  [findBiomeNumber(biome) * 4096 + findLayerIndex(layer) * 64 + (STANDING.has(shape) ? 0 : findLayerIndex(soil) + 1), cell[0] * 0.5, cell[1] ? 0 : 0.5];
