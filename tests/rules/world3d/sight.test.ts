import { describe, expect, it } from "vitest";
import { DEFAULT_LIGHT_LOOK, findPointSight as findFlatSight, buildSceneSight, type SceneLighting } from "@/rules/game-lighting";
import { findActorBody } from "@/rules/world3d/actor-body";
import { DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type LightNode, type WallNode, type WorldNode, type WorldRuntime, type WorldSettings } from "@/rules/world3d/nodes";
import { findSkyLighting } from "@/rules/world3d/sight/light";
import { buildWorldSight, cutHiddenStart, findCarriedLamp, findSeenActorKeys, judgeSight, type SightEye } from "@/rules/world3d/sight/sight";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildMillWorld } from "@/rules/world3d/templates/mill";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";

const HERO = findActorBody("MEDIUM");
const slab = (id: string, y: number, size = 24_000): WorldNode => ({ id, kind: "slab", at: [0, y, 0], yaw: 0, size: [size, 300, size], material: "planks", holes: [] });
const wall = (openings: WallNode["openings"] = []): WorldNode => ({ id: "wall", kind: "wall", at: [0, 0, 3000], yaw: 0, size: [24_000, 3000, 300], material: "fieldstone", openings });
const lamp = (at: Vec3Mm, reach: number): LightNode => ({ id: "lamp", kind: "light", at, yaw: 0, style: "lantern", color: 0, power: 1, reach });
const FLOOR = slab("floor", 0);
const NOON = { hour: 12 };
const NIGHT = { hour: 0 };
const eye = (more: Partial<SightEye> = {}): SightEye => ({ at: [0, 0, 0], body: HERO, darkvisionFeet: 0, ...more });

type Scene = { nodes: WorldNode[]; settings?: Partial<WorldSettings>; eyes?: SightEye[]; runtime?: Partial<WorldRuntime>; carried?: Parameters<typeof buildWorldSight>[0]["carried"] };
function look({ nodes, settings = NOON, eyes = [eye()], runtime = {}, carried }: Scene) {
  const state = { ...EMPTY_RUNTIME, ...runtime };
  return buildWorldSight({ space: buildWorldSpace(nodes, state), document: { settings: { ...DEFAULT_WORLD_SETTINGS, ...settings }, nodes }, runtime: state, eyes, carried });
}
const over = (z: number, y = 100): Vec3Mm => [0, y, z];

describe("що спиняє погляд", () => {
  it("глуха стіна й зачинені двері ховають, відчинені — ні", () => {
    const door: WallNode["openings"] = [{ id: "d", kind: "door", at: 0, width: 1200, height: 2200, sill: 0 }];
    expect(look({ nodes: [FLOOR, wall()] }).findPointSight(over(6000))).toBe("hidden");
    expect(look({ nodes: [FLOOR, wall(door)] }).findPointSight(over(6000))).toBe("hidden");
    expect(look({ nodes: [FLOOR, wall(door)], runtime: { openings: { "wall:d": "open" } } }).findPointSight(over(6000))).toBe("bright");
  });

  it("крізь вікно видно груди, а землю просто під ним — ні", () => {
    const sight = look({ nodes: [FLOOR, wall([{ id: "w", kind: "window", at: 0, width: 1200, height: 1200, sill: 1000 }])] });
    expect([sight.findPointSight(over(4000, 1500)), sight.findPointSight(over(3400, 100))]).toEqual(["bright", "hidden"]);
    expect(sight.isBodySeen({ at: over(5000, 0), body: HERO })).toBe(true);
  });

  it("поверх над головою й під ногами схований, проріз відкриває", () => {
    const upper = slab("upper", 3300, 24_000);
    const holed = { ...upper, holes: [{ x: 0, z: 2000, w: 2500, d: 2500 }] } as WorldNode;
    const above = { at: [0, 3300, 4300] as Vec3Mm, body: HERO };
    expect(look({ nodes: [FLOOR, upper] }).isBodySeen(above)).toBe(false);
    expect(look({ nodes: [FLOOR, holed] }).isBodySeen({ at: [0, 3300, 3600], body: HERO })).toBe(true);
    expect(look({ nodes: [FLOOR, upper], eyes: [eye({ at: [0, 3300, 0] })] }).findPointSight(over(2000))).toBe("hidden");
  });
});

