// @vitest-environment jsdom
import { AnimationClip, Bone, Scene, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3, VectorKeyframeTrack, type InstancedMesh } from "three";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClipBody } from "@/components/games/world3d/actors/clip-body";
import { ModelMissing, ModelStore, removeDrift, type LoadedModel } from "@/components/games/world3d/assets/model-loader";
import { openPlacedModels } from "@/components/games/world3d/assets/open-placed-models";
import { PlacedModels } from "@/components/games/world3d/assets/placed-models";
import { buildStillPieces } from "@/components/games/world3d/assets/still-pose";
import { listFieldMoves } from "@/components/games/world3d/workshop/import/field-moves";
import { findNodeBox } from "@/rules/world3d/edit/node-box";
import type { WorldNode } from "@/rules/world3d/nodes";
import { createSharedUniforms } from "@/components/games/world3d/world-material";
import { fitScene, ModelStudio } from "@/components/games/world3d/workshop/import/model-studio";
import type { WorldContext } from "@/components/games/world3d/session/world-extension";
import type { WorldStage } from "@/components/games/world3d/world-stage";

vi.mock("@/components/games/world3d/hero/studio-stage", async () => {
  const { Scene } = await import("three");
  return { StudioStage: class { shared = {}; scene = new Scene(); dispose() {} } };
});
vi.mock("@/components/games/world3d/assets/model-material", () => ({ createModelMaterial: (source: MeshStandardMaterial) => source.clone() }));

const STILL = { speed: 0, spot: new Vector3(), yaw: 0 };
const readTip = (body: ClipBody) => body.root.children[0];

function buildBox(): LoadedModel {
  const mesh = new Mesh(new BufferGeometry().setAttribute("position", new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3)), new MeshStandardMaterial());
  const scene = new Group().add(mesh);
  return { scene, meshes: [mesh], size: new Vector3(1, 1, 1), clips: [], motions: null };
}

