import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findAimLine, type AimSide } from "@/rules/world3d/combat/aim-line";
import { describeAim } from "@/rules/world3d/combat/aim-notes";
import { addOpening, type OpeningPreset } from "@/rules/world3d/edit/openings";
import type { WallNode, WorldNode } from "@/rules/world3d/nodes";
import { findWorldPath, WORLD_MOVE_MODES } from "@/rules/world3d/path";
import { BLOCKS_MOVE } from "@/rules/world3d/solids";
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

  const listBonuses = (line: ReturnType<typeof findAimLine>) => (["RULES_2014", "RULES_2024"] as const).map((ruleset) =>
    describeAim({ ruleset, kind: "attack", isDexteritySave: false, range: { reachFeet: null, normalFeet: 150, longFeet: 600 }, line, attacker: [], target: [], isFoeAdjacent: false }))
    .map(({ coverBonus, disadvantages, warnings }) => [coverBonus, ...disadvantages, ...warnings]);

  it.each([1500, 3000, 6000, 12_000, 25_000])("стрілець за бійницею поціляє назовні за %i мм без завад, а в нього — +5 до КБ, в обох редакціях", (away) => {
    const [archer, foe]: AimSide[] = [{ at: [0, 0, 900], size: "MEDIUM" }, { at: [0, 0, -away], size: "MEDIUM" }];
    const [out, back] = [findAimLine(yard, archer, foe, []), findAimLine(yard, foe, archer, [])];
    expect([out.cover, out.isSeen, listBonuses(out)]).toEqual(["none", true, [[0], [0]]]);
    expect([back.cover, back.isSeen, listBonuses(back)]).toEqual(["threeQuarters", true, [[5], [5]]]);
  });

  it("низька скриня під бійницею не міняє ні огляду, ні укриття", () => {
    const chest: WorldNode = { id: "chest", kind: "block", at: [0, 0, -700], yaw: 0, size: [1200, 700, 600], material: "planks", shape: "box" };
    const space = buildWorldSpace([FLOOR, addOpening(WALL, "slit", 0, () => "hole")!.wall, chest]);
    const [archer, foe]: AimSide[] = [{ at: [0, 0, 900], size: "MEDIUM" }, { at: [0, 0, -6000], size: "MEDIUM" }];
    expect(findAimLine(space, archer, foe, [])).toMatchObject({ cover: "none", isSeen: true });
    expect(findAimLine(space, foe, archer, [])).toMatchObject({ cover: "threeQuarters", isSeen: true });
  });

  it("з вежі млина крізь бійницю дістають до двору, а вежа дає стрільцеві три чверті", () => {
    const { nodes } = buildMillWorld();
    const space = buildWorldSpace(nodes);
    const [x, floor, z] = nodes.find(({ id }) => id === "tower-mid")!.at;
    const yardAt = [x, space.findRayHit([x, 30_000, z - 20_000], [x, -20_000, z - 20_000], () => 1, BLOCKS_MOVE)!.point[1], z - 20_000] as const;
    const [archer, foe]: AimSide[] = [{ at: [x, floor, z - 2250], size: "MEDIUM" }, { at: [...yardAt], size: "MEDIUM" }];
    expect(findAimLine(space, archer, foe, [])).toMatchObject({ cover: "none", isSeen: true });
    expect(findAimLine(space, foe, archer, [])).toMatchObject({ cover: "threeQuarters", isSeen: true });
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
