import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { applyEdits } from "@/rules/world3d/edit/document";
import { findNodeBox } from "@/rules/world3d/edit/node-box";
import { placeAssembly } from "@/rules/world3d/edit/presets";
import { EMPTY_RUNTIME, type WallNode, type WorldNode, type WorldRuntime } from "@/rules/world3d/nodes";
import { parseWorldNode, parseWorldSettings } from "@/rules/world3d/parse";
import { findWorldPath } from "@/rules/world3d/path";
import { WORLD_PROPS } from "@/rules/world3d/props";
import { buildNodeSolids } from "@/rules/world3d/solids";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { LIBRARY_ASSEMBLIES } from "@/rules/world3d/templates/library";
import { listWorldThings } from "@/rules/world3d/things";
import { rotateFlat } from "@/rules/world3d/units";
import { createIds } from "./helpers";
import { findBlockedPassages, findCollisions } from "./passages";

const place = (name: string) => {
  const world = buildWorldFromTemplate("empty");
  const { build } = LIBRARY_ASSEMBLIES.find((assembly) => assembly.name === name)!;
  return applyEdits(world, placeAssembly(world, build(), [0, 0, 0], createIds()));
};

describe("бібліотека збірок", () => {
  it.each(LIBRARY_ASSEMBLIES.map(({ name }) => name))("«%s» стає порогом на землю, проходить розбір і не зависає", (name) => {
    const world = place(name);
    const own = world.nodes.filter(({ group }) => group === name);
    expect(own.length).toBeGreaterThan(5);
    for (const node of world.nodes) expect(parseWorldNode(node), `${node.name ?? node.id}`).not.toBeNull();
    expect(parseWorldSettings(world.settings)).not.toBeNull();
    const walls = own.filter((node) => node.kind === "wall" && node.top !== "rail" && node.at[1] > -1000);
    if (walls.length) expect(Math.min(...walls.map(({ at }) => at[1]))).toBe(0);
    for (const node of own) if (node.kind === "slab" && node.at[1] > -1000) expect(node.at[1], `${node.name ?? node.id} врівень із травою`).toBeGreaterThanOrEqual(50);
    const known = new Set(world.settings.levels.map(({ id }) => id));
    for (const node of own) if (node.level) expect(known.has(node.level), node.id).toBe(true);
  });

  it("начиння кімнат, прикраси стін, грядка й хвіртка не заступають ходи й огляду та не роблять підлогу важкою", () => {
    const floor: WorldNode = { id: "floor", kind: "block", at: [0, -300, 0], yaw: 0, size: [6000, 300, 6000], material: "planks", shape: "box" };
    const things = (["hide", "floorStraw", "feast", "wallShelf", "wallShield", "wallTrophy", "lanternHook", "gardenBed", "wicketGate"] as const).map((model): WorldNode => ({ id: model, kind: "prop", model, at: [0, 0, 0], yaw: 0, scale: 1 }));
    const [bare, dressed] = [[floor], [floor, ...things]].map((nodes) => buildWorldSpace(nodes));
    expect(things.flatMap((node) => buildNodeSolids(node, EMPTY_RUNTIME))).toEqual([]);
    expect(dressed.listSurfaces(0, 0)).toEqual(bare.listSurfaces(0, 0));
  });

  it("Таверна й Млин приносять свої поверхи з назвами", () => {
    expect(place("Таверна").settings.levels.map(({ name }) => name)).toEqual(["Погріб", "Перший поверх", "Другий поверх"]);
    expect(place("Млин").settings.levels).toHaveLength(3);
  });

  it.each(LIBRARY_ASSEMBLIES.map(({ name }) => name))("«%s»: речі не заступають дверей, сходів і люків та не стоять одна в одній", (name) => {
    const nodes = LIBRARY_ASSEMBLIES.find((assembly) => assembly.name === name)!.build();
    expect(new Set(nodes.map(({ id }) => id)).size).toBe(nodes.length);
    expect(findBlockedPassages(nodes)).toEqual([]);
    expect(findCollisions(nodes)).toEqual([]);
  });

  const withCellar = LIBRARY_ASSEMBLIES.map(({ name, build }) => ({ name, nodes: build() })).filter(({ nodes }) => nodes.some(({ kind }) => kind === "cut"));
  it("погріб мають Таверна, Склеп і Млин", () => expect(withCellar.map(({ name }) => name)).toEqual(["Таверна", "Склеп", "Млин"]));
  it.each(withCellar)("«$name»: ґрунт вийнято рівно до стін погреба, ями довкола немає", ({ nodes }) => {
    const cut = nodes.find((node) => node.kind === "cut")!;
    const walls = nodes.filter((node): node is WallNode => node.kind === "wall" && node.at[1] < -1000);
    for (const [axis, size] of [[0, cut.size[0]], [2, cut.size[2]]] as const) {
      const across = walls.filter(({ yaw }) => (Math.abs(yaw % 180) === 90) === (axis === 0)).map(({ at }) => at[axis]);
      const thickness = Math.max(...walls.map((wall) => wall.size[2]));
      for (const [edge, wall] of [[cut.at[axis] - size / 2, Math.min(...across)], [cut.at[axis] + size / 2, Math.max(...across)]]) expect(Math.abs(edge - wall), `край виїмки ${edge}, стіна ${wall}`).toBeLessThan(thickness / 2);
    }
  });

  it("стільці й крісла поруч зі столом чи вогнищем дивляться на нього, а не спинкою", () => {
    const seats = LIBRARY_ASSEMBLIES.flatMap(({ name, build }) => {
      const props = build().filter((node) => node.kind === "prop");
      const goals = props.filter(({ model }) => ["table", "roundTable", "desk", "hearth"].includes(model));
      return props.filter(({ model }) => model === "chair" || model === "armchair").map((seat) => {
        const away = (goal: WorldNode) => Math.hypot(goal.at[0] - seat.at[0], goal.at[2] - seat.at[2]);
        const goal = goals.filter(({ at }) => Math.abs(at[1] - seat.at[1]) < 500).sort((a, b) => away(a) - away(b))[0];
        const face = rotateFlat(0, -1, seat.yaw);
        const turn = (face.x * (goal.at[0] - seat.at[0]) + face.z * (goal.at[2] - seat.at[2])) / away(goal);
        return { name: `${name}: ${seat.model} ${seat.at} → ${goal.model}`, away: away(goal), turn };
      });
    });
    expect(seats.filter(({ away }) => away < 1700).length).toBeGreaterThanOrEqual(7);
    expect(seats.filter(({ away, turn }) => away < 1700 && turn < Math.cos(Math.PI / 6)).map(({ name }) => name)).toEqual([]);
  });

  it("перевірка бачить бочку у дверях і скриню в стіні", () => {
    const nodes = LIBRARY_ASSEMBLIES[0].build();
    const put = (model: string, x: number, z: number): WorldNode[] => [...nodes, { id: "extra", kind: "prop", model, at: [x, 60, z], yaw: 0, scale: 1 }];
    expect(findBlockedPassages(put("barrel", -152, 1200))).toHaveLength(1);
    expect(findCollisions(put("chest", -3000, 900))).toContainEqual(expect.stringMatching(/chest extra .*× стіна/));
  });

  type Body = ReturnType<typeof findActorBody>;
  type Point = [number, number, number];
  const FIVE_FEET_WIDE = { ...findActorBody("MEDIUM"), radius: 700 };
  const WIDE_PASSAGE = { ...findActorBody("MEDIUM"), radius: 750 };
  const open = (nodes: readonly WorldNode[]) => nodes.map((node) => (node.kind === "wall" ? { ...node, openings: node.openings.map((hole) => ({ ...hole, isOpen: true as const })) } : node.kind === "hatch" ? { ...node, isOpen: true as const } : node));

  it("контрфорси Вежі стоять по обидва боки дверей однаково й не ближче 1 м до отвору", () => {
    const nodes = LIBRARY_ASSEMBLIES.find(({ name }) => name === "Вежа")!.build();
    const front = nodes.find(({ id }) => id === "tower-south")!;
    const doorEdge = front.kind === "wall" ? front.openings.find(({ kind }) => kind === "arch")!.width / 2 : 0;
    const gaps = nodes.flatMap((node) => (node.kind === "prop" && node.model === "fortress-buttress" && node.yaw === 180 ? [Math.abs(node.at[0] - front.at[0]) - (WORLD_PROPS["fortress-buttress"].size[0] * node.scale) / 2 - doorEdge] : []));
    expect(gaps).toHaveLength(2);
    expect(gaps[0]).toBeCloseTo(gaps[1]);
    expect(gaps[0]).toBeGreaterThanOrEqual(1000);
  });

  it("дверцята вежички замкнені, а за ними мур: героя ведуть до них лише з вартової, навіть коли їх відімкнуть", () => {
    const nodes = LIBRARY_ASSEMBLIES.find(({ name }) => name === "Вежа")!.build();
    const door = listWorldThings(nodes, EMPTY_RUNTIME).find(({ key }) => key.endsWith("turret-door"))!;
    expect(door.state).toBe("barred");
    const [wall, shaft] = ["tower-west", "library-turret-shaft"].map((id) => findNodeBox(nodes.find((node) => node.id === id)!));
    expect(shaft.center[0] + shaft.size[0] / 2, "мур вежички не ховає дверцят").toBeLessThan(wall.center[0] + wall.size[2] / 2 - 100);
    const walk = (runtime: WorldRuntime, x: number) => findWorldPath(buildWorldSpace(nodes, runtime), { from: [26_000, 3250, -15_000], goal: [door.at[0] + x, 3250, door.at[2]], body: findActorBody("MEDIUM"), mode: "walk" }).ok;
    for (const runtime of [EMPTY_RUNTIME, { ...EMPTY_RUNTIME, openings: { [door.key]: "open" as const } }]) expect([walk(runtime, 1100), walk(runtime, -1100)]).toEqual([true, false]);
  });

  it("у Таверну заходять з двору й піднімаються нагору", () => {
    const space = buildWorldSpace(open(place("Таверна").nodes), EMPTY_RUNTIME);
    const walk = (goal: Point) => findWorldPath(space, { from: [0, 0, 9000], goal, body: findActorBody("MEDIUM"), mode: "walk" });
    expect(walk([0, 60, 1500])).toMatchObject({ ok: true });
    expect(walk([-1000, 3048, 800])).toMatchObject({ ok: true });
  });

  const HERO = findActorBody("MEDIUM");
  it.each<[string, string, Point, Point, Body]>([
    ["Хата", "до ліжка", [-152, 60, 1500], [950, 60, -400], FIVE_FEET_WIDE],
    ["Хата", "до вогнища", [-152, 60, 1500], [-1200, 60, -100], FIVE_FEET_WIDE],
    ["Таверна", "до чорного ходу", [-153, 60, 3600], [2753, 60, -3500], FIVE_FEET_WIDE],
    ["Таверна", "до сходів", [-153, 60, 3600], [3500, 60, 1000], FIVE_FEET_WIDE],
    ["Таверна", "за шинквас", [-153, 60, 3600], [-3000, 60, -2300], HERO],
    ["Таверна", "у погріб", [-153, 60, 3600], [0, -2988, 0], HERO],
    ["Кузня", "до задніх дверей", [-229, 60, 2000], [2529, 60, -2000], FIVE_FEET_WIDE],
    ["Кузня", "між ковадлом і горном", [-229, 60, 2000], [-900, 60, -950], HERO],
    ["Склеп", "до вівтаря", [-229, 60, 3500], [-229, 60, -2000], FIVE_FEET_WIDE],
    ["Склеп", "у нижню залу", [-229, 60, 3500], [-500, -3598, -1500], HERO],
    ["Комора", "до задніх дверей", [-6300, 0, 13_200], [-10_700, 0, 10_000], FIVE_FEET_WIDE],
    ["Комора", "на горище", [-6300, 0, 13_200], [-9000, 4572, 13_000], HERO],
    ["Вежа", "на дах", [26_000, 3250, -15_000], [26_000, 11_600, -17_500], HERO],
    ["Таверна", "нагору до ліжок", [-153, 60, 3600], [-3500, 3108, 0], HERO],
    ["Таверна", "повз довгий стіл до вікна", [-153, 60, 3600], [-153, 60, -1500], WIDE_PASSAGE],
    ["Кузня", "з-під навісу до ковадла", [-1500, 60, 2700], [-900, 60, 1200], WIDE_PASSAGE],
    ["Комора", "на горищі до другого краю", [-6300, 0, 13_200], [-11_000, 4572, 12_000], HERO],
    ["Млин", "з двору між жорнами й мішками", [-5600, 60, -500], [-5000, 60, -6000], WIDE_PASSAGE],
    ["Млин", "на галерею", [-5600, 60, -500], [-5900, 4572, -1200], HERO],
    ["Млин", "у погріб", [-5600, 60, -500], [-6000, -3000, -7000], HERO],
    ["Вежа", "повз стіл варти до драбини", [26_000, 3250, -14_600], [26_800, 3250, -15_100], WIDE_PASSAGE],
    ["Вежа", "через вартову до дверцят вежички", [26_000, 3250, -14_600], [24_500, 3250, -18_300], WIDE_PASSAGE],
    ["Вежа", "на середній ярус до другої драбини", [26_000, 3250, -14_600], [24_600, 7400, -17_900], HERO],
  ])("«%s»: від порога можна пройти %s", (name, _where, from, goal, body) => {
    const space = buildWorldSpace(open(LIBRARY_ASSEMBLIES.find((assembly) => assembly.name === name)!.build()), EMPTY_RUNTIME);
    expect(findWorldPath(space, { from, goal, body, mode: "walk" })).toMatchObject({ ok: true });
  });
});
