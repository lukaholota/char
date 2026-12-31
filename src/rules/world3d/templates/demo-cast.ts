import { findActorBody } from "../actor-body";
import type { Body, WorldSpace } from "../space";
import type { WorldTemplate } from "../template-names";
import { findFacing } from "../turn";
import { DRAGON_DEPTH_MM } from "./mountain";
import type { Vec3Mm } from "../units";

export type DemoTemplate = Extract<WorldTemplate, "mill" | "salt" | "dragon" | "bridge" | "cathedral" | "druid">;
type DemoGroup = { at: Vec3Mm; side?: "ally" | "foe"; creatures: readonly (readonly [key: string, count: number])[] };
export type DemoCreature = { creatureKey: string; at: Vec3Mm; supportId: string; facing: number; isAlly: boolean; isFighting: boolean };

/// Склади млина й соляних печер показують усі звірині моделі, склад гори дракона — лише її мешканців.
export const hasDemoCast = (template: WorldTemplate): template is DemoTemplate => template in DEMO_CASTS;

/// Перша група — загін: на її першу істоту камера дивиться, коли сцену відкрито вперше.
export const DEMO_CASTS: Record<DemoTemplate, readonly DemoGroup[]> = {
  mill: [
    { at: [-13_500, 0, 5500], side: "ally", creatures: [["knight", 1], ["veteran", 1], ["guard", 2], ["scout", 1]] },
    { at: [-19_500, 0, 6500], side: "foe", creatures: [["goblin-boss", 1], ["goblin", 4], ["wolf", 2], ["ogre", 1]] },
    { at: [-9000, 4572, -2500], creatures: [["bandit-captain", 1], ["bandit", 3]] },
    { at: [-4200, -3000, -8000], creatures: [["rat", 1], ["giant-rat", 3], ["spider", 1], ["giant-wolf-spider", 2], ["gray-ooze", 1]] },
    { at: [-15_000, 0, 14_000], creatures: [["commoner", 2], ["thug", 2], ["swashbuckler", 1], ["pirate-captain", 1], ["warrior-veteran", 1]] },
    { at: [-25_000, 0, -4000], creatures: [["dire-wolf", 1], ["winter-wolf", 1], ["worg", 1], ["werewolf", 1], ["griffon", 1], ["dire-worg", 1], ["black-bear", 1], ["brown-bear", 1], ["polar-bear", 1]] },
    { at: [-25_000, 0, 17_000], creatures: [["red-dragon-wyrmling", 1], ["black-dragon-wyrmling", 1], ["blue-dragon-wyrmling", 1], ["green-dragon-wyrmling", 1], ["white-dragon-wyrmling", 1], ["brass-dragon-wyrmling", 1], ["bronze-dragon-wyrmling", 1], ["copper-dragon-wyrmling", 1], ["gold-dragon-wyrmling", 1], ["silver-dragon-wyrmling", 1]] },
    { at: [13_000, 1400, 4000], creatures: [["constrictor-snake", 1], ["giant-constrictor-snake", 1], ["poisonous-snake", 1], ["giant-poisonous-snake", 1], ["giant-spider", 1], ["phase-spider", 1]] },
    { at: [13_000, 1400, -7000], creatures: [["myconid-sovereign", 1], ["myconid-adult", 2], ["myconid-sprout", 2], ["ochre-jelly", 1], ["black-pudding", 1], ["psychic-gray-ooze", 1]] },
    { at: [13_000, 1400, 15_000], creatures: [["orc", 2], ["bugbear", 1], ["bugbear-warrior", 1], ["kobold", 2], ["goblin-minion", 2]] },
    { at: [-25_000, 0, -17_000], creatures: [["beholder", 1], ["beholder-zombie", 1], ["lemure", 3], ["dretch", 2], ["manes", 2], ["imp", 1], ["quasit", 1], ["skeleton", 3], ["zombie", 2], ["ogre-zombie", 1]] },
  ],
  dragon: [
    { at: [800, 0, 22_000], side: "ally", creatures: [["knight", 1], ["veteran", 1], ["guard", 2], ["scout", 1]] },
    { at: [500, 0, 11_000], side: "foe", creatures: [["kobold", 4]] },
    { at: [-2500, 0, -11_000], creatures: [["red-dragon-wyrmling", 1], ["kobold", 3]] },
    { at: [-12_500, DRAGON_DEPTH_MM, -19_000], creatures: [["skeleton", 3]] },
    { at: [1000, 13_000, -9500], creatures: [["griffon", 1]] },
  ],
  salt: [
    { at: [1500, 0, 8500], side: "ally", creatures: [["knight", 1], ["veteran", 1], ["guard", 2], ["scout", 1]] },
    { at: [3000, 0, 1000], side: "foe", creatures: [["ogre", 1], ["skeleton", 3], ["zombie", 3], ["werewolf", 1]] },
    { at: [0, 0, 25_000], creatures: [["commoner", 2], ["warrior-veteran", 1], ["wolf", 3], ["dire-wolf", 1]] },
    { at: [20_000, 2600, 1000], creatures: [["bandit-captain", 1], ["bandit", 3], ["thug", 2], ["swashbuckler", 1], ["pirate-captain", 1]] },
    { at: [0, 2600, -21_000], creatures: [["red-dragon-wyrmling", 1], ["black-dragon-wyrmling", 1], ["blue-dragon-wyrmling", 1], ["green-dragon-wyrmling", 1], ["white-dragon-wyrmling", 1], ["brass-dragon-wyrmling", 1], ["bronze-dragon-wyrmling", 1], ["copper-dragon-wyrmling", 1], ["gold-dragon-wyrmling", 1], ["silver-dragon-wyrmling", 1]] },
    { at: [-19_000, 2600, -22_000], creatures: [["gray-ooze", 1], ["ochre-jelly", 1], ["black-pudding", 1], ["psychic-gray-ooze", 1]] },
    { at: [-5000, 0, -4000], creatures: [["beholder", 1], ["beholder-zombie", 1], ["lemure", 3], ["dretch", 2], ["manes", 2], ["imp", 2], ["quasit", 1], ["giant-spider", 1], ["phase-spider", 1], ["giant-wolf-spider", 2], ["spider", 1], ["rat", 1], ["giant-rat", 3]] },
    { at: [6000, 0, -4000], creatures: [["myconid-sovereign", 1], ["myconid-adult", 2], ["myconid-sprout", 2], ["constrictor-snake", 1], ["giant-constrictor-snake", 1], ["poisonous-snake", 1], ["giant-poisonous-snake", 1]] },
    { at: [8000, 0, 5000], creatures: [["goblin-boss", 1], ["goblin", 3], ["goblin-minion", 1], ["orc", 2], ["bugbear", 1], ["bugbear-warrior", 1], ["kobold", 2]] },
    { at: [21_000, 2600, -2500], creatures: [["winter-wolf", 1], ["worg", 1], ["dire-worg", 1], ["griffon", 1], ["black-bear", 1], ["brown-bear", 1], ["polar-bear", 1]] },
  ],
  bridge: [
    { at: [-11_000, 0, 0], side: "ally", creatures: [["knight", 1], ["veteran", 1], ["guard", 2], ["scout", 1]] },
    { at: [10_000, 0, 0], side: "foe", creatures: [["bandit-captain", 1], ["bandit", 3], ["thug", 2]] },
    { at: [17_000, 2600, -13_000], side: "foe", creatures: [["bandit", 3]] },
  ],
  cathedral: [
    { at: [0, 0, 21_000], side: "ally", creatures: [["knight", 1], ["veteran", 1], ["guard", 2], ["scout", 1]] },
    { at: [0, 60, -5000], side: "foe", creatures: [["skeleton", 4], ["zombie", 3]] },
    { at: [0, 660, -13_500], side: "foe", creatures: [["bandit-captain", 1], ["bandit", 2]] },
    { at: [-15_000, 0, 6000], side: "foe", creatures: [["skeleton", 2], ["zombie", 2]] },
  ],
  druid: [
    { at: [1000, 0, 15_000], side: "ally", creatures: [["knight", 1], ["veteran", 1], ["guard", 2], ["scout", 1]] },
    { at: [13_000, 0, 8000], side: "foe", creatures: [["goblin-boss", 1], ["goblin", 4], ["worg", 2]] },
    { at: [-7000, 0, 4000], creatures: [["commoner", 3], ["wolf", 2], ["dire-wolf", 1]] },
  ],
};