/// Одна кістка на висоті 1 м; clips рухають її.
function buildRigged(size = new Vector3(0.6, 1.8, 0.4)): LoadedModel {
  const bone = Object.assign(new Bone(), { name: "root" });
  bone.position.y = 1;
  const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute([0, 1, 0, 0, 2, 0, 1, 1, 0], 3)).setAttribute("normal", new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  geometry.setAttribute("skinIndex", new Uint16BufferAttribute(new Array(12).fill(0), 4)).setAttribute("skinWeight", new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  const mesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
  mesh.name = "body";
  const scene = new Group().add(bone, mesh);
  scene.updateMatrixWorld(true);
  mesh.bind(new Skeleton([bone]));
  const move = (name: string, x: number) => ({ speed: name === "Walk" ? 1 : 0, clip: new AnimationClip(name, 1, [new VectorKeyframeTrack("root.position", [0, 1], [x, 1, 0, x, 1, 0])]) });
  return { scene, meshes: [mesh], size, clips: [move("Idle", 0.1), move("Walk", 0.2), move("Bite", 0.3)], motions: null };
}

it("хода на місці: рівний зсув прибрано, а погойдування лишилося", () => {
  const scene = new Group().add(Object.assign(new Object3D(), { name: "root" }));
  const clip = new AnimationClip("Walk", 2, [new VectorKeyframeTrack("root.position", [0, 1, 2], [0, 1, 0, 0, 1.2, 1.5, 0, 1, 3])]);
  expect(removeDrift(clip, scene)).toBeCloseTo(1.5);
  expect([...clip.tracks[0].values].map((value) => Math.round(value * 100) / 100)).toEqual([0, 1, 0, 0, 1.2, 0, 0, 1, 0]);
});

it("істота зайшла в тінь, поки файл ішов: після відмови наступний показ просить його знову", async () => {
  const ask = vi.fn(async () => new Response(null, { status: 404 }));
  vi.stubGlobal("fetch", ask);
  vi.stubGlobal("setTimeout", (run: () => void) => queueMicrotask(run));
  vi.spyOn(console, "warn").mockReturnValue();
  try {
    const store = new ModelStore(createSharedUniforms(), () => "/goblin.glb");
    const [first, same] = [store.load({ assetId: 7, version: 1 }, 2), store.load({ assetId: 7, version: 1 }, 2)];
    expect(same).toBe(first);
    await expect(first).rejects.toThrow("404");
    const tries = ask.mock.calls.length;
    await expect(store.load({ assetId: 7, version: 1 }, 2)).rejects.toThrow("404");
    expect(ask.mock.calls.length).toBe(tries * 2);
  } finally {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});

describe("файла моделі немає", () => {
  const asset = { assetId: 7, version: 1 };
  const reply = (status: number) => {
    const ask = vi.fn(async () => new Response(null, { status }));
    vi.stubGlobal("fetch", ask);
    vi.stubGlobal("setTimeout", (run: () => void) => queueMicrotask(run));
    vi.spyOn(console, "warn").mockReturnValue();
    return ask;
  };
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it("у власній бібліотеці це відомо одразу, а обрив звʼязку пробуємо ще", async () => {
    const [ask, onMissing] = [reply(404), vi.fn()];
    const studio = new ModelStudio(document.createElement("canvas"), "high", onMissing);
    await expect(studio.show({ kind: "saved", asset, isWalking: false, hasSolid: false })).rejects.toBeInstanceOf(ModelMissing);
    expect([ask.mock.calls.length, onMissing.mock.calls]).toEqual([1, [[asset]]]);
    const broken = reply(503);
    await expect(studio.show({ kind: "saved", asset, isWalking: false, hasSolid: false })).rejects.not.toBeInstanceOf(ModelMissing);
    expect([broken.mock.calls.length, onMissing.mock.calls.length]).toEqual([4, 1]);
  });

  it("кімната каже про це раз на модель, після другої невдалої спроби", async () => {
    const ask = reply(404);
    const onStuck = vi.fn(() => expect(ask).toHaveBeenCalledTimes(2));
    await expect(new ModelStore(createSharedUniforms(), () => "/wolf.glb", { onStuck }).load(asset, 2)).rejects.toThrow("404");
    expect(onStuck.mock.calls).toEqual([[asset]]);
  });

  it.each([["видима", [7], [7], 1], ["прихована", [7], [], 0], ["дві видимі", [7, 8], [7, 8], 1], ["прихована, далі видима", [8, 7], [7], 1]])("кімната каже гравцеві: %s", async (_, asked, seen, told) => {
    reply(404);
    const say = vi.spyOn(toast, "warning").mockReturnValue("");
    const giveModels = vi.fn<(store: ModelStore) => void>();
    const actors = seen.map((assetId) => ({ view: { model: { assetId, version: 1 } } }));
    openPlacedModels({ stage: { scene: new Scene(), shared: createSharedUniforms(), nodes: [] }, crew: { list: () => actors, giveModels }, world: { sessionId: 1, sceneId: 1 }, wake: () => {} } as unknown as WorldContext);
    for (const assetId of asked) await expect(giveModels.mock.calls[0][0].load({ assetId, version: 1 }, 2)).rejects.toThrow("404");
    expect(say.mock.calls).toEqual(told ? [["Частина моделей не завантажилась. Замість них — портрети й коробки, грати можна далі."]] : []);
  });
});

describe("звіт про рухи каже те саме, що видно на полі", () => {
  const report = { rig: "file" as const, clips: [{ name: "Dance", seconds: 1 }], sizeMm: [600, 1800, 400] as [number, number, number] };
  const dance = (size?: Vector3) => {
    const model = buildRigged(size);
    return new ClipBody({ ...model, clips: [{ ...model.clips[0], clip: Object.assign(model.clips[0].clip, { name: "Dance" }) }] }, undefined, false);
  };
  const readBone = (body: ClipBody) => body.root.getObjectByName("root")!.position.x;

  it("один незнайомий рух: спокій і хода грають його, решту показує нахил", () => {
    const moves = listFieldMoves(report, { idle: "Dance", walk: null, attack: null, cast: null });
    expect(moves.map(({ name, clip, text }) => [name, clip ?? text])).toEqual([
      ["Стоїть", "Dance"], ["Іде", "немає, тож ковзатиме, граючи «Dance»"], ["Бʼє", "немає, тож нахилиться вперед усією фігурою"], ["Чаклує", "немає, тож відхилиться назад усією фігурою"],
      ["Дістає удар", "немає, тож відхилиться назад усією фігурою"], ["Падає без хітів", "немає, тож впаде долілиць і завмре"],
    ]);
    const body = dance();
    body.update({ ...STILL, speed: 1 }, 0.4);
    expect(readBone(body)).toBeCloseTo(0.1);
    const leanAfter = (act: "slash" | "cast" | "hurt") => {
      const contact = body.play(act);
      body.update(STILL, contact);
      const angle = readTip(body).rotation.x;
      body.update(STILL, 5);
      return angle;
    };
    expect(leanAfter("slash")).toBeGreaterThan(0.05);
    expect(leanAfter("cast")).toBeLessThan(-0.05);
    expect(leanAfter("hurt")).toBeLessThan(-0.05);
  });

  it("падіння: людина долілиць, довгий звір на бік", () => {
    const fallen = (size: Vector3) => {
      const body = dance(size);
      body.setDown(true, true);
      body.update(STILL, 0);
      return readTip(body).rotation;
    };
    const long = { ...report, sizeMm: [600, 900, 2000] as [number, number, number] };
    expect(listFieldMoves(long, null).at(-1)!.text).toContain("на бік");
    expect(fallen(new Vector3(0.6, 0.9, 2)).z).toBeCloseTo(Math.PI / 2);
    expect(fallen(new Vector3(0.6, 1.8, 0.4)).x).toBeCloseTo(Math.PI / 2);
  });

  it("рух удару й смерті з файла не обіцяємо, а без рухів модель стоїть", () => {
    const named = { ...report, clips: [{ name: "Hit", seconds: 1 }, { name: "Death", seconds: 1 }] };
    const texts = listFieldMoves(named, { idle: null, walk: null, attack: null, cast: null }).map(({ text }) => text);
    expect(texts[0]).toBe("немає, тож завмре в першому кадрі руху «Hit»");
    expect(texts[4]).toMatch(/^рух із файла тут не грає/);
    expect(texts[5]).toMatch(/^рух із файла тут не грає/);
    expect(listFieldMoves({ ...report, rig: null }, null)[0].text).toBe("немає, тож стоятиме нерухомо");
  });
});

describe("модель на власному скелеті", () => {
  const readBone = (body: ClipBody) => body.root.getObjectByName("root")!.position.x;
  const step = (body: ClipBody, speed: number, seconds: number) => {
    for (let at = 0; at < seconds; at += 0.05) body.update({ ...STILL, speed }, 0.05);
  };

  it("стоїть, іде й бʼє рухами свого файла, а після удару повертається до спокою", () => {
    const body = new ClipBody(buildRigged(), undefined, false);
    step(body, 0, 0.1);
    expect(readBone(body)).toBeCloseTo(0.1);
    step(body, 1, 0.5);
    expect(readBone(body)).toBeCloseTo(0.2);
    expect(body.play("chop")).toBeCloseTo(0.45);
    step(body, 0, 0.5);
    expect(readBone(body)).toBeCloseTo(0.3);
    step(body, 0, 1);
    expect(readBone(body)).toBeCloseTo(0.1);
  });

  it("бракує руху — лишається спокій, а удар показує нахил", () => {
    const body = new ClipBody(buildRigged(), { idle: "Idle", walk: null, attack: null, cast: null }, false);
    step(body, 1, 0.5);
    expect(readBone(body)).toBeCloseTo(0.1);
    expect(body.play("chop")).toBeGreaterThan(0);
    step(body, 0, 0.25);
    expect(readTip(body).rotation.x).toBeGreaterThan(0.3);
  });

  it("людина падає долілиць, довгий звір — на бік, і обоє лежать на підлозі, а не в ній", () => {
    const [man, wolf] = [new ClipBody(buildRigged(), undefined, false), new ClipBody(buildRigged(new Vector3(0.4, 0.8, 1.6)), undefined, false)];
    for (const body of [man, wolf]) {
      body.setDown(true, true);
      step(body, 0, 0.1);
    }
    expect([readTip(man).rotation.x, readTip(man).position.y]).toEqual([expect.closeTo(Math.PI / 2), expect.closeTo(0.2)]);
    expect([readTip(wolf).rotation.z, readTip(wolf).position.y]).toEqual([expect.closeTo(Math.PI / 2), expect.closeTo(0.2)]);
  });
});

it("предмет зі скелетом застигає в позі спокою й більше не потребує кісток", () => {
  const [piece] = buildStillPieces(buildRigged());
  expect(piece.geometry.getAttribute("position").getX(0)).toBeCloseTo(0.1);
  expect(piece.geometry.getAttribute("skinIndex")).toBeUndefined();
  expect(piece.isOwn).toBe(true);
});

describe("моделі, розставлені на сцені", () => {
  const buildNode = (id: string, x: number) => ({ id, kind: "asset", assetId: 7, version: 1, at: [x, 0, 0], yaw: 0, size: [2000, 1000, 1000], scale: 2 }) as unknown as WorldNode;

  function openStage(nodes: WorldNode[]) {
    const scene = new Group();
    const camera = new PerspectiveCamera();
    const refreshShadows = vi.fn();
    const stage = { scene, nodes, shared: {}, quality: "high", rig: { camera }, lamps: { refreshShadows }, world: { findPart: (id: string) => Number(id) }, settle: async () => undefined };
    const waits = [0, 1, 2].map(() => Promise.withResolvers<LoadedModel>());
    const load = vi.fn((_: unknown, level: number) => waits[level].promise);
    const placed = new PlacedModels(stage as unknown as WorldStage, { load } as unknown as ModelStore, vi.fn());
    const listShown = () => (scene.children as InstancedMesh[]).filter((mesh) => mesh.visible);
    return { stage, scene, camera, placed, load, waits, listShown, refreshShadows };
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

  it("поки файл у дорозі, стоїть габарит; далі всі копії — один виклик", async () => {
    const { placed, waits, load, listShown } = openStage([buildNode("3", 0), buildNode("4", 9000)]);
    placed.update();
    expect(listShown().map(({ count }) => count)).toEqual([2]);
    const box = listShown()[0].instanceMatrix.array;
    expect([box[0], box[5], box[10], box[16 + 12]]).toEqual([4, 2, 2, 9]);
    expect(load.mock.calls.map(([, level]) => level)).toEqual([2]);
    waits[2].resolve(buildBox());
    await settle();
    placed.update();
    const [mesh, ...rest] = listShown();
    expect([rest.length, mesh.count, mesh.instanceMatrix.array[0], mesh.instanceColor!.array[0], mesh.instanceColor!.array[3]]).toEqual([0, 2, 2, 3, 4]);
  });

  it.each([3, 0.5])("габарит і рамка редактора збігаються, масштаб %s", (scale) => {
    const node = { ...buildNode("3", 0), scale } as WorldNode;
    const { placed, listShown } = openStage([node]);
    placed.update();
    const drawn = listShown()[0].instanceMatrix.array;
    expect([drawn[0], drawn[5], drawn[10]]).toEqual(findNodeBox(node).size.map((side) => side / 1000));
    expect(drawn[0]).toBe(2 * scale);
  });

  it("близька модель докладнішає, а не завантажилась — габарит лишається", async () => {
    const { placed, waits, load, listShown } = openStage([buildNode("3", 0)]);
    placed.update();
    waits[2].resolve(buildBox());
    await settle();
    placed.update();
    expect(load.mock.calls.map(([, level]) => level)).toEqual([2, 0]);
    waits[0].reject(new Error("offline"));
    await settle();
    placed.update();
    expect(listShown()).toHaveLength(1);
  });

  it("модель іде за вузлом, а після виходу сцена порожня", () => {
    const { stage, scene, placed, listShown, refreshShadows } = openStage([buildNode("3", 0)]);
    placed.update();
    stage.nodes = [buildNode("3", 5000)];
    placed.update();
    placed.update();
    expect(listShown()[0].instanceMatrix.array[12]).toBe(5);
    expect(refreshShadows).toHaveBeenCalledTimes(2);
    stage.nodes = [];
    placed.update();
    expect(listShown()).toEqual([]);
    placed.dispose();
    expect(scene.children).toEqual([]);
  });
});

describe("примірка моделі в майстрі", () => {
  it("фігура зі скелетом має той самий зріст, скільки б разів її не міряли після кадру", () => {
    const bone = new Bone();
    const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 2, 0], 3));
    geometry.setAttribute("skinIndex", new Uint16BufferAttribute(new Array(12).fill(0), 4)).setAttribute("skinWeight", new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
    const mesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
    const scene = new Group().add(bone, mesh);
    mesh.bind(new Skeleton([bone]));
    const stand = new Group();
    stand.scale.setScalar(0.5);
    for (const heightMm of [1800, 1900, 1800]) {
      stand.clear();
      const { root, size } = fitScene(scene, { tilt: 0, yaw: 0, heightMm, pivot: "base" });
      stand.add(root).updateMatrixWorld(true);
      const drawn = mesh.getVertexPosition(2, new Vector3()).applyMatrix4(mesh.matrixWorld);
      expect(size.y).toBeCloseTo(heightMm / 1000);
      expect(drawn.y).toBeCloseTo(heightMm / 2000);
    }
  });
});

it("прозоре тіло пише глибину, а скло — ні: крізь щоку не видно рота, а за склом не зникає тіло", async () => {
  const { keepDepth } = await vi.importActual<typeof import("@/components/games/world3d/assets/model-material")>("@/components/games/world3d/assets/model-material");
  const [skin, steel, glass] = [new MeshStandardMaterial({ transparent: true, depthWrite: false }), new MeshStandardMaterial(), new MeshStandardMaterial({ transparent: true, opacity: 0.3, depthWrite: false })];
  [skin, steel, glass].forEach(keepDepth);
  expect(skin).toMatchObject({ transparent: true, depthWrite: true, forceSinglePass: true, alphaTest: 0.02 });
  expect(steel).toMatchObject({ transparent: false, alphaTest: 0 });
  expect(glass).toMatchObject({ transparent: true, depthWrite: false, alphaTest: 0 });
});
