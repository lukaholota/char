import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findAimLine } from "@/rules/world3d/combat/aim-line";
import { EMPTY_RUNTIME } from "@/rules/world3d/nodes";
import { findWorldPath, type PathResult } from "@/rules/world3d/path";
import { findGroundHeight } from "@/rules/world3d/edit/terrain-brush";
import { BLOCKS_EFFECT, BLOCKS_SIGHT } from "@/rules/world3d/solids";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildSaltWorld, SALT_UPPER_MM } from "@/rules/world3d/templates/salt";
import type { Vec3Mm } from "@/rules/world3d/units";
import { isBodyInVolume } from "@/rules/world3d/volumes";
import { buildMoveZones, type ZoneShape } from "@/rules/world3d/zone-space";

const space = buildWorldSpace(buildSaltWorld().nodes, EMPTY_RUNTIME);
const body = findActorBody("MEDIUM");
const HALL: Vec3Mm = [2500, 0, 2000], ALTAR: Vec3Mm = [0, SALT_UPPER_MM, -21_500], ENTRANCE: Vec3Mm = [0, 0, 25_000];
const land = (point: Vec3Mm): Vec3Mm => [point[0], space.findSurfaceNear(point, 900)!.y, point[2]];
const walk = (from: Vec3Mm, goal: Vec3Mm, zones: ZoneShape[] = []) => findWorldPath(space, { from: land(from), goal: land(goal), body, mode: "walk", zones: buildMoveZones(zones, "walk") });
const fly = (from: Vec3Mm, goal: Vec3Mm) => findWorldPath(space, { from, goal, body, mode: "fly" });
const findCost = (result: PathResult) => (result.ok ? result.path.costMm : NaN);
const buildBridgeWall = (spell: string): ZoneShape => ({ spell, ruleset: "RULES_2014", volume: { shape: "wall", origin: [-9000, 0, -12_500], points: [[-9000, 0, -12_500], [9000, 0, -12_500]], sizeFeet: 60, heightFeet: 20, widthFeet: 1 / 48 } });

describe("склепіння соляної печери", () => {
  it("угорі глухе для огляду й ефекту над усією озерною залою", () => {
    const leaks: string[] = [];
    for (let x = -14_000; x <= 14_000; x += 1000) for (let z = -7000; z <= 11_000; z += 1000) {
      if ((x / 14_500) ** 2 + ((z - 2000) / 9500) ** 2 > 1) continue;
      for (const flag of [BLOCKS_SIGHT, BLOCKS_EFFECT]) if (space.isRayClear([x, 1500, z], [x, 12_000, z], flag)) leaks.push(`${x},${z}`);
    }
    expect(leaks).toEqual([]);
  });
  it("не лишає щілини між своїм краєм і скелею", () => {
    const leaks = Array.from({ length: 72 }, (_, index) => (index * Math.PI) / 36).flatMap((angle) => [0.2, 0.4, 0.7, 1.2]
      .filter((rise) => space.isRayClear([0, 1600, 2000], [Math.round(Math.cos(angle) * 40_000), rise * 40_000, 2000 + Math.round(Math.sin(angle) * 40_000)], BLOCKS_SIGHT))
      .map((rise) => `${angle}/${rise}`));
    expect(leaks).toEqual([]);
  });
  it("політ крізь нього не проходить, а під ним вільний", () => {
    expect(fly([0, 1000, 2000], [0, 9500, 2000]).ok).toBe(false);
    expect(fly([3000, 2000, 2000], [20_000, 4000, 2500]).ok).toBe(true);
  });
  it("до схованки ніхто не залетить повз зачинені таємні двері, а відчинені пускають", () => {
    const open = buildWorldSpace(buildSaltWorld().nodes, { ...EMPTY_RUNTIME, openings: { "salt-secret-wall:salt-opening-1": "open" } });
    const secret: Vec3Mm = [-19_000, SALT_UPPER_MM + 1300, -21_500], overAltar: Vec3Mm = [0, SALT_UPPER_MM + 1300, -21_500];
    const find = (from: Vec3Mm, goal: Vec3Mm, size: "TINY" | "MEDIUM", world = space) => findWorldPath(world, { from, goal, body: findActorBody(size), mode: "fly" });
    /// Шукаємо зсередини: пошук обходить усю схованку, тож "blocked" — доказ для будь-якого місця зовні. Ззовні він лише вичерпав би свою межу.
    expect(find(secret, overAltar, "TINY")).toEqual({ ok: false, reason: "blocked" });
    expect([find(secret, overAltar, "TINY", open).ok, find(overAltar, secret, "TINY", open).ok, find(overAltar, secret, "MEDIUM", open).ok]).toEqual([true, true, true]);
  });
  it("закляття над ним не дістає до зали", () => {
    const above = { shape: "sphere" as const, origin: [0, 9500, 2000] as Vec3Mm, sizeFeet: 60 };
    expect(isBodyInVolume(above, { at: land([0, 0, 2000]), body }, space)).toBe(false);
    expect(isBodyInVolume({ ...above, origin: [0, 2000, 2000] }, { at: land([0, 0, 2000]), body }, space)).toBe(true);
  });
});

