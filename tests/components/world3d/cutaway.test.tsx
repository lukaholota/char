import { DoubleSide, Mesh, MeshBasicMaterial, type PointLight, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type BlockNode, type PropNode, type RoofNode, type StairsNode, type WallNode, type WorldNode } from "@/rules/world3d/nodes";
import { findWorldPath } from "@/rules/world3d/path";
import { projectWorldForPlayer } from "@/rules/world3d/projection";
import { findPropSpec } from "@/rules/world3d/props";
import { LIBRARY_ASSEMBLIES } from "@/rules/world3d/templates/library";
import { buildMillWorld } from "@/rules/world3d/templates/mill";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildSpiral } from "@/rules/world3d/spiral";
import { findThingOnRay, listWorldThings } from "@/rules/world3d/things";
import { placeLocal, type Vec3Mm } from "@/rules/world3d/units";
import type { Ground } from "@/components/games/world3d/build-terrain";
import { CameraRig } from "@/components/games/world3d/camera-rig";
import { Cutaway } from "@/components/games/world3d/cutaway";
import { NATURE_DRAWS } from "@/components/games/world3d/draw-nature";
import { Lamps } from "@/components/games/world3d/lamps";
import { createDice, hashText, MeshWriter } from "@/components/games/world3d/mesh-writer";
import { PartStates } from "@/components/games/world3d/part-states";
import { RockCut } from "@/components/games/world3d/rock-cut";
import { WorldNavigator } from "@/components/games/world3d/session/world-navigator";
import type { ActorCrew, CrewActor } from "@/components/games/world3d/actors/actor-crew";
import type { WorldStage } from "@/components/games/world3d/world-stage";
import { buildLinedSaltWorld } from "./lined-salt";

const FRAME = 1 / 60;
const { nodes } = buildMillWorld();
const space = buildWorldSpace(nodes, { ...EMPTY_RUNTIME, openings: { "mill-upper-south:bridge": "open" } });
const MILL = { nodes, space };
const HALL: Vec3Mm = [-6000, 0, -4000];
const GALLERY: Vec3Mm = [-5900, 4572, -500];
const QUARTERS = [0, Math.PI / 2, Math.PI, -Math.PI / 2];

const HOLE_MM = 2400;
/// Підлога, гвинт і плита над ним: проріз обгороджено поруччям з усіх боків.
function buildSpiralTower(rise: number, isIndoors: boolean) {
  const stairs: StairsNode = { id: "stairs", kind: "stairs", at: [0, 0, 0], yaw: 0, size: [1900, rise, 1900], material: "timber", turn: "spiralRight", rail: true };
  const buildFloor = (id: string, top: number, holes: { x: number; z: number; w: number; d: number }[]): WorldNode => ({ id, kind: "slab", at: [0, top, 0], yaw: 0, size: [9000, 240, 9000], material: "planks", holes });
  const rails = [0, 90, 180, 270].map((yaw): WallNode => ({ id: `rail-${yaw}`, kind: "wall", at: placeLocal([0, rise, 0], yaw, [0, 0, HOLE_MM / 2 + 50]), yaw, size: [HOLE_MM, 1000, 100], material: "timber", openings: [], top: "rail", trim: "none" }));
  const zone: WorldNode = { id: "tower", kind: "zone", use: "interior", at: [0, -300, 0], yaw: 0, size: [9000, rise + 3300, 9000] };
  const nodes = [buildFloor("floor", 0, []), stairs, buildFloor("upper", rise, [{ x: 0, z: 0, w: HOLE_MM, d: HOLE_MM }]), ...rails, ...(isIndoors ? [zone] : [])];
  return { stairs, nodes, space: buildWorldSpace(nodes, EMPTY_RUNTIME) };
}

function openView(at: Vec3Mm, yaw: number, distance = 15, { nodes, space } = MILL) {
  const parts = new Map(nodes.map(({ id }, index) => [id, index]));
  const cutaway = new Cutaway(new PartStates());
  cutaway.show(nodes, (key) => parts.get(key) ?? 4000);
  const rig = new CameraRig();
  const stage = { rig, cutaway, space, nodes, focus: null } as unknown as WorldStage;
  const hero = { key: "hero:1", view: { size: "MEDIUM" }, spot: rig.now.target.clone(), yaw: 0, walk: null } as unknown as CrewActor;
  const crew = { find: (key: string | null) => (key === hero.key ? hero : null), hiddenKey: null } as unknown as ActorCrew;
  const levels: number[] = [];
  const navigator = new WorldNavigator({ stage, crew, storageKey: "test", onMode: () => undefined, onLevel: (level) => levels.push(level) });
  const put = ([x, y, z]: Vec3Mm) => hero.spot.set(x / 1000, y / 1000, z / 1000);
  put(at);
  navigator.lookAt(at, { distance, yaw, isInstant: true });
  navigator.setMode("follow", hero.key);
  const step = () => {
    navigator.update(FRAME, { right: 0, back: 0, turn: 0 });
    rig.update(FRAME);
    cutaway.update({ at: stage.focus!, camera: rig.camera.position, distance: rig.now.distance }, space, FRAME);
  };
  const isCovered = () => {
    const { x, y, z } = rig.camera.position;
    return [1100, 1600].every((height) => space.findRayHit([hero.spot.x * 1000, hero.spot.y * 1000 + height, hero.spot.z * 1000], [x * 1000, y * 1000, z * 1000], cutaway.findTopLimit) !== null);
  };
  const settle = (seconds = 1.5) => { for (let time = 0; time < seconds; time += FRAME) step(); };
  settle();
  return { cutaway, rig, put, step, settle, isCovered, levels, navigator };
}

