import { readFileSync } from "node:fs";
import { Box3, type BufferAttribute } from "three";
import { describe, expect, it, vi } from "vitest";
import { ContactShadows, findPropStain } from "@/components/games/world3d/contact-shadows";
import type { PackedModel } from "@/components/games/world3d/assets/model-pack";
import { findPropDraw } from "@/components/games/world3d/draw-props";
import { createDice, MeshWriter } from "@/components/games/world3d/mesh-writer";
import { findPropPrint, measurePrint, PROP_SPREAD_METERS, type PropPrint } from "@/components/games/world3d/prop-prints";
import { WorldStage } from "@/components/games/world3d/world-stage";
import type { WorldNode } from "@/rules/world3d/nodes";
import { WORLD_PROPS, type PropModel } from "@/rules/world3d/props";
import { buildWorldSpace } from "@/rules/world3d/space";
import { openWholePack } from "./open-packs";

const packed = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/components/games/world3d/prop-models", () => ({ findPackedModel: (name: string) => packed.get(name) ?? null }));
for (const home of ["decor", "structures"]) for (const pack of Object.keys(JSON.parse(readFileSync(`public/world3d/${home}/manifest.json`, "utf8")).packs))
  openWholePack(`public/world3d/${home}`, pack).forEach((model: PackedModel, name) => packed.set(name, model));

const MODELS = Object.keys(WORLD_PROPS) as PropModel[];
const space = buildWorldSpace([{ id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [12000, 300, 12000], material: "stone", holes: [] } as unknown as WorldNode]);
const buildProp = (model: string, yaw = 0) => ({ id: model, kind: "prop", model, at: [0, 0, 0], yaw, scale: 1 }) as unknown as WorldNode;
const findStain = (model: string, yaw = 0) => findPropStain(buildProp(model, yaw), space, () => 0);

function measureBody(model: PropModel) {
  const writer = new MeshWriter(true);
  findPropDraw(model)(writer, createDice(1), null, "green");
  const body = new Box3();
  if (writer.vertexCount) body.setFromBufferAttribute(writer.build().getAttribute("position") as BufferAttribute);
  writer.models.forEach(({ model: { levels }, place }) => body.union(new Box3().setFromBufferAttribute(levels[1].getAttribute("position") as BufferAttribute).applyMatrix4(place)));
  return body;
}

/// Тінь у точці моделі, метри: 1 — тіло торкається підлоги.
function readShade({ x, z, halfX, halfZ, shade }: PropPrint, atX: number, atZ: number) {
  const side = Math.sqrt(shade.length);
  const [column, row] = [[atX - x, halfX], [atZ - z, halfZ]].map(([at, half]) => Math.floor(((at / (half + PROP_SPREAD_METERS)) * 0.5 + 0.5) * side));
  return shade[row * side + column] / 255;
}

describe("слід речі на підлозі", () => {
  it.each(["stalactite", "dripstoneCurtain", "ruin-vault-edge", "hangingSign"])("%s висить, тож плями під ним немає", (model) => {
    expect(findStain(model)).toBeNull();
  });

  it("річ, піднята над підлогою, сліду не має, хоч би як звалася", () => {
    expect(packed.has("dripstoneCurtain")).toBe(true);
    expect(findPropPrint("dripstoneCurtain")).toBeNull();
  });

  it("жодна пляма не виходить за намальоване тіло", () => {
    const stained = MODELS.filter((model) => findStain(model));
    expect(stained.length).toBeGreaterThan(60);
    expect(stained.filter((model) => {
      const [{ x, z, halfX, halfZ }, { min, max }] = [findPropPrint(model)!, measureBody(model)];
      return Math.min(x - halfX - min.x, max.x - x - halfX, z - halfZ - min.z, max.z - z - halfZ) < -0.001;
    })).toEqual([]);
  });

  it("багаття лишає круг, віз — два колеса, рибна сушарня — стояки", () => {
    const [fire, cart, fish] = (["campfire", "cart", "fishRack"] as const).map((model) => findPropPrint(model)!);
    expect(readShade(fire, 0, 0)).toBeGreaterThan(0.5);
    expect(readShade(fire, fire.x + fire.halfX * 0.95, fire.z + fire.halfZ * 0.95)).toBeLessThan(0.3);
    expect(Math.min(readShade(cart, 0.76, 0.35), readShade(cart, -0.76, 0.35))).toBeGreaterThan(0.8);
    expect([readShade(cart, 0, 0.35), cart.z - cart.halfZ > -0.9]).toEqual([0, true]);
    expect(fish.shade.filter((shade) => shade > 0).length / fish.shade.length).toBeLessThan(0.5);
  });

  it("слід повертається разом із річчю", () => {
    const { x, z } = findPropPrint("cart")!;
    expect(Math.hypot(x, z)).toBeGreaterThan(0.1);
    const stain = findStain("cart", 90)!;
    expect([stain.x, stain.z]).toEqual([expect.closeTo(z, 4), expect.closeTo(-x, 4)]);
  });

  it("приїхала модель — пляма замінника стає плямою моделі", () => {
    const [model, shadows] = [packed.get("fishRack"), new ContactShadows({ value: null })];
    const readShape = () => [...shadows.mesh.geometry.getAttribute("shape").array.slice(0, 2)];
    packed.delete("fishRack");
    shadows.showProps([buildProp("fishRack")], space, () => 0);
    const standIn = readShape();
    packed.set("fishRack", model);
    WorldStage.prototype.refreshModels.call({ world: { refresh() {} }, lamps: { refreshShadows() {} }, contacts: shadows } as unknown as WorldStage);
    const { halfX, halfZ } = findPropPrint("fishRack")!;
    expect(readShape()).toEqual([expect.closeTo(halfX, 4), expect.closeTo(halfZ, 4)]);
    expect(readShape()).not.toEqual(standIn);
    shadows.dispose();
  });

  it("що вище частина над підлогою, то слабша її тінь", () => {
    const [low, high] = [0, PROP_SPREAD_METERS / 2].map((y) => Math.max(...measurePrint([0, y, 0])!.shade));
    expect([low, high / low]).toEqual([255, expect.closeTo(0.5, 1)]);
    expect(measurePrint([])).toBeNull();
  });
});
