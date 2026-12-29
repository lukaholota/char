import { Vector3 } from "three";
import { expect, it } from "vitest";
import { Cutaway } from "@/components/games/world3d/cutaway";
import type { PartStates } from "@/components/games/world3d/part-states";
import { createShadowMaterials, createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";
import { WorldMesh } from "@/components/games/world3d/world-mesh";
import { DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type WorldNode } from "@/rules/world3d/nodes";
import { projectWorldForPlayer } from "@/rules/world3d/projection";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import type { Vec3Mm } from "@/rules/world3d/units";

const SECRETS = ["cellar", "cellar-floor", "chest", "hidden-loft"];
const HOUSE: WorldNode[] = [
  ...buildTerrainTiles({ corner: [-16_000, 0, -16_000], tiles: [1, 1], side: 32, cell: 1000, findHeight: () => 0, findPaint: () => "grass" }),
  { id: "house", kind: "zone", use: "interior", at: [0, -3000, 0], yaw: 0, size: [6000, 7000, 6000] },
  { id: "roof", kind: "roof", at: [0, 3000, 0], yaw: 0, size: [6400, 1800, 6400], material: "shingle", shape: "gable" },
  { id: "cellar", kind: "cut", at: [1500, -2500, 0], yaw: 0, size: [2400, 2500, 2400], isSecret: true },
  { id: "cellar-floor", kind: "slab", at: [1500, -2400, 0], yaw: 0, size: [2400, 100, 2400], material: "stone", holes: [], isSecret: true },
  { id: "chest", kind: "prop", model: "chest", at: [1500, -2400, 0], yaw: 0, scale: 1, isSecret: true },
  { id: "hidden-loft", kind: "slab", at: [0, 2700, 0], yaw: 0, size: [6000, 200, 6000], material: "planks", holes: [], isSecret: true },
] as WorldNode[];
const HERO: Vec3Mm = [0, 0, 0];

it("місце, яке майстер сховав назад посеред розрізу, зникає тим самим показом, а дах відступає далі без ривка", () => {
  const shared = createSharedUniforms();
  const mesh = new WorldMesh({ solid: createWorldMaterial(shared, "solid"), terrain: createWorldMaterial(shared, "terrain"), shadows: createShadowMaterials(shared) });
  mesh.land.isLate = true;
  const drawn = new Map<number, number>();
  const cutaway = new Cutaway({ set: (part: number, visible: number) => void drawn.set(part, visible) } as unknown as PartStates);
  const show = (revealed: string[]) => {
    const { document, runtime } = projectWorldForPlayer({ settings: DEFAULT_WORLD_SETTINGS, nodes: HOUSE }, { ...EMPTY_RUNTIME, revealed });
    mesh.show(document.nodes, runtime);
    cutaway.show(document.nodes, mesh.findPart, runtime);
    return buildWorldSpace(document.nodes, runtime);
  };
  const readRoof = () => drawn.get(mesh.findPart("roof"))!;
  const listPits = () => mesh.land.root.children[1].children;
  const listSeen = () => [...mesh.weighNodes().keys()].filter((id) => SECRETS.includes(id));

  let space = show(SECRETS);
  while (mesh.land.isBusy) mesh.land.advance(1000);
  expect([listSeen(), listPits().length]).toEqual([["cellar-floor", "chest", "hidden-loft"], 1]);
  for (let frame = 0; frame < 9; frame += 1) cutaway.update({ at: HERO, camera: new Vector3(0, 14, 6), distance: 15 }, space, 1 / 60);
  const roof = readRoof();
  expect(roof).toBeGreaterThan(0);
  expect(roof).toBeLessThan(1);

  space = show([]);
  expect([listSeen(), listPits().length]).toEqual([[], 0]);
  expect(space.findRayHit([1500, 1000, 0], [1500, -4000, 0])?.supportId).toMatch(/^ground/);
  expect(readRoof()).toBe(roof);
  cutaway.update({ at: HERO, camera: new Vector3(0, 14, 6), distance: 15 }, space, 1 / 60);
  expect(readRoof()).toBeLessThan(roof);
  mesh.dispose();
}, 30_000);