const SPOT_STEP_MM = 900;
const SPOT_RINGS = 12;
const STOREY_MM = 800;
const ELBOW_ROOM_MM = 300;

const OFFSETS = Array.from({ length: (SPOT_RINGS * 2 + 1) ** 2 }, (_, index): [number, number] => [
  ((index % (SPOT_RINGS * 2 + 1)) - SPOT_RINGS) * SPOT_STEP_MM,
  (Math.floor(index / (SPOT_RINGS * 2 + 1)) - SPOT_RINGS) * SPOT_STEP_MM,
]).sort((left, right) => Math.hypot(...left) - Math.hypot(...right));

type Spot = { at: Vec3Mm; supportId: string; body: Body };

const isCrowded = (spot: Spot, taken: readonly Spot[]) => taken.some(({ at, body }) =>
  Math.hypot(at[0] - spot.at[0], at[2] - spot.at[2]) < body.radius + spot.body.radius + ELBOW_ROOM_MM
  && Math.abs(at[1] - spot.at[1]) < Math.max(body.height, spot.body.height));

function findSpot(space: WorldSpace, centre: Vec3Mm, body: Body, taken: readonly Spot[]): Spot | null {
  for (const [dx, dz] of OFFSETS) {
    const [x, z] = [centre[0] + dx, centre[2] + dz];
    const [surface] = space.listSurfaces(x, z)
      .filter(({ y, isDeep }) => !isDeep && Math.abs(y - centre[1]) <= STOREY_MM)
      .sort((left, right) => Math.abs(left.y - centre[1]) - Math.abs(right.y - centre[1]));
    if (!surface) continue;
    const spot: Spot = { at: [x, Math.round(surface.y), z], supportId: surface.supportId, body };
    if (space.isBodyClear(spot.at, body) && !isCrowded(spot, taken)) return spot;
  }
  return null;
}

/// Супротивники дивляться одне на одного, решта — на загін. Кому місця не знайшлося, того в складі немає.
export function planDemoCast(template: DemoTemplate, space: WorldSpace, findSize: (creatureKey: string) => string): DemoCreature[] {
  const groups = DEMO_CASTS[template];
  const [allies, foes] = [groups.find(({ side }) => side === "ally")!, groups.find(({ side }) => side === "foe")!];
  const taken: Spot[] = [];
  return groups.flatMap(({ at: centre, side, creatures }) => creatures.flatMap(([creatureKey, count]) => Array.from({ length: count }, () => {
    const spot = findSpot(space, centre, findActorBody(findSize(creatureKey)), taken);
    if (!spot) return [];
    taken.push(spot);
    const facing = findFacing(spot.at, side === "ally" ? foes.at : allies.at, 0);
    return [{ creatureKey, at: spot.at, supportId: spot.supportId, facing, isAlly: side === "ally", isFighting: side !== undefined }];
  }).flat()));
}
