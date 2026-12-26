import { Mesh, Scene, Vector3, type Object3D, type ShaderMaterial } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { EffectCue } from "@/components/games/world3d/effects/effect-cue";
import { EffectStage, type EffectBase } from "@/components/games/world3d/effects/effect-stage";
import { openEffects } from "@/components/games/world3d/effects/open-effects";
import { createSharedUniforms } from "@/components/games/world3d/world-material";

const FIRE = { ruleset: "RULES_2014", spell: "fire-bolt", damageType: "FIRE", from: new Vector3(0, 1.3, 0), to: new Vector3(0, 1.3, 8), volume: null, targets: [], seed: 3 } as unknown as EffectCue;

beforeEach(() => {
  const pen = new Proxy({}, { get: () => () => undefined, set: () => true });
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => pen }) });
});
afterEach(() => vi.unstubAllGlobals());

function openWorld() {
  const scene = new Scene();
  const base = { quality: "high", isCalm: false, wake: vi.fn(), crew: { list: () => [], find: () => null }, stage: { shared: createSharedUniforms(), scene, space: { findRayHit: () => null, listSurfaces: () => [], findWaterTop: () => null } } } as unknown as EffectBase;
  const effects = openEffects(base);
  const listShown = () => scene.children.filter((part): part is Mesh => part instanceof Mesh && part.visible);
  /// Три спершу складає перелік видимого, потім малює його й кличе onAfterRender кожного меша.
  const drawShown = () => {
    const drawn = listShown().filter(({ layers }) => layers.mask !== 0);
    drawn.forEach((mesh) => (mesh.onAfterRender as (this: Object3D) => void).call(mesh));
    return drawn;
  };
  const drawFrame = () => { effects.update(0.016); return drawShown(); };
  return { base, scene, effects, listShown, drawShown, drawFrame };
}

it("за кадр гріється одна програма, хмара остання, знімок глибини видно в кожному, а після прогріву сховано все", () => {
  const { effects, listShown, drawFrame } = openWorld();
  expect(listShown()).toEqual([]);
  effects.update(0.016);
  const waiting = listShown();
  effects.update(0.016);
  expect(listShown()).toEqual(waiting);
  const seen = new Map<Mesh, number>();
  let [frames, last] = [0, null as Mesh | null];
  for (let drawn = drawFrame(); drawn.length; drawn = drawFrame(), frames += 1) {
    expect(frames).toBeLessThan(40);
    expect(drawn).toHaveLength(2);
    drawn.forEach((mesh) => seen.set(mesh, (seen.get(mesh) ?? 0) + 1));
    last = drawn.find((mesh) => seen.get(mesh) === 1) ?? null;
  }
  const [depth, ...programs] = [...seen].sort(([, left], [, right]) => right - left);
  expect([depth[1], programs.length]).toEqual([frames, frames]);
  expect(programs.length).toBeGreaterThan(8);
  expect((last!.material as ShaderMaterial).defines).toHaveProperty("STEPS");
  expect(effects.update(0.016)).toBe(false);
});

it("готовий лише після останньої програми, і світ не засинає, доки про себе не нагадають зони", () => {
  const { effects, drawShown } = openWorld();
  let frames = 0;
  for (; !effects.isReady() && frames < 40; frames += 1) {
    expect(effects.update(0.016)).toBe(true);
    drawShown();
  }
  expect(frames).toBeGreaterThan(8);
  expect([effects.isReady(), effects.update(0.016)]).toEqual([true, false]);
});

it("закляття посеред прогріву лишається видимим, а прогрів доходить кінця після нього", () => {
  const other = openWorld();
  other.effects.play(FIRE);
  const used = other.listShown().map((mesh) => other.scene.children.indexOf(mesh));
  const { scene, effects, listShown, drawFrame } = openWorld();
  const isWarmingSpell = () => listShown().some((mesh) => mesh !== scene.children[used[0]] && used.includes(scene.children.indexOf(mesh)));
  for (effects.update(0.016); !isWarmingSpell(); effects.update(0.016)) expect(drawFrame()).not.toEqual([]);
  const { end } = effects.play(FIRE);
  const spell = listShown();
  expect(spell.length).toBeGreaterThan(1);
  const seen = new Set(drawFrame());
  expect(listShown()).toEqual(expect.arrayContaining(spell));
  effects.update(end + 1);
  for (let frame = 0; frame < 40; frame += 1) drawFrame().forEach((mesh) => seen.add(mesh));
  expect([listShown(), effects.update(0.016)]).toEqual([[], false]);
});

it("слідів у показу кілька, а програма в них одна: доки малюється хмара, не видно жодного", () => {
  const { base, drawShown } = openWorld();
  const stage = new EffectStage(base);
  const washes: Mesh[] = stage.washes.meshes.slice(0, 3);
  stage.clock.keepUntil(5);
  stage.stageShow(() => [...washes, stage.clouds.meshes[0]].forEach((mesh) => { mesh.visible = true; }));
  stage.flush();
  const listDrawnWashes = () => drawShown().filter((mesh) => washes.includes(mesh));
  expect(listDrawnWashes()).toEqual([]);
  stage.update(0.016);
  expect(listDrawnWashes()).toHaveLength(3);
});

it("показ, що почався в кадрі прогріву чужої хмари, її вже не малює", () => {
  const { base, drawShown } = openWorld();
  const stage = new EffectStage(base);
  const [cloud] = stage.clouds.meshes;
  for (let frame = 0; frame < 40 && !cloud.visible; frame += 1) {
    drawShown();
    stage.update(0.016);
  }
  expect(cloud.visible).toBe(true);
  stage.stageShow(() => { stage.washes.meshes[0].visible = true; });
  expect(drawShown()).not.toContain(cloud);
});

it("закляття, що випередило прогрів, малює свої програми по одній за кадр, а чужих не чіпає", () => {
  const { scene, effects, listShown, drawFrame } = openWorld();
  const { end } = effects.play(FIRE);
  const depth = scene.children.find((part) => part instanceof Mesh && part.visible)!;
  const own = new Set(listShown());
  const drawn = new Set<Mesh>();
  for (let frame = 0; frame < 30; frame += 1) {
    const fresh = drawFrame().filter((mesh) => mesh !== depth && !drawn.has(mesh));
    expect(fresh.length).toBeLessThan(2);
    fresh.forEach((mesh) => drawn.add(mesh));
    listShown().forEach((mesh) => own.add(mesh));
  }
  own.delete(depth as Mesh);
  expect(own.size).toBeGreaterThan(1);
  expect(drawn).toEqual(own);
  effects.update(end + 1);
  expect(listShown()).toEqual([]);
  for (let frame = 0; frame < 40; frame += 1) drawFrame().forEach((mesh) => drawn.add(mesh));
  expect([drawn.size > own.size, effects.update(0.016)]).toEqual([true, false]);
});
