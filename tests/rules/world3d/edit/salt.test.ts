import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findGroundHeight } from "@/rules/world3d/edit/terrain-brush";
import { inspectWorld } from "@/rules/world3d/inspect";
import { EMPTY_RUNTIME, findPaint, type WorldRuntime } from "@/rules/world3d/nodes";
import { parseWorldNode, parseWorldSettings } from "@/rules/world3d/parse";
import { findWorldPath } from "@/rules/world3d/path";
import { findPropSpec } from "@/rules/world3d/props";
import { projectWorldForPlayer } from "@/rules/world3d/projection";
import { buildWorldSpace, isInsideVolume } from "@/rules/world3d/space";
import { buildSaltWorld, SALT_UPPER_MM } from "@/rules/world3d/templates/salt";
import type { Vec3Mm } from "@/rules/world3d/units";

const world = buildSaltWorld();
const ENTRANCE: Vec3Mm = [0, 0, 25_000], HALL: Vec3Mm = [2500, 0, 2000], CAMP: Vec3Mm = [20_000, SALT_UPPER_MM, 2500], ALTAR: Vec3Mm = [0, SALT_UPPER_MM, -21_500], CACHE: Vec3Mm = [-19_000, SALT_UPPER_MM, -21_500];
const OPEN_DOOR: WorldRuntime = { ...EMPTY_RUNTIME, openings: { "salt-secret-wall:salt-opening-1": "open" } };
const go = (from: Vec3Mm, goal: Vec3Mm, runtime: WorldRuntime = EMPTY_RUNTIME) => {
  const space = buildWorldSpace(world.nodes, runtime);
  const snap = (point: Vec3Mm): Vec3Mm => [point[0], space.findSurfaceNear(point, 700)?.y ?? point[1], point[2]];
  return findWorldPath(space, { from: snap(from), goal: snap(goal), body: findActorBody("MEDIUM"), mode: "walk" });
};
const listCrust = () => world.nodes.flatMap((node) => (node.kind === "prop" && node.model === "saltGrowth" && node.group === "Берег озера" ? [node] : []));
const raise = ([x, y, z]: Vec3Mm): Vec3Mm => [x, y + 1300, z];

const findHash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);