function findShaftLimit(shape: BlockNode["shape"]): number {
  const isShaft = ({ id }: WorldNode) => id.endsWith("turret-shaft");
  const tower = LIBRARY_ASSEMBLIES.find(({ name }) => name === "Вежа")!.build().map((node) => (node.kind === "block" && isShaft(node) ? { ...node, shape } : node));
  const view = openView([26_200, 3250, -15_200], 0, 18, { nodes: tower, space: buildWorldSpace(tower, EMPTY_RUNTIME) });
  return view.cutaway.findTopLimit(tower.find(isShaft)!.id);
}

const toMm = ({ x, y, z }: Vector3): Vec3Mm => [x * 1000, y * 1000, z * 1000];

const listSteps = (points: Vec3Mm[], stepMm: number): Vec3Mm[] =>
  points.slice(1).flatMap((to, index) => {
    const from = points[index];
    const count = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) / stepMm));
    return Array.from({ length: count }, (_, part): Vec3Mm => {
      const share = (part + 1) / count;
      return [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, from[2] + (to[2] - from[2]) * share];
    });
  });

const TREES = ["oak", "birch", "pine", "deadTree"] as const;

function drawTree(model: (typeof TREES)[number]): Mesh {
  const node = nodes.find((one): one is PropNode => one.kind === "prop" && one.model === model)!;
  const writer = new MeshWriter();
  NATURE_DRAWS[model]?.(writer, createDice(hashText(node.id)), null, "autumn");
  const tree = new Mesh(writer.build(), new MeshBasicMaterial({ side: DoubleSide }));
  tree.name = node.id;
  tree.position.fromArray(node.at).divideScalar(1000);
  tree.rotation.y = (node.yaw * Math.PI) / 180;
  tree.scale.setScalar(node.scale);
  tree.updateMatrixWorld();
  return tree;
}

function walk(from: Vec3Mm, to: Vec3Mm): Vec3Mm[] {
  const found = findWorldPath(space, { from, goal: to, body: { radius: 400, height: 1800 }, mode: "walk", occupants: [] });
  if (!found.ok) throw new Error(`Немає шляху до ${to}: ${found.reason}`);
  return found.path.points;
}

