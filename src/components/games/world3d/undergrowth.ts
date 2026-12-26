import type { Biome, PropNode } from "@/rules/world3d/nodes";
import type { Ground } from "./build-terrain";
import type { CoverName } from "./cover-species";
import type { Plant } from "./foliage";
import { createDice, type Dice } from "./mesh-writer";

type Tier = { names: readonly CoverName[]; count: readonly [least: number, most: number]; from: number; to: number; size: readonly [number, number] };
type Nest = { reach: number; tiers: readonly Tier[] };

const LEAFY: Nest = { reach: 1, tiers: [
  { names: ["fern", "lush", "clover"], count: [5, 9], from: 0.7, to: 2.2, size: [0.8, 1.3] },
  { names: ["tallFern", "bracken"], count: [3, 7], from: 1.2, to: 3.2, size: [0.75, 1.15] },
  { names: ["thicket", "elder", "thicket", "hazel"], count: [1, 4], from: 1.7, to: 4.4, size: [0.6, 1.4] },
  { names: ["brushwood"], count: [0, 2], from: 0.8, to: 3.6, size: [0.8, 1.5] },
] };
const NESTS: Partial<Record<string, Nest>> = {
  oak: LEAFY,
  birch: { reach: 0.8, tiers: LEAFY.tiers },
  deadTree: { reach: 0.6, tiers: LEAFY.tiers.slice(0, 2) },
  pine: { reach: 0.9, tiers: [
    { names: ["fern", "clover", "stones"], count: [3, 6], from: 0.8, to: 2.4, size: [0.8, 1.25] },
    { names: ["tallFern"], count: [3, 7], from: 1.2, to: 3.4, size: [0.7, 1.1] },
    { names: ["sapling", "sapling", "thicket"], count: [2, 5], from: 1.9, to: 4, size: [0.25, 1.5] },
    { names: ["brushwood"], count: [0, 2], from: 0.8, to: 3.6, size: [0.8, 1.5] },
  ] },
  /// Камінь росте із землі: під ним розсип трьох розмірів і трава, що чіпляється за його бік.
  boulder: { reach: 1, tiers: [
    { names: ["rubble"], count: [2, 4], from: 0.75, to: 1.3, size: [0.3, 0.6] },
    { names: ["rubble", "stones"], count: [4, 7], from: 0.9, to: 2.2, size: [0.14, 0.32] },
    { names: ["short", "lush", "fern", "clover"], count: [6, 10], from: 0.7, to: 1.5, size: [0.55, 1.1] },
  ] },
};
/// Молодняк тримається купок: одна на такий квадрат, метри.
const COPSE = 9;
const SAPLINGS: Tier = { names: ["sapling"], count: [3, 7], from: 0.3, to: 2.3, size: [0.25, 1.55] };
const WOODY: ReadonlySet<string | null> = new Set(["forest"]);
export const isNesting = (node: PropNode) => node.model in NESTS;

/// Восени те саме гніздо руде: папороть бура, а горить лише горобина подекуди.
const AUTUMN: Partial<Record<CoverName, CoverName>> = { tallFern: "bracken", fern: "bracken", clover: "dry", elder: "rowan" };
const FERTILE: ReadonlySet<string> = new Set(["grass", "meadow", "moss", "autumn", "earth"]);

/// Дерево стоїть у гнізді, а не само на газоні: трава при корінні, папороть за нею, підріст ззовні. Зерно — від місця дерева, тож правка сусіда нічого не пересаджує.
export function plantUndergrowth(ground: Ground, share: number): Plant[] {
  return [...ground.trees.flatMap((tree) => plantNest(ground, tree, share)), ...plantCopses(ground, share)];
}

/// Молоді ялинки ростуть купками на узліссі й у прогалинах, де досить світла; під густими кронами їх майже нема.
function plantCopses(ground: Ground, share: number): Plant[] {
  if (!ground.edge) return [];
  const { minX, minZ, maxX, maxZ } = ground.edge;
  const plants: Plant[] = [];
  for (let row = Math.floor(minZ / COPSE); row * COPSE < maxZ; row += 1)
    for (let column = Math.floor(minX / COPSE); column * COPSE < maxX; column += 1) {
      const dice = createDice((Math.imul(column, 73856093) ^ Math.imul(row, 19349663)) >>> 0);
      const [x, z, luck] = [(column + dice.roll()) * COPSE, (row + dice.roll()) * COPSE, dice.roll()];
      if (!WOODY.has(ground.findGrowth(x, z).biome) || luck > (isLit(ground, x, z) ? 0.7 : 0.2)) continue;
      const count = Math.max(3, Math.floor(dice.between(SAPLINGS.count[0], SAPLINGS.count[1] + 1) * Math.min(1, share * 1.5)));
      for (let left = count; left > 0; left -= 1) {
        const [turn, out] = [dice.roll() * 6.283, dice.between(SAPLINGS.from, SAPLINGS.to)];
        plants.push(...plantAt(ground, SAPLINGS, x + Math.cos(turn) * out, z + Math.sin(turn) * out, dice));
      }
    }
  return plants;
}

const isLit = (ground: Ground, x: number, z: number) => ground.trees.every(({ at, model }) => model === "boulder" || Math.hypot(at[0] / 1000 - x, at[2] / 1000 - z) > 4.5);

function plantNest(ground: Ground, tree: PropNode, share: number): Plant[] {
  const [x, z] = [tree.at[0] / 1000, tree.at[2] / 1000];
  const dice = createDice((Math.imul(tree.at[0], 73856093) ^ Math.imul(tree.at[2], 19349663)) >>> 0);
  const nest = NESTS[tree.model]!;
  /// Підріст збивається з одного боку: рівне кільце довкола стовбура читалося б клумбою.
  const side = dice.roll() * 6.283;
  return nest.tiers.flatMap((tier) =>
    Array.from({ length: Math.floor(dice.between(tier.count[0], tier.count[1] + 1) * share) }, () => {
      const [turn, out] = [side + dice.between(-2.1, 2.1), dice.between(tier.from, tier.to) * nest.reach * tree.scale];
      return plantAt(ground, tier, x + Math.cos(turn) * out, z + Math.sin(turn) * out, dice);
    }).flat());
}

function plantAt(ground: Ground, tier: Tier, x: number, z: number, dice: Dice): Plant[] {
  const [y, soil, traits, { biome, share }] = [ground.findHeight(x, z), ground.findPaint(x, z), ground.map!.readTraits(x, z), ground.findGrowth(x, z)];
  const [pick, turn, size, squeeze, stretch, tone] = [dice.roll(), dice.roll() * 6.283, dice.between(...tier.size), dice.between(0.85, 1.2), dice.between(0.75, 1.3), dice.between(0.82, 1.12)];
  if (y === null || !soil || !FERTILE.has(soil) || share === 0 || traits.trodden > 0.1 || traits.damp > 0.45 || traits.bare > 0.85) return [];
  const name = tier.names[Math.floor(pick * tier.names.length)];
  return [{ name: isAutumn(soil, biome) ? AUTUMN[name] ?? name : name, x, y, z, soil, biome, turn, size, squeeze, stretch, tone, dry: soil === "autumn" ? 0.5 : 0, reach: 95 }];
}

const isAutumn = (soil: string, biome: Biome | null) => soil === "autumn" || biome === "autumn";
