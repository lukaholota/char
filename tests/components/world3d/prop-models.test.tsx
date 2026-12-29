import { readFileSync } from "node:fs";
import { Box3, InstancedMesh, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_RUNTIME, type PropNode, type WorldNode } from "@/rules/world3d/nodes";
import { findPropSize } from "@/rules/world3d/prop-size";
import type { PropModel } from "@/rules/world3d/props";
import { buildNodeSolids } from "@/rules/world3d/solids";

const place = (...models: PropModel[]): WorldNode[] => models.map((model, index) => ({ id: `${model}${index}`, kind: "prop", at: [index * 3000, 0, 0], yaw: 0, model, scale: 1 }));
const isPack = (url: string) => url.endsWith(".bin");

/// Модулі тримають пакети між входами, тож кожен тест бере їх свіжими.
async function openRoom() {
  vi.resetModules();
  const [{ openPropModels, needModels, findPackedModel }, { WorldMesh }, material] = await Promise.all([
    import("@/components/games/world3d/prop-models"), import("@/components/games/world3d/world-mesh"), import("@/components/games/world3d/world-material"),
  ]);
  const shared = material.createSharedUniforms();
  const world = new WorldMesh({ solid: material.createWorldMaterial(shared, "solid"), terrain: material.createWorldMaterial(shared, "terrain"), shadows: material.createShadowMaterials(shared) });
  const wake = vi.fn();
  const session = { phase: "warming" };
  const open = (quality: "high" | "light" = "light") => {
    const extension = openPropModels({ stage: { quality, refreshModels: () => world.refresh() } as never, wake, hud: { getState: () => session } as never });
    wake.mockClear();
    return extension;
  };
  const show = (nodes: WorldNode[]) => world.show(nodes, EMPTY_RUNTIME);
  return { open, show, wake, session, needModels, findPackedModel, world };
}