describe("Герой не губиться", () => {
  const YARD: Vec3Mm = [-7600, 0, 5000];
  const route = [...walk(YARD, HALL), ...walk(HALL, GALLERY), ...walk(GALLERY, [-9000, 4572, 12000]), ...walk([-9000, 4572, 12000], HALL), ...walk(HALL, [-4200, -3000, -7500])];
  const steps = listSteps(route, 4500 * FRAME);

  it.each(QUARTERS)("прохід двір → двері → сходи → галерея → горище комори → погріб з азимута %f: закритий не довше 250 мс", (yaw) => {
    const view = openView(YARD, yaw);
    let covered = 0;
    let longest = { seconds: 0, at: YARD };
    for (const at of steps) {
      view.put(at);
      view.step();
      covered = view.isCovered() ? covered + FRAME : 0;
      if (covered > longest.seconds) longest = { seconds: covered, at };
    }
    expect(longest.seconds, `закритий біля ${longest.at.map(Math.round)}`).toBeLessThanOrEqual(0.25);
  }, 60_000);

  it.each(QUARTERS)("у погребі край землі не закриває ніг з азимута %f", (yaw) => {
    for (const at of [[-4200, -3000, -7500], [-2400, -3000, -8900]] satisfies Vec3Mm[]) {
      const { rig, cutaway } = openView(at, yaw);
      const { x, y, z } = rig.camera.position;
      expect(space.findRayHit([at[0], at[1] + 300, at[2]], [x * 1000, y * 1000, z * 1000], cutaway.findTopLimit)?.supportId).toBeUndefined();
    }
  });

  it("кам'яний міст відступає перед героєм за перилами, але не під ногами", () => {
    const listCovering = (at: Vec3Mm) => QUARTERS.filter((yaw) => openView(at, yaw).cutaway.findTopLimit("stone-bridge") !== Infinity);
    expect(listCovering([-1000, -70, 17_000])).toEqual([Math.PI]);
    expect(listCovering([4000, 1400, 15_000])).toEqual([]);
  });

  it.each(TREES)("намальоване листя (%s) не закриває героя, з якого боку він би не став", (model) => {
    const tree = drawTree(model);
    const { x, y, z } = tree.position;
    for (const yaw of QUARTERS) for (const away of [3, 5, 8, 10.5]) {
      const [flatX, flatZ] = [(x - Math.sin(yaw) * away) * 1000, (z - Math.cos(yaw) * away) * 1000];
      const ground = space.findSurfaceNear([flatX, y * 1000, flatZ], 3000);
      if (!ground) continue;
      const { rig, cutaway } = openView([flatX, ground.y, flatZ], yaw);
      const covered = [300, 1000, 1700].flatMap((height) => [-400, 0, 400].filter((side) => {
        const from = new Vector3(flatX + Math.cos(yaw) * side, ground.y + height, flatZ - Math.sin(yaw) * side).divideScalar(1000);
        const way = rig.camera.position.clone().sub(from);
        return new Raycaster(from, way.clone().normalize(), 0, way.length()).intersectObject(tree).some(({ point }) => point.y * 1000 < cutaway.findTopLimit(tree.name));
      }));
      expect(covered, `азимут ${yaw}, ${away} м від стовбура`).toEqual([]);
    }
  });

  it("без розтину герой у залі справді закритий: вимір бачить перешкоди", () => {
    const view = openView(HALL, 0);
    expect(view.isCovered()).toBe(false);
    view.cutaway.isWhole = true;
    view.settle();
    expect(view.isCovered()).toBe(true);
  });

  it("дах сусідньої комори відступає, коли герой у залі, а погляд — з її боку", () => {
    const view = openView([-7500, 0, -1500], 0, 24);
    view.rig.look({ pitch: 0.42 });
    view.settle();
    const roofs = nodes.filter((node) => node.kind === "roof" && node.at[2] > 5000 && node.at[0] < 0);
    expect(roofs.length).toBeGreaterThan(0);
    for (const roof of roofs) expect(view.cutaway.findTopLimit(roof.id)).toBe(-Infinity);
    expect(view.cutaway.findTopLimit("foot-bridge")).toBe(-Infinity);
  });

  it("зона, додана чи прибрана в редакторі, змінює належність уже показаних стін", () => {
    const bare = nodes.filter((node) => node.kind !== "zone");
    const camera = new Vector3(-6, 14, 12);
    const listLimits = (cutaway: Cutaway, list: typeof nodes) => {
      cutaway.show(list, () => 1);
      for (let time = 0; time < 3; time += FRAME) cutaway.update({ at: [-9500, 0, -8500], camera, distance: 24 }, space, FRAME);
      return list.map((node) => `${node.id} ${cutaway.findTopLimit(node.id)}`);
    };
    const [opened, closed] = [nodes, bare].map((list) => listLimits(new Cutaway(new PartStates()), list));
    expect(opened).toEqual(expect.not.arrayContaining(closed));

    const edited = new Cutaway(new PartStates());
    listLimits(edited, bare);
    expect(listLimits(edited, nodes)).toEqual(opened);
    expect(listLimits(edited, bare)).toEqual(closed);
  });

  it("десять коливань у дверях не перемикають ні рівня, ні даху", () => {
    const view = openView([-5600, 0, 1000], 0.6);
    const roof = nodes.find((node) => node.kind === "roof" && node.at[2] < 0 && node.at[0] < 0)!;
    const before = view.levels.length;
    const seen = new Set<number>();
    for (let turn = 0; turn < 10; turn += 1) for (const z of [1300, 2100]) { view.put([-5600, 0, z]); view.settle(0.3); seen.add(view.cutaway.findTopLimit(roof.id)); }
    expect([...seen]).toEqual([-Infinity]);
    expect(view.levels.length).toBe(before);
  });

  it("з галереї не видно підпису того, хто лишився в залі під підлогою", () => {
    const view = openView(GALLERY, 0.6);
    expect(view.cutaway.isPointHidden([-5900, 100, -1000])).toBe(true);
    expect(view.cutaway.isPointHidden([-5900, 4672, -900])).toBe(false);
    view.put(HALL);
    view.settle();
    expect(view.cutaway.isPointHidden([-5900, 4672, -900])).toBe(true);
    expect(view.cutaway.isPointHidden([-5900, 100, -1000])).toBe(false);
  });

  it("літуна видно над відкритою залою, а над перекриттям галереї — лише з галереї", () => {
    const view = openView(HALL, 0.6);
    const overHall: Vec3Mm = [-6000, 3600, -4000];
    const overGallery: Vec3Mm = [-5900, 7000, -900];
    expect(view.cutaway.isPointHidden(overHall)).toBe(false);
    expect(view.cutaway.isPointHidden(overGallery)).toBe(true);
    view.put(GALLERY);
    view.settle();
    expect(view.cutaway.isPointHidden(overGallery)).toBe(false);
  });

  it("скеля, зрізана в кадрі, не ховає того, хто стоїть у залі нижче за героя", () => {
    const nodes = buildTerrainTiles({ corner: [-8000, 0, -8000], tiles: [1, 1], side: 16, cell: 1000, findHeight: () => 4000, findPaint: () => "rock" });
    const cave = { nodes, space: buildWorldSpace(nodes, EMPTY_RUNTIME) };
    const view = openView([0, 4000, 0], 0, 15, cave);
    const inHall: Vec3Mm = [0, 0, 2000];
    expect(view.cutaway.isPointHidden(inHall)).toBe(true);
    view.cutaway.skipRock = ([x, y, z], to) => { const share = (3900 - to[1]) / (y - to[1]); return [to[0] + (x - to[0]) * share, 3900, to[2] + (z - to[2]) * share]; };
    expect(view.cutaway.isPointHidden(inHall)).toBe(false);
  });

  describe("річ на стіні", () => {
    const tavern = LIBRARY_ASSEMBLIES.find(({ name }) => name === "Таверна")!.build();
    const pans = tavern.find((node): node is PropNode => node.kind === "prop" && node.model === "pans")!;
    const table = tavern.find((node): node is PropNode => node.kind === "prop" && node.model === "table")!;
    const lantern = { id: "wall-lantern", kind: "light", at: [pans.at[0] + 100, 1900, pans.at[2] + 1200], yaw: 0, style: "lantern", color: 0xffb765, power: 60, reach: 9000 } as const satisfies WorldNode;
    const set = [...tavern, lantern];
    const inn = { nodes: set, space: buildWorldSpace(set, EMPTY_RUNTIME) };
    const middle: Vec3Mm = [0, 0, 0];
    /// Сковорідки й ліхтар — на західній стіні: із заходу вона ближня, зі сходу дальня.
    const [fromEast, fromWest] = [Math.PI / 2, -Math.PI / 2];

    it("зникає разом зі зрізаною стіною, а на дальній лишається", () => {
      const [near, far] = [fromWest, fromEast].map((yaw) => openView(middle, yaw, 15, inn).cutaway);
      for (const { id } of [pans, lantern]) {
        expect(near.findTopLimit(id)).toBe(-Infinity);
        expect(far.findTopLimit(id)).toBe(Infinity);
      }
      expect(near.findTopLimit(table.id)).toBe(Infinity);
    });

    it("від першої особи висить на місці", () => {
      const view = openView(middle, fromWest, 15, inn);
      view.cutaway.isWhole = true;
      view.settle();
      for (const { id } of [pans, lantern]) expect(view.cutaway.findTopLimit(id)).toBe(Infinity);
    });

    it("схований ліхтар далі світить", () => {
      const view = openView(middle, fromWest, 15, inn);
      const lamps = new Lamps(1, false);
      lamps.show([lantern], EMPTY_RUNTIME);
      for (let time = 0; time < 1; time += FRAME) lamps.update({ camera: view.rig.camera, findClear: (from, to) => (inn.space.findRayHit(toMm(from), toMm(to), view.cutaway.findTopLimit)?.share ?? 1) * from.distanceTo(to) }, FRAME, time, () => 1);
      expect(view.cutaway.findTopLimit(lantern.id)).toBe(-Infinity);
      expect((lamps.root.children[0] as PointLight).intensity).toBeGreaterThan(1);
    });

    it("переставлена на іншу стіну чи знята зі стіни, слухає вже нову опору", () => {
      const { cutaway, rig } = openView(middle, fromWest, 15, inn);
      const showAt = (at: Vec3Mm) => {
        cutaway.show(set.map((node) => (node.id === pans.id ? { ...node, at } : node)), () => 1);
        for (let time = 0; time < 1.5; time += FRAME) cutaway.update({ at: middle, camera: rig.camera.position, distance: 15 }, inn.space, FRAME);
        return cutaway.findTopLimit(pans.id);
      };
      expect(showAt([-pans.at[0], pans.at[1], pans.at[2]])).toBe(Infinity);
      expect(showAt([pans.at[0] + 2000, pans.at[1], pans.at[2]])).toBe(Infinity);
      expect(showAt(pans.at)).toBe(-Infinity);
    });

    it("швидкий поворот камери туди-назад не блимає", () => {
      const view = openView(middle, fromEast, 15, inn);
      const { x, y, z } = view.rig.camera.position;
      const seen = new Set<number>();
      for (let frame = 0; frame < 60; frame += 1) {
        const isBack = frame % 8 < 4;
        view.cutaway.update({ at: middle, camera: new Vector3(isBack ? -x : x, y, z), distance: 15 }, inn.space, FRAME);
        seen.add(view.cutaway.findTopLimit(pans.id));
      }
      expect([...seen]).toEqual([Infinity]);
    });
  });

  describe("річ під стелею", () => {
    const built = LIBRARY_ASSEMBLIES.find(({ name }) => name === "Таверна")!.build();
    const onWall = built.find((node) => node.kind === "light" && node.style === "lantern" && node.at[1] < 3000)!;
    const underCeiling = { ...onWall, id: "under-ceiling", at: [1000, 2500, -1400] } as WorldNode;
    const tavern = [...built, underCeiling];
    const inn = { nodes: tavern, space: buildWorldSpace(tavern, EMPTY_RUNTIME) };
    const chandeliers = tavern.filter((node): node is PropNode => node.kind === "prop" && node.model === "chandelier");
    const stool = tavern.find((node): node is PropNode => node.kind === "prop" && node.model === "stool")!;
    /// Герой на нижніх сходинках: стеля вже схована, а люстра сама ще не «над головою».
    const hall: Vec3Mm = [0, 460, 800];
    const light = tavern.find((node) => node.kind === "light" && Math.hypot(node.at[0] - chandeliers[0].at[0], node.at[2] - chandeliers[0].at[2]) < 100)!;

    it.each(QUARTERS)("люстра й ліхтар зникають разом зі схованим поверхом, погляд %s", (yaw) => {
      const { cutaway } = openView(hall, yaw, 15, inn);
      expect(chandeliers).toHaveLength(3);
      for (const { id } of [...chandeliers, underCeiling]) expect(cutaway.findTopLimit(id)).toBe(-Infinity);
      expect(cutaway.findTopLimit(stool.id)).toBe(Infinity);
    });

    it("ліхтар на гаку лишається зі своєю стіною й зникає, щойно її зрізано", () => {
      const [facing, behind] = [0, Math.PI].map((yaw) => openView(hall, yaw, 15, inn).cutaway);
      for (const { id } of [onWall, built.find((node) => node.kind === "prop" && node.model === "lanternHook")!]) expect([facing, behind].map((view) => view.findTopLimit(id)), id).toEqual([Infinity, -Infinity]);
    });

    it("ліхтар на стовпі не висить у повітрі, коли стовп зрізано", () => {
      const nodes = LIBRARY_ASSEMBLIES.find(({ name }) => name === "Млин")!.build();
      const hook = nodes.find((node) => node.kind === "prop" && node.model === "lanternHook")!;
      const lamp = nodes.find((node) => node.kind === "light" && Math.hypot(node.at[0] - hook.at[0], node.at[2] - hook.at[2]) < 600)!;
      const view = openView([-4200, 0, -6000], 0.35, 6, { nodes, space: buildWorldSpace(nodes, EMPTY_RUNTIME) });
      expect(view.cutaway.findTopLimit("post-3")).toBeLessThan(lamp.at[1]);
      for (const { id } of [hook, lamp]) expect(view.cutaway.findTopLimit(id), id).toBe(-Infinity);
      view.cutaway.isWhole = true;
      view.settle();
      for (const { id } of [hook, lamp]) expect(view.cutaway.findTopLimit(id), id).toBe(Infinity);
    });

    it.each(QUARTERS)("стовпи ґанку сходять до пʼят, а балка щезає разом із дашком, а знадвору цілі, погляд %s", (yaw) => {
      const posts = built.filter(({ id }) => id.startsWith("library-awning-post"));
      const [inside, outside] = [hall, [9000, 0, 9000] as Vec3Mm].map((at) => openView(at, yaw, 15, inn).cutaway);
      expect(posts).toHaveLength(2);
      for (const { id } of posts) expect([inside.findTopLimit(id), outside.findTopLimit(id)]).toEqual([60, Infinity]);
      expect([inside, outside].map((view) => view.findTopLimit("library-awning-beam"))).toEqual([-Infinity, Infinity]);
    });

    it("доки поверх над ними цілий, висять на місці", () => {
      const view = openView(hall, 0, 15, inn);
      view.cutaway.isWhole = true;
      view.settle();
      for (const { id } of [...chandeliers, underCeiling, onWall]) expect(view.cutaway.findTopLimit(id)).toBe(Infinity);
      const upstairs = openView([-1500, 3048, 0], 0, 15, inn).cutaway;
      for (const { id } of chandeliers) expect(upstairs.findTopLimit(id)).toBe(Infinity);
    });

    it("схована люстра далі світить", () => {
      const view = openView(hall, 0, 15, inn);
      const lamps = new Lamps(1, false);
      lamps.show([light], EMPTY_RUNTIME);
      for (let time = 0; time < 1; time += FRAME) lamps.update({ camera: view.rig.camera, findClear: (from, to) => (inn.space.findRayHit(toMm(from), toMm(to), view.cutaway.findTopLimit)?.share ?? 1) * from.distanceTo(to) }, FRAME, time, () => 1);
      expect(view.cutaway.findTopLimit(chandeliers[0].id)).toBe(-Infinity);
      expect((lamps.root.children[0] as PointLight).intensity).toBeGreaterThan(1);
    });
  });

  it("у сусідній відкритій будівлі шафа перед героєм нижчає, а решта меблів ціла", () => {
    const put = (id: string, at: Vec3Mm) => ({ id, kind: "prop", model: "wardrobe", at, yaw: 0, scale: 1 }) as WorldNode;
    const ground = { id: "yard", kind: "slab", at: [0, 0, 0], yaw: 0, size: [30000, 200, 30000], material: "planks", holes: [] } as WorldNode;
    const house = { id: "house", kind: "zone", use: "interior", at: [0, -100, 3500], yaw: 0, size: [12000, 4000, 6000] } as WorldNode;
    const list = [ground, house, put("covering", [0, 0, 1100]), put("beside", [4500, 0, 1100])];
    const view = openView([0, 0, 0], 0, 16, { nodes: list, space: buildWorldSpace(list, EMPTY_RUNTIME) });
    expect(view.cutaway.findTopLimit("covering")).toBeLessThan(1200);
    expect(view.isCovered()).toBe(false);
    expect(view.cutaway.findTopLimit("beside")).toBe(Infinity);
  });

  it.each(QUARTERS)("від стовпів до схованого поверху лишається пляма, драбина видна на висоту дальньої стіни, а під ногами все ціле, погляд %s", (yaw) => {
    const POSTS = ["post-1", "post-2", "post-3"];
    const fromHall = openView(HALL, yaw).cutaway;
    for (const id of POSTS) expect(fromHall.findTopLimit(id), id).toBe(60);
    const fromGallery = openView(GALLERY, yaw).cutaway;
    for (const id of POSTS) expect(fromGallery.findTopLimit(id), id).toBe(Infinity);
    const fromGuardRoom = openView([26_000, 3250, -17_000], yaw).cutaway;
    expect(fromGuardRoom.findTopLimit("tower-ladder-1")).toBe(3250 + 2900);
  });

  it("колона просто перед героєм у залі стає плямою на підлозі, а низький камінь лишається", () => {
    const stone = (id: string, at: Vec3Mm, high: number) => ({ id, kind: "block", shape: "box", at, yaw: 0, size: [500, high, 500], material: "stone" }) as WorldNode;
    const ground = { id: "yard", kind: "slab", at: [0, 0, 0], yaw: 0, size: [30000, 200, 30000], material: "planks", holes: [] } as WorldNode;
    const hall = { id: "hall", kind: "zone", use: "interior", at: [0, -100, 0], yaw: 0, size: [12000, 4000, 9000] } as WorldNode;
    const list = [ground, hall, stone("column", [0, 0, 1100], 2000), stone("curb", [1500, 0, 1100], 700)];
    const { cutaway } = openView([0, 0, 0], 0, 16, { nodes: list, space: buildWorldSpace(list, EMPTY_RUNTIME) });
    expect(cutaway.findTopLimit("column")).toBe(60);
    expect(cutaway.findTopLimit("curb")).toBe(Infinity);
  });

  it("зачинені двері й віконниці в зблідлій стіні лишаються помітними й ловлять дотик, відчинені й секретні бліднуть разом із нею", () => {
    const openings = [["door", -2000], ["window", 2000], ["open", -500], ["secret", 700]].map(([id, at]) => ({ id, kind: id === "window" ? "window" : "door", at, width: 1000, height: 2000, sill: 0, ...(id === "secret" && { isSecret: true }) }));
    const wall = { id: "yard", kind: "wall", at: [0, 0, 2000], yaw: 0, size: [6000, 3500, 300], material: "ashlar", openings } as WallNode;
    const states = new PartStates();
    const cutaway = new Cutaway(states);
    const keys = [wall.id, ...openings.map(({ id }) => `yard:${id}`)];
    const runtime = { ...EMPTY_RUNTIME, openings: { "yard:open": "open" as const } };
    cutaway.show([wall], (key) => keys.indexOf(key), runtime);
    const yard = buildWorldSpace([wall], runtime);
    const look = (camera: Vector3) => { for (let time = 0; time < 1.5; time += FRAME) cutaway.update({ at: [0, 0, 0], camera, distance: 15 }, yard, FRAME); };
    const listVisible = () => keys.map((_, part) => Math.round((states.texture.image.data as Float32Array)[part * 4] * 100) / 100);
    look(new Vector3(1, 4, 15));
    expect(listVisible()).toEqual([0.24, 0.6, 0.6, 0.24, 0.24]);
    expect(keys.map(cutaway.findTopLimit)).toEqual([-Infinity, Infinity, Infinity, -Infinity, -Infinity]);
    const touch = (x: number, y = 1000, list: WorldNode[] = [wall]) => {
      const [from, to]: [Vec3Mm, Vec3Mm] = [[x, y + 1500, 6000], [x, y - 1500, -2000]];
      return { thing: findThingOnRay(listWorldThings(list, runtime), from, to, cutaway.findTopLimit)?.thing.key, wall: yard.findRayHit(from, to, cutaway.findTopLimit) };
    };
    expect(touch(-2000)).toEqual({ thing: "yard:door", wall: null });
    expect(touch(2000)).toEqual({ thing: "yard:window", wall: null });
    for (const [spot, x, y] of [["прохід відчинених", -500, 1000], ["рамка відчинених", -960, 1000], ["мур", 2900, 1000], ["над дверима", -2000, 2600]] as const) expect(touch(x, y), spot).toEqual({ thing: undefined, wall: null });
    expect(touch(700, 1000, projectWorldForPlayer({ settings: DEFAULT_WORLD_SETTINGS, nodes: [wall] }, runtime).document.nodes)).toEqual(touch(2900));
    look(new Vector3(1, 4, -15));
    expect(listVisible()).toEqual([1, 1, 1, 1, 1]);
  });

  it("вежичка впритул до стіни нижчає разом із баштою, а не нависає над вартовою", () => {
    expect(findShaftLimit("round")).toBeLessThan(3250 + 3000);
  });

  it.each(QUARTERS)("контрфорси й вежичка не вищі за розрізані стіни, до яких туляться, погляд %s", (yaw) => {
    const nodes = LIBRARY_ASSEMBLIES.find(({ name }) => name === "Вежа")!.build();
    const { cutaway } = openView([26_200, 3250, -15_200], yaw, 16, { nodes, space: buildWorldSpace(nodes, EMPTY_RUNTIME) });
    const walls = { "26000,-20360": "tower-north", "29360,-17000": "tower-east", "22640,-17000": "tower-west" } as Record<string, string>;
    const buttresses = nodes.filter((node) => node.kind === "prop" && node.model === "fortress-buttress");
    expect(buttresses).toHaveLength(5);
    for (const { id, at } of buttresses) expect(cutaway.findTopLimit(id), id).toBeLessThanOrEqual(cutaway.findTopLimit(walls[`${at[0]},${at[2]}`] ?? "tower-south"));
    expect(cutaway.findTopLimit("library-turret-shaft")).toBeLessThanOrEqual(cutaway.findTopLimit("tower-west"));
  });

  it("скеля впритул до стіни не зрізається разом із будівлею", () => {
    expect(findShaftLimit("rock")).toBe(Infinity);
  });

  it("валун у зріст людини перед героєм лишається цілим, а вищий зрізається", () => {
    const ground = { id: "yard", kind: "slab", at: [0, 0, 0], yaw: 0, size: [30000, 200, 30000], material: "planks", holes: [] } as WorldNode;
    const findBoulderLimit = (highMm: number) => {
      const boulder = { id: "boulder", kind: "prop", model: "boulder", at: [0, 0, 1400], yaw: 0, scale: highMm / findPropSpec("boulder")!.size[1] } as WorldNode;
      const list = [ground, boulder];
      return openView([0, 0, 0], 0, 16, { nodes: list, space: buildWorldSpace(list, EMPTY_RUNTIME) }).cutaway.findTopLimit(boulder.id);
    };
    expect(findBoulderLimit(1700)).toBe(Infinity);
    expect(findBoulderLimit(2500)).toBe(900);
  });

  it("пласти ближньої стіни печери ховаються, дальньої лишаються, а від першої особи всі на місці", () => {
    const { nodes } = buildLinedSaltWorld();
    const cave = { nodes, space: buildWorldSpace(nodes, EMPTY_RUNTIME) };
    const rocks = nodes.filter((node): node is PropNode => node.kind === "prop" && ["rockStrata", "rockLedge"].includes(node.model) && node.id.startsWith("salt-lake-"));
    const vault = nodes.find((node) => node.id === "salt-vault-lake") as RoofNode;
    const floor = Math.min(...rocks.filter(({ model }) => model === "rockLedge").map(({ at }) => at[1])) - 200;
    let hidden = 0;
    let facing = 0;
    for (const distance of [16, 40]) for (const yaw of QUARTERS) {
      const view = openView([vault.at[0], floor, vault.at[2]], yaw, distance, cave);
      const eye = toMm(view.rig.camera.position);
      /// Наскільки камера за стіною овальної зали там, де стоїть камінь: плюс — дивиться йому в спину.
      const findPast = ({ at }: PropNode) => {
        const [x, z] = [(at[0] - vault.at[0]) / vault.size[0] ** 2, (at[2] - vault.at[2]) / vault.size[2] ** 2];
        return ((eye[0] - at[0]) * x + (eye[2] - at[2]) * z) / Math.hypot(x, z);
      };
      const isShown = ({ id }: PropNode) => view.cutaway.findTopLimit(id) !== -Infinity;
      const behind = rocks.filter((rock) => findPast(rock) > 2500);
      expect(behind.filter(isShown).map(({ id }) => id), `спиною, ${distance} м, азимут ${yaw}`).toEqual([]);
      /// Виступи під склепінням ховаються разом із ним, тому тут лише нижній ряд; збоку, понад 45° від стіни, овал не каже, де лице.
      const inFace = rocks.filter((rock) => rock.at[1] < floor + 2000 && findPast(rock) < -Math.max(6000, 0.7 * Math.hypot(eye[0] - rock.at[0], eye[2] - rock.at[2])));
      expect(inFace.filter((rock) => !isShown(rock)).map(({ id }) => id), `лицем, ${distance} м, азимут ${yaw}`).toEqual([]);
      hidden += behind.length;
      facing += inFace.length;
      view.cutaway.isWhole = true;
      view.settle();
      expect(rocks.filter((rock) => !isShown(rock))).toEqual([]);
    }
    /// Камера просто над пластом, між його лицем і серединою: згори видно порожню спину.
    const { cutaway } = openView([0, 0, 2000], 0.5, 16, cave);
    cutaway.update({ at: [0, 0, 2000], camera: new Vector3(5, 12, 10.4), distance: 16 }, cave.space, 5);
    expect(cutaway.findTopLimit("salt-lake-strata-1")).toBe(-Infinity);
    expect(rocks.length).toBeGreaterThan(15);
    expect(hidden).toBeGreaterThan(15);
    expect(facing).toBeGreaterThan(15);
  });

  describe("пласт на зрізаній скелі", () => {
    const { nodes: list } = buildLinedSaltWorld();
    const cave = { nodes: list, space: buildWorldSpace(list, EMPTY_RUNTIME) };
    const faces: ReadonlySet<string> = new Set(["rockStrata", "rockLedge", "rockHeap"]);

    it("ховається плавно, не ловить дотику й так само повертається", () => {
      const view = openView([2500, 0, 2000], 0, 16, cave);
      const listShown = () => list.filter((node): node is PropNode => node.kind === "prop" && faces.has(node.model) && view.cutaway.findTopLimit(node.id) !== -Infinity);
      const before = listShown();
      const bare = before[0];
      view.cutaway.isFaceless = ({ id }) => id === bare.id;
      view.put([2900, 0, 2000]);
      view.step();
      expect(listShown()).toContain(bare);
      view.settle();
      expect(listShown()).not.toContain(bare);
      view.cutaway.isFaceless = () => false;
      view.put([2500, 0, 2000]);
      view.step();
      expect(listShown()).not.toContain(bare);
      view.settle();
      expect(listShown()).toEqual(before);
    });

    it("скелю питають лише про пласти й лише коли герой чи камера зрушили, а від першої особи — ніколи", () => {
      const view = openView([2500, 0, 2000], 0, 16, cave);
      const asked: string[] = [];
      view.cutaway.isFaceless = ({ model }) => { asked.push(model); return false; };
      view.settle();
      expect(asked).toEqual([]);
      view.put([3500, 0, 2000]);
      view.settle();
      expect(asked.length).toBeGreaterThan(15);
      expect(asked.every((model) => faces.has(model))).toBe(true);
      asked.length = 0;
      view.cutaway.isWhole = true;
      view.put([2500, 0, 2000]);
      view.settle();
      expect(asked).toEqual([]);
    });

    it("надворі скелі, значно вищі за героя, стоять: зрізу там немає", () => {
      const rocks = list.filter((node): node is PropNode => node.kind === "prop" && faces.has(node.model));
      const countCut = (isUnderground: boolean) => {
        const view = openView([2500, 0, 2000], 0, 16, cave);
        const ground = { findHeight: (x: number, z: number) => (Math.hypot(x - 2.9, z - 2) < 2 ? 0 : 60) } as unknown as Ground;
        const rock = new RockCut();
        rock.show([], isUnderground);
        rock.update([2900, 0, 2000], view.rig.camera.position, ground, false);
        return rocks.filter((node) => rock.isCutBehind({ ...node, at: [node.at[0], 40_000, node.at[2]] }, ground)).length;
      };
      expect(countCut(true)).toBeGreaterThan(15);
      expect(countCut(false)).toBe(0);
    });
  });

  it.each([true, false])("на гвинтових сходах витки над героєм розступаються, а сходинки під ногами й наступна лишаються, у будівлі: %s", (isIndoors) => {
    const { stairs, ...tower } = buildSpiralTower(6000, isIndoors);
    const { steps, lane, riser } = buildSpiral(stairs);
    let opened = 0;
    for (const yaw of QUARTERS) {
      const view = openView([3000, 0, 3000], yaw, 12, tower);
      for (const step of steps) {
        view.put(placeLocal(stairs.at, step.yaw, [0, step.top, lane]));
        view.settle(0.6);
        const limit = view.cutaway.findTopLimit("stairs");
        expect(view.isCovered(), `сходинка на ${step.top}, погляд ${yaw}`).toBe(false);
        expect(limit).toBeGreaterThan(step.top + riser);
        if (limit !== Infinity) opened += 1;
      }
    }
    expect(opened).toBeGreaterThan(0);
  });

  it("поруччя верхнього поверху бліднуть разом із перекриттям, а поруч із героєм лишаються цілими", () => {
    const { stairs, ...tower } = buildSpiralTower(3000, true);
    const { steps, lane } = buildSpiral(stairs);
    const place = (index: number) => placeLocal(stairs.at, steps.at(index)!.yaw, [0, steps.at(index)!.top, lane]);
    const listRails = (view: ReturnType<typeof openView>) => tower.nodes.filter(({ id }) => id.startsWith("rail-")).map(({ id }) => view.cutaway.findTopLimit(id));
    for (const yaw of QUARTERS) {
      const below = openView(place(Math.floor(steps.length / 2)), yaw, 6, tower);
      const limit = below.cutaway.findTopLimit("upper");
      for (const top of listRails(below)) expect(top, `погляд ${yaw}`).toBeLessThanOrEqual(limit);
      const almostUp = openView(place(-2), yaw, 9, tower);
      for (const top of listRails(almostUp)) expect(top === Infinity || top <= place(-2)[1] + 351).toBe(true);
    }
    expect(QUARTERS.map((yaw) => openView(place(Math.floor(steps.length / 2)), yaw, 6, tower).cutaway.findTopLimit("upper"))).toContain(-Infinity);
  });

  it("сховане склепіння печери не ловить дотику: приціл лягає на підлогу під ним", () => {
    const salt = buildLinedSaltWorld();
    const cave = { nodes: salt.nodes, space: buildWorldSpace(salt.nodes, EMPTY_RUNTIME) };
    for (const yaw of QUARTERS) {
      const view = openView([2500, 0, 2000], yaw, 24, cave);
      expect(view.cutaway.findTopLimit("salt-vault-lake")).toBe(-Infinity);
      const { x, y, z } = view.rig.camera.position;
      const eye: Vec3Mm = [x * 1000, y * 1000, z * 1000];
      expect(cave.space.findRayHit(eye, [3500, -200, 2000], view.cutaway.findTopLimit)?.point[1]).toBeCloseTo(0, -2);
    }
  });
});
