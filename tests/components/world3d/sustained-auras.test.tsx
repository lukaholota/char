import { describe, expect, it, vi } from "vitest";
import { Data3DTexture, Vector3 } from "three";
import type { EffectBase } from "@/components/games/world3d/effects/effect-stage";
import { SceneDepth } from "@/components/games/world3d/effects/scene-depth";
import { SustainedAuras } from "@/components/games/world3d/effects/sustained-auras";
import type { Ruleset } from "@/rules/types";

const RULESET: Ruleset = "RULES_2014";
const wish = (key: string, spell = "crusaders-mantle") => ({ key, spell, ruleset: RULESET });
const noDelay = () => 0;

function openAuras({ quality = "high" as EffectBase["quality"], isCalm = false } = {}) {
  const actors = new Map(["hero:1", "hero:2", "hero:3"].map((key, index) => [key, { key, spot: new Vector3(index * 20, 0, 0), figure: { height: 1.8 } }]));
  const findRayHit = vi.fn(() => null);
  const base = { quality, isCalm, wake: vi.fn(), crew: { find: (key: string) => actors.get(key) ?? null }, stage: { shared: {}, space: { findRayHit, findWaterTop: () => null } } } as unknown as EffectBase;
  const auras = new SustainedAuras(base, new SceneDepth(), new Data3DTexture());
  const listWashes = () => auras.meshes.filter((mesh) => mesh.visible && mesh.material.uniforms.uHold);
  const readHold = () => listWashes().map((mesh) => mesh.material.uniforms.uHold.value as number);
  return { auras, actors, listWashes, readHold, findRayHit };
}

describe("аура, що триває", () => {
  it("при вході посеред бою одразу стоїть, а нова підіймається", () => {
    const { auras, readHold } = openAuras();
    auras.sustain([wish("hero:1")], noDelay);
    expect(readHold()).toEqual([1]);
    auras.sustain([wish("hero:1"), wish("hero:2")], noDelay);
    expect(readHold()).toEqual([1, 0]);
    auras.update(0.35);
    expect(readHold()[1]).toBeCloseTo(0.5);
    auras.update(1);
    expect(readHold()).toEqual([1, 1]);
  });

  it("той самий перелік не блимає й нічого не міряє наново", () => {
    const { auras, readHold, findRayHit } = openAuras();
    auras.sustain([wish("hero:1")], noDelay);
    auras.update(0.1);
    const measured = findRayHit.mock.calls.length;
    auras.sustain([wish("hero:1")], noDelay);
    expect(auras.update(0.1)).toBe(false);
    expect(readHold()).toEqual([1]);
    expect(findRayHit.mock.calls.length).toBe(measured);
  });

  it("іде за фігурою й міряє стіни там, де вона спинилася", () => {
    const { auras, actors, listWashes, findRayHit } = openAuras();
    auras.sustain([wish("hero:1")], noDelay);
    auras.update(0.1);
    const measured = findRayHit.mock.calls.length;
    actors.get("hero:1")!.spot.set(3, 0, 1);
    expect(auras.update(0.1)).toBe(true);
    expect(listWashes()[0].position.toArray()).toEqual([3, expect.any(Number), 1]);
    expect(findRayHit.mock.calls.length).toBeGreaterThan(measured);
  });

  it("спадає, коли стан минув, і зникає разом із фігурою", () => {
    const { auras, actors, readHold } = openAuras();
    auras.sustain([wish("hero:1"), wish("hero:2")], noDelay);
    auras.sustain([wish("hero:2")], noDelay);
    auras.update(0.6);
    expect(readHold()[0]).toBeCloseTo(0.5);
    actors.delete("hero:2");
    auras.update(0.7);
    expect(auras.isShown).toBe(false);
    expect(auras.meshes.some(({ visible }) => visible)).toBe(false);
  });

  it("після очищення сцени вертається стоячи, а не наново", () => {
    const { auras, readHold } = openAuras();
    const wanted = [wish("hero:1")];
    auras.sustain(wanted, noDelay);
    auras.clear();
    expect(auras.isShown).toBe(false);
    auras.sustain(wanted, noDelay);
    expect(readHold()).toEqual([1]);
  });

  it("чекає, доки догорить власний показ закляття", () => {
    const { auras, readHold } = openAuras();
    auras.sustain([], noDelay);
    auras.sustain([wish("hero:1")], () => 2);
    auras.update(1);
    expect(readHold()).toEqual([0]);
    auras.update(1.5);
    expect(readHold()[0]).toBeGreaterThan(0.5);
  });

  it("на слабкому пристрої лишає дві й не вимагає кадрів заради духів", () => {
    const { auras, readHold } = openAuras({ quality: "light" });
    auras.sustain([wish("hero:1"), wish("hero:2"), wish("hero:3", "spirit-guardians")], noDelay);
    expect(readHold()).toHaveLength(2);
    expect(auras.has("hero:3", "spirit-guardians")).toBe(true);
    auras.update(0.1);
    expect(auras.update(0.1)).toBe(false);
  });
});