describe("моделі за потребою", () => {
  const asked: string[] = [];
  const broken = new Set<string>();
  const listPacks = () => asked.filter(isPack).map((url) => url.split("/").pop());

  beforeEach(() => {
    asked.length = 0;
    broken.clear();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", async (address: string) => {
      const url = address.split("?")[0];
      asked.push(url);
      if ([...broken].some((part) => url.includes(part))) return new Response(null, { status: 503 });
      return new Response(new Uint8Array(readFileSync(`public${url}`)));
    });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it("сцена зі столом просить лише меблі, а доставлений саркофаг — ще й підземелля", async () => {
    const room = await openRoom();
    room.show(place("table"));
    room.open();
    await room.needModels([]);
    expect(listPacks()).toEqual(["furniture.bin"]);
    room.show(place("table", "chair", "sarcophagus"));
    await room.needModels([]);
    expect(listPacks()).toEqual(["furniture.bin", "dungeon.bin"]);
    expect(room.findPackedModel("sarcophagus")).not.toBeNull();
  });

  it.each(["roundTable", "bench", "stool", "sack", "sackPile"] as const)("%s, розставлений ще до моделі, видно відразу, а пакет його лише уточнює", async (model) => {
    const room = await openRoom();
    const [{ findPropDraw }, { createDice, MeshWriter }] = await Promise.all([import("@/components/games/world3d/draw-props"), import("@/components/games/world3d/mesh-writer")]);
    const countPoints = () => {
      const writer = new MeshWriter();
      findPropDraw(model)(writer, createDice(7), null, "green");
      writer.bake();
      return writer.build().getAttribute("position").count;
    };
    const early = countPoints();
    expect(early).toBeGreaterThan(0);
    room.show(place(model));
    room.open();
    await room.needModels([]);
    expect(room.findPackedModel(model)).not.toBeNull();
    expect(countPoints()).toBeGreaterThan(early);
  });

  it("сцену, складену з тими самими моделями, відкриття не перемальовує, а пізніший пакет — перемальовує", async () => {
    const room = await openRoom();
    const { openPropModels, countArrivals } = await import("@/components/games/world3d/prop-models");
    const refreshModels = vi.fn();
    const open = (seenArrivals: number) => openPropModels({ stage: { quality: "light", refreshModels, seenArrivals } as never, wake: vi.fn(), hud: { getState: () => room.session } as never });
    const early = countArrivals();
    room.show(place("table"));
    await room.needModels([]);
    open(countArrivals());
    expect(refreshModels).not.toHaveBeenCalled();
    open(early);
    expect(refreshModels).toHaveBeenCalledOnce();
    room.show(place("table", "sarcophagus"));
    await room.needModels([]);
    expect(refreshModels).toHaveBeenCalledTimes(3);
  });

  it("начиння кімнат їде лише після першого керованого кадру й решти не затримує", async () => {
    const room = await openRoom();
    room.show(place("table", "hide"));
    const extension = room.open();
    await room.needModels([]);
    expect(room.wake).toHaveBeenCalledTimes(1);
    expect(extension.update!(0)).toBe(false);
    room.session.phase = "ready";
    expect(extension.update!(0)).toBe(true);
    await room.needModels([]);
    expect(listPacks()).toEqual(["furniture.bin"]);
    expect(extension.update!(0)).toBe(false);
    await room.needModels([]);
    expect(listPacks()).toEqual(["furniture.bin", "hall.bin"]);
    expect(room.findPackedModel("hide")).not.toBeNull();
  });

  it.each(["wallShield", "wallTrophy", "lanternHook"] as const)("пак прикрас стін їде лише до сцени, де є %s, і його збій не спиняє решти", async (model) => {
    const room = await openRoom();
    broken.add("wall");
    room.show(place("table", "hide"));
    const extension = room.open();
    await room.needModels([]);
    room.session.phase = "ready";
    for (let frame = 0; frame < 2; frame += 1) {
      extension.update!(0);
      await room.needModels([]);
    }
    expect(listPacks()).toEqual(["furniture.bin", "hall.bin"]);
    room.show(place("table", model));
    await room.needModels([model]);
    expect(listPacks()).toContain("wall.bin");
    expect(room.findPackedModel(model)).toBeNull();
    expect(room.findPackedModel("table")).not.toBeNull();
    broken.clear();
  });

  it.each(["rowboat", "openSack", "grainSack", "coalSack", "safe"] as const)("%s до приходу пізнього пака видно простою заміною справжнього розміру, а прохід і зір від пака не залежать", async (model) => {
    const room = await openRoom();
    const thing: WorldNode[] = [{ id: "thing", kind: "prop", at: [0, 0, 0], yaw: 90, model, scale: 1.2, stretch: [1.3, 0.8] }];
    const [width, height, depth] = findPropSize(thing[0] as PropNode).map((side) => side / 1000);
    const readSize = () => {
      room.world.animate(0, 0, new Vector3(0, 1, 1));
      room.world.root.updateMatrixWorld(true);
      return new Box3().setFromObject(room.world.root, true).getSize(new Vector3());
    };
    const rules = buildNodeSolids(thing[0], EMPTY_RUNTIME);
    room.show([...place("table").map((node) => ({ ...node, at: [0, 0, 0] as [number, number, number] })), ...thing]);
    const extension = room.open();
    await room.needModels([]);
    expect(listPacks()).toEqual(["furniture.bin"]);
    expect(room.findPackedModel(model)).toBeNull();
    room.show(thing);
    const early = readSize();
    expect([early.x / depth, early.y / height, early.z / width]).toEqual([expect.closeTo(1, 1), expect.closeTo(1, 1), expect.closeTo(1, 1)]);
    room.session.phase = "ready";
    for (let frame = 0; frame < 2; frame += 1) {
      extension.update!(0);
      await room.needModels([]);
    }
    expect(listPacks()).toEqual(["furniture.bin", "cargo.bin"]);
    room.show(thing);
    const late = readSize();
    expect([late.x / early.x, late.y / early.y, late.z / early.z]).toEqual([expect.closeTo(1, 1), expect.closeTo(1, 1), expect.closeTo(1, 1)]);
    expect(buildNodeSolids(thing[0], EMPTY_RUNTIME)).toEqual(rules);
  });

  it("пак двору їде лише до сцени з його речами", async () => {
    const room = await openRoom();
    room.show(place("table", "fence", "firewood"));
    const extension = room.open();
    await room.needModels([]);
    room.session.phase = "ready";
    for (let frame = 0; frame < 2; frame += 1) {
      extension.update!(0);
      await room.needModels([]);
    }
    expect(listPacks()).toEqual(["furniture.bin"]);
    room.show(place("table", "woodshed", "gardenBed"));
    await room.needModels(["woodshed", "gardenBed"]);
    expect(listPacks()).toEqual(["furniture.bin", "yard.bin"]);
    expect(room.findPackedModel("woodshed")).not.toBeNull();
  });

  it("намальоване кодом не вантажить жодного пакета", async () => {
    const room = await openRoom();
    room.show(place("oak", "rug"));
    room.open();
    await room.needModels([]);
    expect(listPacks()).toEqual([]);
  });

  it("кілька пакетів — одна перемальовка, і жоден не їде двічі", async () => {
    const room = await openRoom();
    room.open();
    room.show(place("table", "barrel", "sarcophagus"));
    await Promise.all([room.needModels(["table"]), room.needModels(["altar", "table"])]);
    expect(room.wake).toHaveBeenCalledTimes(1);
    room.show(place("table", "barrel", "sarcophagus", "altar"));
    await room.needModels(["table", "altar"]);
    expect(listPacks().sort()).toEqual(["dungeon.bin", "furniture.bin", "storage.bin", "temple.bin"]);
    expect(asked.filter((url) => url.endsWith("manifest.json"))).toHaveLength(2);
  });

  it("пакет, що не приїхав, решті не заважає й пробується знову сам", async () => {
    const room = await openRoom();
    broken.add("dungeon");
    room.open();
    room.show(place("table", "sarcophagus"));
    await room.needModels([]);
    expect(room.findPackedModel("table")).not.toBeNull();
    expect(room.findPackedModel("sarcophagus")).toBeNull();
    broken.clear();
    room.wake.mockClear();
    await vi.advanceTimersByTimeAsync(2000);
    await vi.waitFor(() => expect(room.findPackedModel("sarcophagus")).not.toBeNull());
    expect(room.wake).toHaveBeenCalledTimes(1);
    expect(listPacks()).toEqual(["furniture.bin", "dungeon.bin", "dungeon.bin"]);
  });

  const countDrawnFaces = ({ world }: Awaited<ReturnType<typeof openRoom>>) => {
    world.animate(0, 0, new Vector3(0, 1, 1));
    let faces = 0;
    world.root.traverseVisible((mesh) => { if (mesh instanceof InstancedMesh && mesh.geometry.index) faces += (mesh.count * mesh.geometry.index.count) / 3; });
    return faces;
  };
  const [, { triangles: [NEAR_FACES, MIDDLE_FACES] }] = Object.entries(JSON.parse(readFileSync("public/world3d/decor/manifest.json", "utf8")).packs.furniture.models as Record<string, { triangles: number[] }>).find(([name]) => name === "table")!;

  it("Економний докладних сіток не просить, а перехід на Високий довозить їх без порожнього місця", async () => {
    const room = await openRoom();
    room.show(place("table"));
    const light = room.open("light");
    await room.needModels([]);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(listPacks()).toEqual(["furniture.bin"]);
    expect(countDrawnFaces(room)).toBe(MIDDLE_FACES);

    light.dispose();
    room.open("high");
    expect(countDrawnFaces(room)).toBe(MIDDLE_FACES);
    await vi.waitFor(() => expect(room.wake).toHaveBeenCalledTimes(1));
    expect(listPacks()).toEqual(["furniture.bin", "furniture-near.bin"]);
    expect(countDrawnFaces(room)).toBe(NEAR_FACES);
  });

  it("докладна сітка, що не приїхала, лишає середню й пробується знову сама", async () => {
    const room = await openRoom();
    broken.add("-near");
    room.show(place("table"));
    room.open("high");
    await room.needModels([]);
    await vi.waitFor(() => expect(console.warn).toHaveBeenCalled());
    expect(countDrawnFaces(room)).toBe(MIDDLE_FACES);
    broken.clear();
    await vi.advanceTimersByTimeAsync(4000);
    await vi.waitFor(() => expect(countDrawnFaces(room)).toBe(NEAR_FACES));
    await vi.advanceTimersByTimeAsync(300_000);
    expect(listPacks()).toEqual(["furniture.bin", "furniture-near.bin", "furniture-near.bin"]);
  });

  it("без описів пакетів світ відкривається, а після виходу ніхто їх не смикає", async () => {
    const room = await openRoom();
    broken.add("manifest");
    room.show(place("table"));
    const extension = room.open();
    await room.needModels([]);
    expect(room.findPackedModel("table")).toBeNull();
    extension.dispose();
    const before = asked.length;
    await vi.advanceTimersByTimeAsync(300_000);
    expect(asked).toHaveLength(before);
    broken.clear();
    room.open();
    await room.needModels([]);
    expect(room.findPackedModel("table")).not.toBeNull();
  });
});
