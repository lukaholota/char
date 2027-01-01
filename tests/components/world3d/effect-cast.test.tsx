import { Group, Mesh, Scene, ShaderMaterial, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EffectClouds } from "@/components/games/world3d/effects/effect-clouds";
import { EffectFlash } from "@/components/games/world3d/effects/effect-flash";
import { EffectRibbons } from "@/components/games/world3d/effects/effect-ribbons";
import type { EffectBase } from "@/components/games/world3d/effects/effect-stage";
import { EffectWard } from "@/components/games/world3d/effects/effect-ward";
import { openEffects } from "@/components/games/world3d/effects/open-effects";
import { createSharedUniforms } from "@/components/games/world3d/world-material";
import { PRESENTED_SPELLS } from "@/rules/world3d/spells/spell-presentations";

const EDITIONS = ["RULES_2014", "RULES_2024"] as const;
const FRAME = 0.05;
const chestOf = (spot: Vector3) => spot.clone().setY(spot.y + 1.3);

beforeEach(() => {
  const pen = new Proxy({}, { get: () => () => undefined, set: () => true });
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => pen }) });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function openStage({ isCalm = false, quality = "high" } = {}) {
  const spot = new Vector3();
  const root = new Mesh();
  new Group().add(root);
  const caster = { key: "hero:1", yaw: 0, spot, figure: { height: 1.8, root, findForwardHand: () => null } };
  const scene = new Scene();
  const base = { quality, isCalm, wake: vi.fn(), crew: { list: () => [caster], find: () => caster, act: vi.fn() }, stage: { renderer: { compileAsync: async () => undefined }, shared: createSharedUniforms(), scene, space: { findRayHit: () => null, findWaterTop: () => null, listSurfaces: () => [] }, rig: { now: { yaw: 0, pitch: 0.7 }, camera: { position: new Vector3(0, 8, 12) } } } } as unknown as EffectBase;
  const effects = openEffects(base);
  const cast = (spell: string, ruleset: (typeof EDITIONS)[number] = "RULES_2014", to = chestOf(spot)) =>
    effects.play({ ruleset, spell, damageType: null, from: chestOf(spot), to, volume: null, seed: 3, targets: [{ key: caster.key, feet: spot.clone(), height: 1.8, outcome: null }] });
  const run = (seconds: number) => { for (let passed = 0; passed < seconds; passed += FRAME) effects.update(FRAME); };
  return { effects, scene, spot, cast, run };
}

describe("чаклування без кидка", () => {
  it.each(EDITIONS)("усі власні й загальні вигляди в %s стоять на заклиначі: без польоту й нечисел", (ruleset) => {
    const { cast, run } = openStage();
    const draw = vi.spyOn(EffectRibbons.prototype, "draw");
    for (const spell of [...PRESENTED_SPELLS, "charm-person", "mage-armor", "fly", "daylight", "unlisted-spell"]) {
      draw.mockClear();
      cast(spell, ruleset);
      run(1);
      const points = draw.mock.calls.flatMap(([ribbon]) => ribbon.points);
      expect(points.every((point) => Number.isFinite(point.x + point.y + point.z)), spell).toBe(true);
      expect(points.slice(0, 1).every((point) => Math.hypot(point.x, point.z) < 4), spell).toBe(true);
    }
  });

  it.each(["shield", "invisibility", "misty-step", "counterspell"])("%s без спалаху", (spell) => {
    const flash = vi.spyOn(EffectFlash.prototype, "add");
    const { cast, run } = openStage();
    cast(spell);
    run(2);
    expect(flash).not.toHaveBeenCalled();
  });

  it.each([true, false])("щит обіймає все тіло понад 1,2 с і не спалахує від удару, якого не було; спокійно: %s", (isCalm) => {
    const raise = vi.spyOn(EffectWard.prototype, "raise");
    const { cast, run } = openStage({ isCalm });
    cast("shield");
    run(0.5);
    const [facet] = raise.mock.calls[0];
    expect(facet.lasts).toBeGreaterThan(1.2 / 0.7);
    expect(facet.tall).toBeGreaterThan(0.8);
    expect(facet.hitAfter).toBeGreaterThan(facet.lasts);
  });

  it.each([true, false])("Туманний крок лишає слід, де герой зник, і один — де зʼявився; спокійно: %s", (isCalm) => {
    const add = vi.spyOn(EffectClouds.prototype, "show");
    const { cast, run, spot } = openStage({ isCalm });
    const listPlaces = () => add.mock.calls.map(([cloud]) => Math.round(cloud.at.x));
    cast("misty-step");
    run(0.6);
    expect(listPlaces()).toEqual([0]);
    spot.set(6, 0, 0);
    run(3);
    expect(listPlaces()).toEqual([0, 6]);
  });
});

describe("скасування", () => {
  it("забирає лише свій показ і ще не випущене з руки", () => {
    const draw = vi.spyOn(EffectRibbons.prototype, "draw");
    const erase = vi.spyOn(EffectRibbons.prototype, "erase");
    const { effects, cast, run } = openStage();
    const far = new Vector3(0, 1.3, 9);
    const [first, second] = [cast("eldritch-blast", "RULES_2014", far), cast("eldritch-blast", "RULES_2014", far)];
    const drawn = draw.mock.results.length;
    first.cancel();
    expect(erase).toHaveBeenCalledTimes(1);
    expect(effects.update(FRAME)).toBe(true);
    second.cancel();
    run(0.2);
    expect(draw.mock.results).toHaveLength(drawn);
  });
});

describe("зменшений рух", () => {
  const readFlow = (isCalm: boolean) => {
    const flows: string[] = [];
    openStage({ isCalm }).scene.traverse((mesh) => {
      const { material } = mesh as Mesh;
      if (material instanceof ShaderMaterial && material.defines?.FLOW !== undefined) flows.push(material.defines.FLOW);
    });
    return new Set(flows);
  };

  it("зупиняє клубочіння хмар і відбитків", () => {
    expect(readFlow(true)).toEqual(new Set(["0."]));
    expect(readFlow(false)).toEqual(new Set(["1."]));
  });
});