describe("межі ділянок рельєфу", () => {
  it.each([["x = 0", [-1500, 0, 2000], [2500, 0, 2000]], ["z = 0", [2500, 0, 1500], [2500, 0, -1500]]] as [string, Vec3Mm, Vec3Mm][])("%s переходять без сходинки й гаку", (_name, from, goal) => {
    const straight = Math.hypot(goal[0] - from[0], goal[2] - from[2]);
    expect(findCost(walk(from, goal))).toBeLessThan(straight * 1.02);
    expect(fly([from[0], 1500, from[2]], [goal[0], 1500, goal[2]]).ok).toBe(true);
  });
  it("на самому шві є рівно одна підлога", () => {
    for (const offset of [-1, 0, 1]) {
      expect(space.listSurfaces(offset, 2000)).toHaveLength(1);
      expect(space.listSurfaces(2500, offset)).toHaveLength(1);
    }
  });
});

describe("зони в печері", () => {
  it("стіна сили перекриває міст, а Стіна вогню лишає його прохідним", () => {
    expect(walk(HALL, ALTAR).ok).toBe(true);
    expect(walk(HALL, ALTAR, [buildBridgeWall("wall-of-force")])).toEqual({ ok: false, reason: "blocked" });
    expect(walk(HALL, ALTAR, [buildBridgeWall("wall-of-fire")]).ok).toBe(true);
  });
  it("шипи в тісному ході дорожчають, коли обійти їх ніде", () => {
    const spikes: ZoneShape = { spell: "spike-growth", ruleset: "RULES_2014", volume: { shape: "cylinder", origin: [0, 0, 16_000], sizeFeet: 20, heightFeet: 10 } };
    expect(findCost(walk(ENTRANCE, HALL, [spikes]))).toBeGreaterThan(findCost(walk(ENTRANCE, HALL)) * 1.3);
  });
});

