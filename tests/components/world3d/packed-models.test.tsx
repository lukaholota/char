import { readFileSync } from "node:fs";
import { DoubleSide, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { drawWall } from "@/components/games/world3d/build-structures";
import { findPropDraw } from "@/components/games/world3d/draw-props";
import { createDice, MeshWriter, type PlacedModel } from "@/components/games/world3d/mesh-writer";
import { ModelBatches, packTint } from "@/components/games/world3d/model-batches";
import { findPackedModel, needModels } from "@/components/games/world3d/prop-models";
import { findTileMeters } from "@/components/games/world3d/surface-layers";
import { findWallSite, type WallSite } from "@/components/games/world3d/wall-site";
import { createShadowMaterials, createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";
import { EMPTY_RUNTIME, type WallNode } from "@/rules/world3d/nodes";
import type { PropModel } from "@/rules/world3d/props";

const PUBLIC_FILES = async (url: string) => new Response(new Uint8Array(readFileSync(`public${url.split("?")[0]}`)));
const drawProp = (model: PropModel) => {
  const writer = new MeshWriter();
  findPropDraw(model)(writer, createDice(1), null, "green");
  return writer;
};
const countFaces = (writer: MeshWriter) => writer.build().getAttribute("position").count;

const wall = (changes: Partial<WallNode> = {}): WallNode => ({ id: "a", kind: "wall", at: [0, 0, 0], yaw: 0, size: [6000, 3000, 500], material: "fieldstone", trim: "stone", openings: [], ...changes });
const side = wall({ id: "b", at: [2750, 0, 2750], yaw: 90, size: [6000, 3000, 500] });
const layStones = (node: WallNode, site: WallSite) => {
  const writer = new MeshWriter();
  drawWall(writer, node, EMPTY_RUNTIME, () => 0, site, new Map());
  return writer.models.map(({ model, place }) => ({ name: NAMES.find((name) => findPackedModel(name) === model)!, at: new Vector3().setFromMatrixPosition(place) }));
};
const NAMES = ["long-1", "long-2", "long-3", "short-1", "short-2", "short-3"].map((kind) => `fortress-quoin-${kind}`)
  .concat(["fortress-jamb-long", "fortress-jamb-short", "fortress-arch", "fortress-keystone", "fortress-sill", "fortress-coping-1", "fortress-coping-2", "fortress-merlon-1", "fortress-merlon-2", "fortress-plinth-1", "fortress-plinth-2"]);
const openSite: WallSite = { openSides: [1, -1], ivySides: [], ends: ["open", "open"], isBareTop: false };

afterEach(() => { vi.unstubAllGlobals(); });

describe("поки моделей немає", () => {
  it("предмет одразу має просту форму", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", async () => new Response(null, { status: 503 }));
    expect(countFaces(drawProp("chest"))).toBeGreaterThan(0);
  });
});

describe("готові моделі", () => {
  beforeAll(async () => {
    vi.stubGlobal("fetch", PUBLIC_FILES);
    await needModels(["chest", "chair", "table", ...NAMES]);
  });

  it("предмет кладе модель, а не вершини", () => {
    const writer = drawProp("chest");
    expect(writer.models).toHaveLength(1);
    expect(countFaces(writer)).toBe(0);
  });

  it("барва без фарби лишає камінь собою, а удвічі світліша — це корінь із двох", () => {
    expect(packTint(null, null)).toBe(64 * 65536 + 64 * 256 + 64);
    expect(packTint([2, 1, 1], [1, 1, 1])).toBe(91 * 65536 + 64 * 256 + 64);
  });

  const createBatches = (isLight = false) => {
    const shared = createSharedUniforms();
    return new ModelBatches({ solid: createWorldMaterial(shared, "solid"), terrain: createWorldMaterial(shared, "terrain"), shadows: createShadowMaterials(shared) }, isLight);
  };
  const place = (name: string, x: number): PlacedModel => ({ model: findPackedModel(name)!, place: new Matrix4().setPosition(x, 0, 0), part: 0, tint: null, moss: 0 });
  const listShown = ({ root }: ModelBatches) => root.children.filter((mesh): mesh is InstancedMesh => mesh instanceof InstancedMesh && mesh.visible && mesh.count > 0);

  it("однакові предмети малює одним викликом і прибирає разом із власником", () => {
    const batches = createBatches();
    batches.place("a", [place("chair", 0)], false);
    batches.place("b", [place("chair", 1)], false);
    batches.animate(0, new Vector3(0, 1, 1));
    expect(listShown(batches).map(({ count }) => count)).toEqual([2]);
    batches.remove("a");
    batches.animate(0, new Vector3(0, 1, 1));
    expect(listShown(batches).map(({ count }) => count)).toEqual([1]);
  });

  it("далека копія спрощується, а крок біля межі не перемикає її туди й назад", () => {
    const batches = createBatches();
    batches.place("a", [place("table", 0)], false);
    const faces = [2, 200, 2].map((far) => { batches.animate(0, new Vector3(0, 0, far)); return listShown(batches)[0].geometry.index!.count; });
    expect(faces[1]).toBeLessThan(faces[0]);
    expect(faces[2]).toBe(faces[0]);
  });

  it("кришка скрині відчиняється поступово й зупиняється", () => {
    const batches = createBatches();
    batches.place("a", [place("chest", 0)], false);
    batches.animate(0, new Vector3());
    batches.place("a", [place("chest", 0)], true);
    expect(batches.animate(0.05, new Vector3())).toBe(true);
    for (let step = 0; step < 200; step += 1) batches.animate(0.05, new Vector3());
    expect(batches.animate(0.05, new Vector3())).toBe(false);
  });
});

describe("кладка стіни", () => {
  beforeAll(async () => {
    vi.stubGlobal("fetch", PUBLIC_FILES);
    await needModels(["chest", "chair", "table", ...NAMES]);
  });
  const none = { covers: [], walls: [] };

  it("ріг двох стін спільний: камінь у ряду лежить лише від однієї", () => {
    const walls = [wall(), side];
    const [first, second] = walls.map((node) => findWallSite(node, 0, { covers: [], walls }));
    const corners = [first, second].map((site) => site.ends.find((end) => typeof end === "object"));
    expect(corners.map((end) => (typeof end === "object" ? end.turn : null)).sort()).toEqual([0, 1]);
  });

  it("стіна, що впирається посередині іншої, рогу не має", () => {
    const middle = wall({ id: "c", at: [0, 0, 1500], yaw: 90, size: [3000, 3000, 500] });
    expect(findWallSite(middle, 0, { covers: [], walls: [wall(), middle] }).ends).toContain("joined");
  });

  it("накривні камені лежать лише на голому верху", () => {
    const slab = { id: "s", kind: "slab", at: [0, 3100, 0], yaw: 0, size: [9000, 200, 9000], material: "plank" } as const;
    expect(findWallSite(wall(), 0, none).isBareTop).toBe(true);
    expect(findWallSite(wall(), 0, { covers: [slab as never], walls: [] }).isBareTop).toBe(false);
    const listCoping = (isBareTop: boolean) => layStones(wall(), { ...openSite, isBareTop }).filter(({ name }) => name.includes("coping"));
    expect(listCoping(false)).toEqual([]);
    expect(listCoping(true).length).toBeGreaterThan(4);
  });

  it("на розтягнутому камені малюнок лишається в масштабі", () => {
    const writer = new MeshWriter().use({ layer: "hewn" });
    writer.within(new Matrix4().makeScale(2, 1, 0.5), () => writer.place(findPackedModel("fortress-quoin-long-1")!));
    writer.bake();
    const stone = writer.build();
    const { position, uv, normal } = stone.attributes;
    const stretches: number[] = [];
    for (let start = 0; start < position.count; start += 3) {
      const end = start + 1;
      const [from, to] = [start, end].map((corner) => new Vector3().fromBufferAttribute(position, corner));
      const drawn = Math.hypot(uv.getX(end) - uv.getX(start), uv.getY(end) - uv.getY(start)) * findTileMeters("hewn");
      const isFlatFace = [0, 1, 2].some((axis) => Math.abs(normal.getComponent(start, axis)) > 0.9);
      if (isFlatFace && from.distanceTo(to) > 0.15) stretches.push(drawn / from.distanceTo(to));
    }
    expect(stretches.length).toBeGreaterThan(5);
    expect(Math.min(...stretches)).toBeGreaterThan(0.85);
    expect(Math.max(...stretches)).toBeLessThan(1.1);
  });

  it("у кімнаті мур без моху, надворі з мохом, і двері цього не міняють", () => {
    const door = { id: "door", kind: "door", at: 0, sill: 0, width: 1200, height: 2200 } as const;
    const node = wall({ openings: [door, { ...door, id: "window", kind: "window", at: 2000, sill: 900, height: 1000 }] });
    const roof = { id: "roof", kind: "roof", at: [0, 3000, 2500], yaw: 0, size: [7000, 2000, 6000], material: "shingle", shape: "gable" } as never;
    const site = findWallSite(node, 0, { covers: [roof], walls: [] });
    const readWall = (state: "open" | "closed") => {
      const writer = new MeshWriter(true);
      drawWall(writer, node, { ...EMPTY_RUNTIME, openings: { "a:door": state } }, () => 0, site, new Map());
      const { normal, meta } = writer.build().attributes;
      const listMoss = (axis: 0 | 2, facing: number) => Array.from({ length: meta.count }, (_, at) => at).filter((at) => normal.getComponent(at, axis) * facing > 0.95).map((at) => -meta.getW(at));
      return { room: listMoss(2, 1), yard: listMoss(2, -1), reveals: [...listMoss(0, 1), ...listMoss(0, -1)], copies: writer.models.map(({ moss, dry }) => [moss, dry]) };
    };
    const closed = readWall("closed");
    expect(Math.max(...closed.room)).toBeLessThan(0.01);
    expect(Math.max(...closed.reveals)).toBeLessThan(0.35);
    expect(Math.max(...closed.yard)).toBeGreaterThan(0.3);
    expect(readWall("open")).toEqual(closed);
  });

  it("підвіконня лежить вище за мур, а не в одній площині з ним", () => {
    const writer = new MeshWriter();
    drawWall(writer, wall({ openings: [{ id: "window", kind: "window", at: 0, sill: 900, width: 1000, height: 1200 }] }), EMPTY_RUNTIME, () => 1, openSite, new Map());
    const stones = new Mesh(writer.build(), new MeshBasicMaterial({ side: DoubleSide }));
    for (const z of [-0.2, 0, 0.2]) {
      const [hit] = new Raycaster(new Vector3(0.1, 1.2, z), new Vector3(0, -1, 0)).intersectObject(stones);
      expect(hit.point.y).toBeGreaterThan(0.905);
    }
  });

  it("цоколь не перегороджує дверей", () => {
    const door = { id: "door", kind: "door", at: 0, sill: 0, width: 1200, height: 2200 } as const;
    const plinth = layStones(wall({ openings: [door] }), { ...openSite, ivySides: [1] }).filter(({ name }) => name.includes("plinth"));
    expect(plinth.length).toBeGreaterThan(2);
    expect(plinth.every(({ at }) => Math.abs(at.x) > 0.8)).toBe(true);
  });
});
