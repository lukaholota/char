import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findAimLine } from "@/rules/world3d/combat/aim-line";
import { addOpening, type OpeningPreset } from "@/rules/world3d/edit/openings";
import type { WallNode, WorldNode } from "@/rules/world3d/nodes";
import { findWorldPath, WORLD_MOVE_MODES } from "@/rules/world3d/path";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildMillWorld } from "@/rules/world3d/templates/mill";

const FLOOR: WorldNode = { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [12_000, 300, 24_000], material: "planks", holes: [] };
const WALL: WallNode = { id: "wall", kind: "wall", at: [0, 0, 0], yaw: 0, size: [12_000, 4000, 500], material: "fieldstone", openings: [] };
const buildYard = (preset: OpeningPreset | null) => buildWorldSpace([FLOOR, preset ? addOpening(WALL, preset, 0, () => "hole")!.wall : WALL]);

describe("бійниця", () => {
  const yard = buildYard("slit");
  it.each([1500, 3000, 6000, 9000])("за %i мм від муру: того, хто за бійницею, видно, а укриття — три чверті", (away) => {
    for (const side of [-1, 1]) {
      const line = findAimLine(yard, { at: [0, 0, side * away], size: "MEDIUM" }, { at: [0, 0, side * -900], size: "MEDIUM" }, []);
      expect(line).toMatchObject({ cover: "threeQuarters", isSeen: true, isBehindGlass: false });
    }
  });

  it("збоку від бійниці мур закриває повністю", () => {
    expect(findAimLine(yard, { at: [0, 0, -6000], size: "MEDIUM" }, { at: [3000, 0, 900], size: "MEDIUM" }, [])).toMatchObject({ cover: "total", isSeen: false });
  });

  it("не пропускає жодного тіла: мур перетинають лише поверху", () => {
    const listCrossings = (space: typeof yard) => ["TINY", "SMALL", "MEDIUM", "LARGE"].flatMap((size) => WORLD_MOVE_MODES.map((mode) => {
      const route = findWorldPath(space, { from: [0, 0, -2000], goal: [0, 0, 2000], body: findActorBody(size), mode });
      return [size, mode, route.ok ? Math.min(...route.path.points.filter(([, , z]) => Math.abs(z) <= 750).map(([, y]) => y).filter((y) => y > 0)) : route.reason];
    }));
    expect(listCrossings(yard)).toEqual(listCrossings(buildYard(null)));
    expect(listCrossings(buildYard("arch"))).not.toEqual(listCrossings(yard));
  }, 30_000);

  it("у вежі млина бійниці теж без скла", () => {
    const slits = buildMillWorld().nodes.flatMap((node) => (node.kind === "wall" ? node.openings.filter(({ id }) => id === "slit") : []));
    expect(slits.map(({ kind, width }) => [kind, width])).toEqual(Array(3).fill(["arch", 350]));
  });
});
