import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { findPropDraw } from "@/components/games/world3d/draw-props";
import { isPropDyed } from "@/components/games/world3d/editor/panels/palettes";
import { createDice, MeshWriter, type Tint } from "@/components/games/world3d/mesh-writer";
import { packTint } from "@/components/games/world3d/model-batches";
import { needModels, openPropModels } from "@/components/games/world3d/prop-models";
import { WORLD_PROPS, type PropModel } from "@/rules/world3d/props";

const MODELS = Object.keys(WORLD_PROPS) as PropModel[];

beforeAll(async () => {
  vi.stubGlobal("fetch", async (url: string) => new Response(new Uint8Array(readFileSync(`public${url.split("?")[0]}`))));
  /// Дрібне начиння їде лише після першого показаного кадру.
  const packs = openPropModels({ stage: { refreshModels() {}, quality: "medium" }, wake() {}, hud: { getState: () => ({ phase: "ready" }) } } as never);
  packs.update?.(0);
  packs.update?.(0);
  await needModels(MODELS);
  /// Пізні пакети (мішки, двір) їдуть другою пачкою.
  await needModels(MODELS);
});
afterAll(() => { vi.unstubAllGlobals(); });

function readColors(model: PropModel, tint: Tint | null) {
  const writer = new MeshWriter();
  findPropDraw(model)(writer, createDice(1), tint, "green");
  const drawn = writer.build().getAttribute("color");
  return JSON.stringify([drawn ? Array.from(drawn.array) : [], writer.models.map(({ model: { dye }, tint: own }) => packTint(own, dye))]);
}

it("колір пропонуємо лише тим предметам, які він справді змінює", () => {
  const changed = MODELS.filter((model) => readColors(model, null) !== readColors(model, [0.02, 0.6, 0.9]));
  expect(MODELS.filter(isPropDyed)).toEqual(changed);
  expect(changed.length).toBeGreaterThan(3);
});