describe("Соляні печери", () => {
  /// Спільна з редактором математика печер не має зрушити готовий світ ні на байт. Свідома зміна барви чи світла міняє лише свій рядок.
  it("лишаються байт у байт тими самими", () => {
    const shape = { ...world, nodes: world.nodes.map((node) => (node.kind === "terrain" ? { ...node, paint: "" } : node.kind === "light" ? { ...node, power: 0 } : node)) };
    expect(findHash(shape), "форма").toBe("4bb653b9690b6b08");
    expect(findHash(world.nodes.flatMap((node) => (node.kind === "terrain" ? [node.paint] : []))), "ґрунт").toBe("0af58f499d2d7100");
    expect(findHash(world.nodes.flatMap((node) => (node.kind === "light" ? [node.power] : []))), "світло").toBe("8192089d64e78ee5");
  });
  it("кожного разу ті самі, з унікальними вузлами, які приймає сервер", () => {
    expect(buildSaltWorld()).toEqual(world);
    expect(new Set(world.nodes.map(({ id }) => id)).size).toBe(world.nodes.length);
    for (const node of world.nodes) expect(parseWorldNode(node)).toEqual(node);
    expect(parseWorldSettings(world.settings)).toEqual(world.settings);
  });
  it.each([["вхід → велика зала", ENTRANCE, HALL], ["зала → табір сходами", HALL, CAMP], ["зала → вівтар мостом", HALL, ALTAR]])("%s", (_name, from, goal) => {
    expect(go(from, goal)).toMatchObject({ ok: true });
  });
  it("дорога до вівтаря йде крізь скельну арку: повз неї не пройти, а великий герой проходить не пригинаючись", () => {
    const arch = world.nodes.find(({ id }) => id === "salt-arch")!;
    if (arch.kind !== "wall") throw new Error("арка — це стіна з прорізом");
    const walk = (nodes: typeof world.nodes, size: "MEDIUM" | "LARGE") => {
      const space = buildWorldSpace(nodes, EMPTY_RUNTIME);
      const snap = ([x, y, z]: Vec3Mm): Vec3Mm => [x, space.findSurfaceNear([x, y, z], 900)?.y ?? y, z];
      return findWorldPath(space, { from: snap(HALL), goal: snap(ALTAR), body: findActorBody(size), mode: "walk" });
    };
    for (const size of ["MEDIUM", "LARGE"] as const) {
      const found = walk(world.nodes, size);
      const open = walk(world.nodes.filter((node) => node !== arch), size);
      if (!found.ok || !open.ok) throw new Error(`${size}: дороги немає`);
      expect(found.path.costMm - open.path.costMm, `${size}: арка не робить дорогу довшою`).toBeLessThan(100);
    }
    expect(walk(world.nodes.map((node) => (node === arch ? { ...arch, openings: [] } : node)), "MEDIUM").ok).toBe(false);
    /// Кінці стоять у схилі: щілини збоку немає.
    const ground = world.nodes.filter((node) => node.kind === "terrain");
    expect([-1, 1].map((side) => findGroundHeight(ground, side * (arch.size[0] / 2 - 200), arch.at[2])! > 2000)).toEqual([true, true]);
  });
  it("сходи до табору прохідні в обидва боки, а скеля під ними не ховає жодної клітинки", () => {
    const space = buildWorldSpace(world.nodes, EMPTY_RUNTIME);
    const LANDING: Vec3Mm = [15_200, SALT_UPPER_MM, 1000];
    for (const [from, goal] of [[HALL, LANDING], [LANDING, HALL], [LANDING, CAMP], [CAMP, HALL]]) expect(go(from, goal)).toMatchObject({ ok: true });
    /// По сходах ідуть лише серединою: край ширший за тіло. Далі за верхньою сходинкою ступають уже на скелю.
    const steps = Array.from({ length: 24 * 5 }, (_, index): [number, number] => [10_800 + (index % 24) * 240, 400 + Math.floor(index / 24) * 300]);
    const buried = steps.filter(([x, z]) => {
      const top = space.listSurfaces(x, z).sort((left, right) => right.y - left.y)[0];
      const isCarved = x > 14_000 || top?.supportId === "salt-stairs";
      return !isCarved || !space.isBodyClear([x, top.y, z], findActorBody("MEDIUM"));
    });
    expect(buried).toEqual([]);
    /// Верхня сходинка впирається просто в скелю: ні щілини, ні плити поверх неї.
    const ground = world.nodes.filter((node) => node.kind === "terrain");
    for (const z of [0, 1000, 2000]) expect(findGroundHeight(ground, 14_000, z)).toBe(SALT_UPPER_MM);
  });
  it("до схованки ведуть лише відчинені секретні двері, і гравець про них не знає", () => {
    expect(go(ALTAR, CACHE).ok).toBe(false);
    expect(go(ALTAR, CACHE, OPEN_DOOR).ok).toBe(true);
    expect(JSON.stringify(projectWorldForPlayer(world, EMPTY_RUNTIME))).not.toMatch(/Схованка|salt-chest|salt-hoard|salt-opening-1/);
  });
  it("над кожною залою й ходом між ними є стеля", () => {
    const space = buildWorldSpace(world.nodes, EMPTY_RUNTIME);
    const PASSAGES: Vec3Mm[] = [[0, 0, 25_000], [1000, 0, 17_000], [1000, 0, 13_500], [0, SALT_UPPER_MM, -9000], [0, SALT_UPPER_MM, -15_500], [14_500, SALT_UPPER_MM, 1000], [-13_500, SALT_UPPER_MM, -22_000]];
    expect([HALL, CAMP, ALTAR, CACHE, ...PASSAGES].filter((point) => !space.findRayHit(raise(point), [point[0], 12_000, point[2]]))).toEqual([]);
  });
  it("осип, виступи й пласти без тіла стоять поза ходьбою", () => {
    const lining = world.nodes.filter((node) => node.kind === "prop" && node.group === "Стіни печери");
    expect(lining.length).toBeGreaterThan(15);
    const space = buildWorldSpace(world.nodes, EMPTY_RUNTIME);
    /// Карниз над проходом вище за найвищого героя: під ним ходять.
    const reached = lining.filter(({ at }) => at[1] < 4500).filter(({ at: [x, , z] }) => {
      const step = 400 / Math.hypot(x, z - 2000);
      const beside: Vec3Mm = [Math.round(x - x * step), 0, Math.round(z - (z - 2000) * step)];
      const surface = space.findSurfaceNear(beside, 900);
      return surface && findWorldPath(space, { from: HALL, goal: [beside[0], surface.y, beside[2]], body: findActorBody("MEDIUM"), mode: "walk" }).ok;
    });
    expect(reached.map(({ id }) => id)).toEqual([]);
  });
  it("вода заповнює всю заглибину озера й сягає дна", () => {
    const ground = world.nodes.filter((node) => node.kind === "terrain");
    const lake = world.nodes.find((node) => node.kind === "water")!;
    const bad: string[] = [];
    for (let x = -14_000; x <= 2000; x += 250) for (let z = -5000; z <= 11_000; z += 250) {
      const height = findGroundHeight(ground, x, z)!;
      const isCovered = Math.abs(x - lake.at[0]) < lake.size[0] / 2 && Math.abs(z - lake.at[2]) < lake.size[2] / 2;
      if (height < lake.at[1] && (!isCovered || height < lake.at[1] - lake.size[1])) bad.push(`${x},${z}`);
    }
    expect(bad).toEqual([]);
  });
  it("берег — тверда земля, а багно під натіками й ропа озера сповільнюють", () => {
    const space = buildWorldSpace(world.nodes, EMPTY_RUNTIME);
    const isDifficult = (x: number, z: number) => space.listSurfaces(x, z).find(({ supportId }) => supportId.includes("ground") || supportId === "salt-lake")?.isDifficult;
    const shore = listCrust().map(({ at, yaw }) => [at[0] - Math.sin((yaw * Math.PI) / 180) * 600, at[2] - Math.cos((yaw * Math.PI) / 180) * 600]);
    /// Північний берег заходить у пляму під натіком, а де біля води крута стіна, там не стають.
    const dry = shore.filter(([x, z]) => Math.hypot(x + 9000, z + 4000) > 2500).flatMap(([x, z]) => isDifficult(x, z) ?? []);
    expect(dry.length).toBeGreaterThan(30);
    expect(dry.filter(Boolean)).toEqual([]);
    expect([[-9000, -4000], [9500, -3800]].map(([x, z]) => isDifficult(x, z))).toEqual([true, true]);
    const lake = world.nodes.find(({ id }) => id === "salt-lake")!;
    expect(isDifficult(lake.at[0], lake.at[2])).toBe(true);
  });
  it("сіль облямовує берег суцільним нерівним валом над водою", () => {
    const water = world.nodes.find((node) => node.kind === "water")!.at[1];
    const crust = listCrust();
    /// Де вже стоїть брила чи друза, модуля немає: вал упирається в неї.
    const stones = world.nodes.filter((node) => node.kind === "prop" && ((node.model === "boulder" && node.group === "Берег озера") || node.id === "salt-crystals-lake"));
    expect(crust.length, "більше модулів — понад бюджет кадру").toBeLessThan(65);
    expect(crust.filter(({ model, at, scale }) => at[1] + findPropSpec(model)!.size[1] * scale < water + 120).map(({ id }) => id)).toEqual([]);
    expect(crust.filter(({ at }) => at[1] < water + 24).map(({ id }) => id), "глибше втоплений тонкий модуль ховається під берегом").toEqual([]);
    /// Модуль 1,5 м завдовжки: по обидва боки від кожного має бути сусід, що до нього дістає, брила чи друза.
    const findSecondGap = (node: (typeof crust)[number]) => [...crust.filter((other) => other !== node).map(({ at, scale }) => ({ at, scale })), ...stones.map(({ at }) => ({ at, scale: node.scale }))]
      .map(({ at, scale }) => Math.hypot(at[0] - node.at[0], at[2] - node.at[2]) - 750 * (node.scale + scale)).sort((left, right) => left - right)[1];
    expect(crust.filter((node) => findSecondGap(node) > 0).map(({ id }) => id)).toEqual([]);
    const scales = crust.map(({ scale }) => scale);
    expect(Math.max(...scales) - Math.min(...scales)).toBeGreaterThan(0.6);
    const steps = scales.slice(1).map((scale, index) => Math.abs(scale - scales[index]));
    expect(steps.reduce((sum, step) => sum + step, 0) / steps.length, "сусідні зубці різні, а не гребінець").toBeGreaterThan(0.1);
  });
  it("осип підлоги лише для ока: дорога й ціна ті самі", () => {
    const floor = world.nodes.flatMap((node) => (node.kind === "prop" && node.group === "Підлога зали" ? [node] : []));
    expect(floor.length).toBeGreaterThan(15);
    expect(floor.filter(({ model }) => findPropSpec(model)!.body === "solid").map(({ id }) => id)).toEqual([]);
    const path = go(HALL, [0, 0, -8000]);
    expect(path.ok && path.path.costMm / path.path.lengthMm).toBe(1);
  });
  it("плити лежать поза стежкою уступом 3–5 см, і жоден шлях через них не міняється", () => {
    const ground = world.nodes.filter((node) => node.kind === "terrain");
    const plates = world.nodes.flatMap((node) => (node.kind === "prop" && node.model === "saltPlate" ? [node] : []));
    expect(plates.length).toBeGreaterThan(10);
    /// Верх зламу — 48 мм над низом моделі.
    const steps = plates.map(({ at, scale }) => at[1] + 48 * scale - findGroundHeight(ground, at[0], at[2])!);
    expect(steps.filter((step) => step < 30 || step > 51)).toEqual([]);

    const bare = buildWorldSpace(world.nodes.filter((node) => !plates.some(({ id }) => id === node.id)), EMPTY_RUNTIME);
    const walkBare = (goal: Vec3Mm) => findWorldPath(bare, { from: [HALL[0], bare.findSurfaceNear(HALL, 700)!.y, HALL[2]], goal: [goal[0], bare.findSurfaceNear(goal, 700)!.y, goal[2]], body: findActorBody("MEDIUM"), mode: "walk" });
    const goals = plates.map(({ at }) => at);
    expect(goals.map((goal) => go(HALL, goal))).toEqual(goals.map(walkBare));
    /// 1 мм — округлення двох сум.
    expect(goals.map((goal) => go(HALL, goal)).filter((found) => found.ok && found.path.costMm > found.path.lengthMm + 1)).toEqual([]);

    /// Рівний ґрунт під плитами подовжив найгірший з 321 шляху на 90 мм проти зали без плит. Більше не можна.
    const farthest = go(HALL, [11_500, 0, 8000]);
    expect(farthest.ok && farthest.path.costMm).toBeLessThanOrEqual(11_223 + 90);

    const trailPaths = [[0, 0, -8000], [10_400, 0, 1000], [900, 0, 18_000]].map((goal) => go(HALL, goal as Vec3Mm));
    expect(trailPaths.filter((found) => !found.ok || found.path.costMm > found.path.lengthMm + 1), "стежка не має бути важкою місцевістю").toEqual([]);
    const trail = trailPaths.flatMap((found) => {
      if (!found.ok) return [];
      const { points } = found.path;
      return points.slice(1).flatMap(([x, , z], index) => Array.from({ length: 41 }, (_, part) => [points[index][0] + ((x - points[index][0]) * part) / 40, points[index][2] + ((z - points[index][2]) * part) / 40]));
    });
    const crossed = plates.filter(({ at, yaw, scale }) => trail.some(([x, z]) => {
      const [sin, cos] = [Math.sin((yaw * Math.PI) / 180), Math.cos((yaw * Math.PI) / 180)];
      return Math.abs((x - at[0]) * cos - (z - at[2]) * sin) < 1700 * scale && Math.abs((x - at[0]) * sin + (z - at[2]) * cos) < 1400 * scale;
    }));
    expect(crossed.map(({ id }) => id)).toEqual([]);
  });
  it("стежка тягнеться без розривів від входу до мосту й сходів, а від сходів — до табору", () => {
    const isTrodden = (x: number, z: number) => world.nodes.some((node) => {
      if (node.kind !== "terrain") return false;
      const [column, row] = [Math.floor((x - node.at[0]) / node.cell), Math.floor((z - node.at[2]) / node.cell)];
      return column >= 0 && row >= 0 && column < node.columns && row < node.rows && findPaint(node.paint[row * node.columns + column]) === "sand";
    });
    const spread = (from: [number, number]) => {
      const [seen, queue] = [new Set([from.join()]), [from]];
      for (const [x, z] of queue) for (const next of [[x + 1000, z], [x - 1000, z], [x, z + 1000], [x, z - 1000]] as [number, number][]) {
        if (seen.has(next.join()) || !isTrodden(...next)) continue;
        seen.add(next.join());
        queue.push(next);
      }
      return seen;
    };
    const [lower, upper] = [spread([1500, 15_500]), spread([15_500, 1500])];
    expect([lower.has("500,-7500"), lower.has("9500,500"), upper.has("20500,1500")]).toEqual([true, true, true]);
  });
  it("сходи й хід відкриваються разом з озерною залою", () => {
    const zones = world.nodes.filter((node) => node.kind === "zone" && node.use === "interior");
    const findZone = (at: Vec3Mm) => zones.find((zone) => zone.kind === "zone" && isInsideVolume(zone, at))?.id;
    expect([HALL, [10_500, 1000, 1000], [16_000, SALT_UPPER_MM + 500, 1000], [500, 5200, 17_400]].map((at) => findZone(at as Vec3Mm))).toEqual(Array(4).fill("salt-zone-vault-lake"));
  });
  it("друзи різних барв не зростаються", () => {
    const crystals = world.nodes.filter((node) => node.kind === "prop" && node.model === "crystalCluster");
    const close = crystals.flatMap((one, index) => crystals.slice(index + 1).filter((other) => Math.hypot(one.at[0] - other.at[0], one.at[2] - other.at[2]) < 3000));
    expect(close.map(({ id }) => id)).toEqual([]);
  });
  it("проходить перевірку перед публікацією без помилок", () => {
    expect(inspectWorld(world, [], EMPTY_RUNTIME, buildWorldSpace(world.nodes, EMPTY_RUNTIME)).filter(({ level }) => level === "error")).toEqual([]);
  });
});