describe("берег озера", () => {
  const { nodes } = buildSaltWorld();
  const lake = nodes.find(({ id }) => id === "salt-lake")!;
  const crust = nodes.flatMap((node) => (node.kind === "prop" && node.model === "saltGrowth" ? [node] : []));
  const bare = buildWorldSpace(nodes.filter((node) => !crust.some(({ id }) => id === node.id)), EMPTY_RUNTIME);
  const findStand = (x: number, z: number): Vec3Mm[] => space.listSurfaces(Math.round(x), Math.round(z)).slice(0, 1).map(({ y }) => [Math.round(x), y, Math.round(z)]);
  const step = (from: Vec3Mm, goal: Vec3Mm, size: string) => findWorldPath(space, { from, goal, body: findActorBody(size), mode: "walk" });

  it.each(["MEDIUM", "LARGE"])("%s заходить у воду й виходить з неї щонайменше з трьох різних боків", (size) => {
    const sides = [["південь", 60, 6300], ["захід", 180, 5800], ["північ", 285, 6100]] as const;
    const blocked = sides.filter(([, angle, edge]) => {
      const [x, z] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
      const [wet, dry] = [edge - 1500, edge + 900].map((away) => findStand(lake.at[0] + x * away, lake.at[2] + z * away)[0]);
      expect([wet[1] < lake.at[1] - 500, dry[1] > lake.at[1]]).toEqual([true, true]);
      return [step(wet, dry, size), step(dry, wet, size)].some((result) => !result.ok || result.path.lengthMm > 3500);
    });
    expect(blocked.map(([name]) => name)).toEqual([]);
  });
  it.each(["MEDIUM", "LARGE"])("%s не застрягає ні у воді, ні на соляній кірці", (size) => {
    const wet = Array.from({ length: 13 * 16 }, (_, index) => findStand(-13_500 + (index % 13) * 1000, -4500 + Math.floor(index / 13) * 1000)).flat().filter(([, y]) => y < lake.at[1]);
    const onCrust = crust.flatMap(({ at }) => findStand(at[0], at[2]));
    const starts = [...wet, ...onCrust].filter((at) => space.isBodyClear(at, findActorBody(size)));
    expect(starts.length).toBeGreaterThan(110);
    expect(starts.filter((at) => !step(at, land(HALL), size).ok)).toEqual([]);
  });
  it("шлях бродом коштує вдвічі дорожче за сушу", () => {
    const result = walk([-13_200, 0, 3000], [-6500, 0, 9600]);
    if (!result.ok) throw new Error(result.reason);
    expect(result.path.costMm).toBeGreaterThan(result.path.lengthMm * 1.4);
  });
  const POOL: Vec3Mm = [-8700, 0, 2700];
  const isDeepAt = ([x, , z]: Vec3Mm) => space.listSurfaces(Math.round(x), Math.round(z)).some(({ isDeep }) => isDeep);
  /// Точки шляху через кожні 25 см: сам шлях віддає лише повороти.
  const listAlong = (result: PathResult): Vec3Mm[] => {
    if (!result.ok) throw new Error(result.reason);
    const { points } = result.path;
    return points.slice(1).flatMap((to, index) => {
      const from = points[index], parts = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[2] - from[2]) / 250));
      return Array.from({ length: parts + 1 }, (_, part): Vec3Mm => [0, 1, 2].map((axis) => from[axis] + ((to[axis] - from[axis]) * part) / parts) as unknown as Vec3Mm);
    });
  };
  const findRim = (angle: number, away: number) => findStand(POOL[0] + Math.cos((angle * Math.PI) / 180) * away, POOL[2] + Math.sin((angle * Math.PI) / 180) * away)[0];

  it.each(["TINY", "SMALL", "MEDIUM", "LARGE"])("%s пливе через вир за подвійну ціну й виходить на брід з усіх боків", (size) => {
    const center = findStand(POOL[0], POOL[2])[0];
    expect(isDeepAt(center)).toBe(true);
    const across = step(findRim(180, 1500), findRim(0, 1500), size);
    expect(listAlong(across).filter((at) => !isDeepAt(at))).toEqual([]);
    expect(findCost(across) / (across.ok ? across.path.lengthMm : NaN)).toBeCloseTo(2, 2);
    /// Рівно на схід від виру стоїть валун, його обпливають.
    const closed = [60, 120, 180, 240, 300].filter((angle) => {
      const rim = findRim(angle, 3100);
      expect([isDeepAt(rim), rim[1] < lake.at[1] - 500]).toEqual([false, true]);
      return [step(center, rim, size), step(rim, center, size)].some((result) => !result.ok || result.path.lengthMm > 3400);
    });
    expect(closed).toEqual([]);
  });
  it("хто має швидкість плавання, пливе за звичайну ціну", () => {
    const swim = (ownSpeeds: "swim"[]) => findWorldPath(space, { from: findRim(180, 1500), goal: findRim(0, 1500), body, mode: "swim", ownSpeeds });
    expect(findCost(swim([])) / findCost(swim(["swim"]))).toBeCloseTo(2, 2);
  });
  it.each(["MEDIUM", "LARGE"])("%s дістається всюди без плавання", (size) => {
    const from = land(HALL), swum = ([ALTAR, ENTRANCE, [-13_200, 0, 3000], [-6500, 0, 9600], [13_000, SALT_UPPER_MM, 1000], [-11_500, 0, -3500], [0, 0, 8000]] as Vec3Mm[]).filter((goal) => listAlong(step(from, land(goal), size)).some(isDeepAt));
    expect(swum).toEqual([]);
  });
  it("дно озера пологіше за 46°", () => {
    const ground = nodes.filter((node) => node.kind === "terrain");
    const findHeight = (x: number, z: number) => findGroundHeight(ground, x, z)!;
    const wet = Array.from({ length: 45 * 53 }, (_, index) => [-14_000 + (index % 45) * 250, -4000 + Math.floor(index / 45) * 250]).filter(([x, z]) => findHeight(x, z) < lake.at[1]);
    const slopes = wet.map(([x, z]) => Math.hypot(findHeight(x + 100, z) - findHeight(x - 100, z), findHeight(x, z + 100) - findHeight(x, z - 100)) / 200);
    expect(wet.length).toBeGreaterThan(1000);
    expect((Math.atan(Math.max(...slopes)) * 180) / Math.PI).toBeLessThan(46);
  });
  it("кірка не дає укриття", () => {
    const aims = crust.flatMap(({ id, at, yaw }) => {
      const [x, z] = [Math.sin((yaw * Math.PI) / 180) * 1400, Math.cos((yaw * Math.PI) / 180) * 1400];
      const [from, to] = [findStand(at[0] - x, at[2] - z)[0], findStand(at[0] + x, at[2] + z)[0]];
      return from && to ? [{ id, from: { at: from, size: "MEDIUM" }, to: { at: to, size: "MEDIUM" } }] : [];
    });
    expect(aims.length).toBeGreaterThan(40);
    expect(aims.filter(({ from, to }) => findAimLine(space, from, to, []).cover !== findAimLine(bare, from, to, []).cover).map(({ id }) => id)).toEqual([]);
  });
});
