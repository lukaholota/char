import { Bone, BufferGeometry, DataArrayTexture, Float32BufferAttribute, Group, MeshBasicMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from "three";
import { afterEach, expect, it, vi } from "vitest";
import { HeldGear } from "@/components/games/world3d/actors/held-gear";
import { HeroKit } from "@/components/games/world3d/hero/hero-kit";
import { listGearModels } from "@/components/games/world3d/hero/tailored-carry";
import { ImportedBody } from "@/components/games/world3d/motion/imported-body";
import type { MotionClips } from "@/components/games/world3d/motion/motion-clips";
import type { HeroGear } from "@/rules/world3d/heroes/items";
import { flat, loadAllClips, raiseHero, readFigure, stairs, Walker } from "./hero-bench";

vi.mock("@/components/games/world3d/hero/hero-textures", () => {
  const load = async () => new DataArrayTexture();
  return { loadClothLayers: load, readGrain: load, buildGrain: (texture: never) => texture, loadHeadShape: load, loadHeadTone: load, loadSkinMaps: load };
});
vi.setConfig({ testTimeout: 60_000 });
afterEach(() => vi.unstubAllGlobals());

/// Кремезне тіло з чужого файла: ширші плечі, коротші ноги, довші руки.
const reshape = (name: string, { x, y, z }: Vector3) => new Vector3(x * (/arm|hand|thumb|index|middle|ring|pinky/.test(name) ? 1.15 : 1.1), y < 0.95 ? y * 0.8 : y - 0.19, z);

function buildModel({ bones: names, parents }: MotionClips, spots: readonly Vector3[]) {
  const bones = names.map((name) => Object.assign(new Bone(), { name }));
  const scene = new Group();
  bones.forEach((bone, at) => {
    (bones[parents[at]] ?? scene).add(bone);
    bone.position.copy(spots[at]).sub(spots[parents[at]] ?? new Vector3());
  });
  scene.updateMatrixWorld(true);
  const corners = spots.flatMap((spot, at) => [[0.05, 0, 0.05], [-0.05, 0, 0.05], [0, 0.03, -0.05]].map((shift) => ({ at, spot: spot.toArray().map((value, axis) => value + shift[axis]) })));
  const geometry = new BufferGeometry()
    .setAttribute("position", new Float32BufferAttribute(corners.flatMap(({ spot }) => spot), 3))
    .setAttribute("skinIndex", new Uint16BufferAttribute(corners.flatMap(({ at }) => [at, 0, 0, 0]), 4))
    .setAttribute("skinWeight", new Float32BufferAttribute(corners.flatMap(() => [1, 0, 0, 0]), 4));
  const mesh = new SkinnedMesh(geometry, new MeshBasicMaterial());
  mesh.bind(new Skeleton(bones));
  return scene.add(mesh);
}

async function raiseImported(gear: HeroGear, ground = flat) {
  const { hero } = await raiseHero();
  const clips = await loadAllClips();
  const root = buildModel(clips, clips.bones.map((name) => reshape(name, hero.rig.findRest(name))));
  const body = new ImportedBody(root, clips, ground, 1, gear);
  return Object.assign(new Walker({
    root, rig: body.rig, motion: body.motion,
    hold: (pose) => body.setAlert(pose === "armed"),
    play: (act) => body.motion.play(act),
    update: (bearing, _wind, seconds) => body.update(bearing, seconds),
  }, ground), { body });
}

const raiseGear = async (gear: HeroGear) => new HeldGear(await new HeroKit("/world3d/figures", [3], true).loadProps(listGearModels(gear), 3), new MeshBasicMaterial());

it("чужі пропорції йдуть, біжать і сходять сходами на власних стопах", async () => {
  const walked = (await raiseImported({ main: null, off: null })).go([{ speed: 1.6, seconds: 2 }, { speed: 3.6, seconds: 1.5 }, { seconds: 1 }]);
  expect(walked.slip).toBeLessThan(0.05);
  expect(walked.jump, walked.jumped).toBeLessThan(20);
  const climbed = (await raiseImported({ main: null, off: null }, stairs)).go([{ speed: 2, seconds: 2 }, { seconds: 1 }]);
  expect(climbed.slip).toBeLessThan(0.05);
});

it("двохватну зброю тримає обома руками", async () => {
  const walker = await raiseImported({ main: "greatsword", off: null });
  walker.go([{ pose: "armed", seconds: 2 }]);
  expect(walker.find("hand_l").distanceTo(walker.find("hand_r"))).toBeLessThan(0.45);
});

it("збитий з ніг повзе на ліктях, а не під підлогою", async () => {
  const walker = await raiseImported({ main: null, off: null });
  walker.go([{ prone: true, seconds: 2 }]);
  const crawls = walker.go([{ speed: 1.3, seconds: 2 }]);
  expect(crawls.high).toBeLessThan(0.65);
  expect(crawls.low).toBeGreaterThan(-0.05);
});

it("файл із чужим скелетом відмовляється рухатись", async () => {
  vi.stubGlobal("fetch", readFigure);
  const clips = await loadAllClips();
  const stranger = buildModel({ ...clips, bones: clips.bones.map((name) => `mixamo_${name}`) }, clips.bones.map(() => new Vector3()));
  expect(() => new ImportedBody(stranger, clips, flat)).toThrow("Скелет моделі не наш");
});

it("знепритомнів, поки його не було видно, — зʼявляється вже лежачим", async () => {
  const walker = await raiseImported({ main: null, off: null });
  walker.hero.play("fall");
  walker.hero.motion.jumpTo();
  walker.go([{ seconds: 1 / 120 }]);
  expect(walker.find("head").y).toBeLessThan(0.6);
});

it("меч у спокої висить у піхвах, у бою переходить у праву руку й повертається", async () => {
  const gear: HeroGear = { main: "sword", off: null };
  const walker = await raiseImported(gear);
  const held = await raiseGear(gear);
  const findGap = () => {
    held.follow(walker.body);
    const sword = new Vector3().setFromMatrixPosition(held.root.getObjectByName("sword")!.matrix);
    return sword.distanceTo(walker.body.rig.findSpot("hand_r"));
  };
  expect(held.root.children.map(({ name }) => name).sort()).toEqual(["sword", "sword-sheath"]);
  expect(findGap()).toBeGreaterThan(0.25);
  walker.go([{ pose: "armed", seconds: 2 }]);
  expect(findGap()).toBeLessThan(0.15);
  walker.go([{ pose: "rest", seconds: 2 }]);
  expect(findGap()).toBeGreaterThan(0.25);
  held.dispose();
});

it("щит і лук тримає лівою рукою, а тятива лежить між пальцями правої", async () => {
  const bow: HeroGear = { main: "bow", off: null };
  const archer = await raiseImported(bow);
  const held = await raiseGear(bow);
  archer.go([{ pose: "armed", seconds: 1.5 }]);
  archer.hero.play("shoot");
  const strings: number[] = [];
  for (let step = 0; step < 90; step += 1) {
    archer.go([{ seconds: 1 / 120 }]);
    held.follow(archer.body);
    strings.push(archer.body.placeGear().string ?? 0);
  }
  expect(new Vector3().setFromMatrixPosition(held.root.getObjectByName("bow")!.matrix).distanceTo(archer.body.rig.findSpot("hand_l"))).toBeLessThan(0.15);
  expect(Math.max(...strings)).toBeGreaterThan(0.5);
  held.dispose();
  const shield: HeroGear = { main: "sword", off: "shield" };
  const guard = await raiseImported(shield);
  guard.go([{ pose: "armed", seconds: 2 }]);
  expect(new Vector3().setFromMatrixPosition(guard.body.placeGear().places.get("shield")!).distanceTo(guard.body.rig.findSpot("lowerarm_l"))).toBeLessThan(0.4);
});