describe("світло", () => {
  it("година дає день, сутінки й ніч, підземелля завжди темне", () => {
    expect([12, 6.2, 19.3, 0, 23].map((hour) => findSkyLighting({ hour, isUnderground: false }))).toEqual(["bright", "dim", "dim", "dark", "dark"]);
    expect(findSkyLighting({ hour: 12, isUnderground: true })).toBe("dark");
  });

  it("під дахом удень сутінь, у глухій кімнаті — темрява", () => {
    const roof = { ...slab("roof", 3300, 6000), at: [0, 3300, 0] } as WorldNode;
    expect(look({ nodes: [FLOOR, roof] }).findPointSight(over(2000))).toBe("dim");
    expect(look({ nodes: [FLOOR, roof], settings: { hour: 6.2 } }).findPointSight(over(2000))).toBe("hidden");
    const walls = [0, 90, 180, 270].map((yaw): WorldNode => ({ ...(wall() as WallNode), id: `wall-${yaw}`, yaw, at: [Math.sin((yaw * Math.PI) / 180) * 3000, 0, Math.cos((yaw * Math.PI) / 180) * 3000], size: [6300, 3000, 300] }));
    expect(look({ nodes: [FLOOR, roof, ...walls] }).findPointSight(over(2400))).toBe("hidden");
  });

  it("ліхтар світить яскраво до половини, далі тьмяно, крізь стіну — ні", () => {
    const scene = { nodes: [FLOOR, lamp([0, 1500, 0], 8000)], settings: NIGHT, eyes: [eye({ at: [-3000, 0, 0] })] };
    expect([2000, 6000, 9000].map((z) => look(scene).findPointSight(over(z)))).toEqual(["bright", "dim", "hidden"]);
    expect(look({ ...scene, runtime: { lights: { lamp: "off" } } }).findPointSight(over(2000))).toBe("hidden");
    const door: WallNode["openings"] = [{ id: "arch", kind: "arch", at: 5000, width: 1500, height: 2500, sill: 0 }];
    expect(look({ ...scene, nodes: [...scene.nodes, wall(door)], eyes: [eye({ at: [5000, 0, 0] })] }).findPointSight([-1000, 100, 3500])).toBe("hidden");
  });

  it("другий ліхтар ближче перемагає тьмяне світло першого", () => {
    const nodes = [FLOOR, lamp([0, 1500, 0], 8000), { ...lamp([0, 1500, 7000], 6000), id: "near" }, { ...lamp([5000, 1500, 6000], 8000), id: "far" }];
    expect(look({ nodes, settings: NIGHT }).findPointSight(over(6000))).toBe("bright");
  });

  it("вогнище не затуляє власного вогню, а зала млина ним освітлена", () => {
    const hearth: WorldNode = { id: "hearth", kind: "prop", at: [0, 0, 0], yaw: 0, model: "hearth", scale: 1 };
    const scene = { settings: NIGHT, eyes: [eye({ at: [0, 0, 5000] })] };
    expect(look({ ...scene, nodes: [FLOOR, hearth, lamp([0, 700, 0], 8000)] }).findPointSight(over(2500))).toBe("bright");
    const { nodes, settings } = buildMillWorld();
    const sight = look({ nodes, settings: { ...settings, hour: 0 }, eyes: [eye({ at: [-7000, 0, -2400] })] });
    expect(sight.findPointSight([-8500, 100, -1200])).toBe("bright");
  });

  it("світло в руках іде з героєм", () => {
    const carried = [findCarriedLamp({ at: [0, 0, 0], body: HERO }, { brightFeet: 20, dimFeet: 20 })];
    const sight = look({ nodes: [FLOOR], settings: NIGHT, carried });
    expect([toMm(15), toMm(35)].map((z) => sight.findPointSight(over(z)))).toEqual(["bright", "dim"]);
  });
});

describe("очі", () => {
  it("темний зір бачить у пітьмі до своєї межі, без нього — лише власна клітинка", () => {
    const night = { nodes: [FLOOR], settings: NIGHT };
    expect([1000, 9000].map((z) => look(night).findPointSight(over(z)))).toEqual(["dim", "hidden"]);
    expect([5000, 11_000].map((z) => look({ ...night, eyes: [eye({ darkvisionFeet: 30 })] }).findPointSight(over(z)))).toEqual(["dim", "hidden"]);
  });

  it("засліплений удень має лише власну клітинку", () => {
    const sight = look({ nodes: [FLOOR], eyes: [eye({ isBlinded: true, darkvisionFeet: 60 })] });
    expect([1000, 4000].map((z) => sight.findPointSight(over(z)))).toEqual(["dim", "hidden"]);
  });

  it("без очей не видно нічого, а власний герой лишається", () => {
    const sight = look({ nodes: [FLOOR], eyes: [] });
    const actors = ["hero:1", "creature:2"].map((key) => ({ key, at: over(1000, 0), body: HERO }));
    expect([...findSeenActorKeys(sight, actors, new Set(["hero:1"]))]).toEqual(["hero:1"]);
    expect([...findSeenActorKeys(look({ nodes: [FLOOR] }), actors, new Set())]).toEqual(["hero:1", "creature:2"]);
  });

  it("шлях чужого починається там, де його видно", () => {
    const points = [over(1), over(2), over(3)];
    expect(cutHiddenStart(points, ([, , z]) => z >= 2)).toEqual(points.slice(1));
    expect(cutHiddenStart(points, () => false)).toEqual([over(3)]);
  });
});

describe("згода з пласкою мапою", () => {
  const flat = (lighting: SceneLighting, darkvisionFeet: number, light: { brightFeet: number; dimFeet: number }, feet: number) => {
    const frame = { aspect: 1, grid: { columns: 40, offsetX: 0, offsetY: 0 } } as unknown as Parameters<typeof findFlatSight>[1] & { grid: { columns: number } };
    const share = (value: number) => value / 5 / 40;
    const sight = buildSceneSight({ lighting, segments: [], lights: [{ at: { x: 0.5, y: 0.5 }, look: DEFAULT_LIGHT_LOOK, ...light }], eyes: [{ at: { x: 0.5, y: 0.5 }, darkvisionFeet }], frame: frame as never, aspect: 1 });
    return findFlatSight({ x: 0.5 + share(feet), y: 0.5 }, sight!);
  };

  it.each([["bright", 0], ["dim", 0], ["dim", 30], ["dark", 0], ["dark", 30]] as const)("сцена %s, темний зір %i", (lighting, darkvision) => {
    for (const light of [{ brightFeet: 0, dimFeet: 0 }, { brightFeet: 10, dimFeet: 20 }])
      for (const feet of [3, 8, 15, 25, 60]) {
        const lampLight = feet <= light.brightFeet ? "bright" : feet <= light.brightFeet + light.dimFeet ? "dim" : "dark";
        expect(judgeSight({ sky: lighting, lamp: lampLight }, feet <= darkvision, feet <= 5), `${feet} фт`).toBe(flat(lighting, darkvision, light, feet));
      }
  });
});
