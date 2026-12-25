import type { WallNode, WorldNode } from "@/rules/world3d/nodes";
import type { Vec3Mm } from "@/rules/world3d/units";

const wall = (id: string, at: Vec3Mm, length: number, yaw = 0, openings: WallNode["openings"] = []): WorldNode => ({ id, kind: "wall", at, yaw, size: [length, 9000, 300], material: "fieldstone", openings });
/// Двір над погребом: на півночі коротка стіна, на заході глуха, на сході стіна з аркою.
export const YARD_NODES: WorldNode[] = [
  { id: "yard", kind: "slab", at: [0, 0, 0], yaw: 0, size: [40_000, 300, 40_000], material: "planks", holes: [{ x: 3000, z: -3000, w: 2000, d: 2000 }] },
  { id: "cellar", kind: "slab", at: [0, -3000, 0], yaw: 0, size: [40_000, 300, 40_000], material: "planks", holes: [] },
  wall("short", [0, 0, 3000], 3000),
  wall("solid", [-3000, 0, 0], 40_000, 90),
  wall("arched", [3000, 0, 4000], 8000, 90, [{ id: "arch", kind: "arch", at: 0, width: 1200, height: 2200, sill: 0 }]),
];

/// Центр за метр над підлогою, радіус 20 футів — 6096 мм; тіло середнього — 400 мм.
export const FIREBALL_AT: Vec3Mm = [0, 1000, 0];
export const FIREBALL_FEET = 20;
type Case = { name: string; at: Vec3Mm; isHit: { RULES_2014: boolean; RULES_2024: boolean } };
const [ALWAYS, NEVER, ONLY_2014] = [{ RULES_2014: true, RULES_2024: true }, { RULES_2014: false, RULES_2024: false }, { RULES_2014: true, RULES_2024: false }];

export const FIREBALL_TARGETS: readonly Case[] = [
  { name: "союзник поруч із центром", at: [800, 0, -1200], isHit: ALWAYS },
  { name: "краєм тіла на межі", at: [0, 0, -6480], isHit: ALWAYS },
  { name: "на крок за межею", at: [0, 0, -6520], isHit: NEVER },
  { name: "у прорізі арки", at: [3000, 0, 4000], isHit: ALWAYS },
  { name: "за рогом короткої стіни", at: [0, 0, 4000], isHit: ONLY_2014 },
  { name: "за глухою стіною", at: [-4500, 0, 0], isHit: NEVER },
  { name: "у погребі під суцільною підлогою", at: [0, -3000, 0], isHit: NEVER },
  { name: "у погребі біля отвору", at: [3000, -3000, -3000], isHit: ONLY_2014 },
];
export const listHit = (ruleset: "RULES_2014" | "RULES_2024") => FIREBALL_TARGETS.filter(({ isHit }) => isHit[ruleset]).map(({ name }) => name);
