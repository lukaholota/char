import { Scene, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EffectRibbons } from "@/components/games/world3d/effects/effect-ribbons";
import type { EffectBase } from "@/components/games/world3d/effects/effect-stage";
import { openEffects } from "@/components/games/world3d/effects/open-effects";
import type { EffectCue } from "@/components/games/world3d/effects/effect-cue";
import { createSharedUniforms } from "@/components/games/world3d/world-material";
import { findPresentation } from "@/rules/world3d/spells/find-presentation";

const CHEST = new Vector3(0, 1.3, 0);
const WINDUP = findPresentation({ ruleset: "RULES_2014", spell: "eldritch-blast", damageType: null, hasVolume: false, hasFlight: true, isHidden: false, isHealing: false }).windupMs / 1000;

function openCast(palm: Vector3 | null) {
  const pen = new Proxy({}, { get: () => () => undefined, set: () => true });
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => pen }) });
  const draw = vi.spyOn(EffectRibbons.prototype, "draw").mockReturnValue(5);
  const move = vi.spyOn(EffectRibbons.prototype, "move");
  const caster = { key: "hero:1", yaw: 0, spot: new Vector3(), figure: { height: 1.8, findForwardHand: () => palm?.clone() ?? null } };
  const base = { quality: "high", isCalm: false, wake: vi.fn(), crew: { list: () => [caster], find: () => caster }, stage: { shared: createSharedUniforms(), scene: new Scene(), space: { findRayHit: () => null, listSurfaces: () => [] } } } as unknown as EffectBase;
  const effects = openEffects(base);
  effects.play({ ruleset: "RULES_2014", spell: "eldritch-blast", damageType: null, from: CHEST.clone(), to: new Vector3(0, 1.3, 8), volume: null, targets: [], seed: 3 } as unknown as EffectCue);
  const listFlights = () => draw.mock.calls.map(([ribbon]) => ribbon).filter(({ mode }) => mode !== "orb");
  return { effects, move, listFlights };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("мить, коли закляття зривається з руки", () => {
  it("летить із долоні там, де вона в мить дотику, а не на замаху", () => {
    const palm = new Vector3(0, 0.9, 0.2);
    const { effects, listFlights } = openCast(palm);
    effects.update(WINDUP / 2);
    expect(listFlights()).toEqual([]);
    palm.set(0.1, 1.5, 0.7);
    effects.update(WINDUP);
    expect(listFlights().length).toBeGreaterThan(0);
    expect(listFlights()[0].points[0].toArray()).toEqual([0.1, 1.5, 0.7]);
  });

  it("сяйво в долоні йде за нею весь замах", () => {
    const palm = new Vector3(0, 0.9, 0.2);
    const { effects, move } = openCast(palm);
    palm.set(0, 1.2, 0.5);
    effects.update(WINDUP / 2);
    expect(move.mock.calls).toEqual(["iA", "iB", "iC", "iD"].map((point) => [5, point, 0, 1.2, 0.5]));
  });

  it("скасований показ уже нічого не випускає", () => {
    const { effects, listFlights } = openCast(new Vector3(0, 1.4, 0.6));
    effects.clear();
    effects.update(1);
    expect(listFlights()).toEqual([]);
  });

  it("фігурка без рук випускає його перед грудьми", () => {
    const { listFlights } = openCast(null);
    expect(listFlights()[0].points[0].toArray()).toEqual([0, 1.3, 0.48]);
  });
});

describe("мить наслідку у хвилі", () => {
  const VOLUME = { shape: "cone", sizeFeet: 60, origin: [0, 1300, 0], yaw: 0, pitch: 0 };
  const playCone = (from: Vector3 | null, far: number) => {
    const { effects } = openCast(null);
    return effects.play({ ruleset: "RULES_2014", spell: "cone-of-cold", damageType: "COLD", from, to: new Vector3(0, 1.3, 0), volume: VOLUME, targets: [2, far].map((z) => ({ key: `t${z}`, feet: new Vector3(0, 0, z), height: 1.7, outcome: "hit" })), seed: 3 } as unknown as EffectCue).impact;
  };

  it("чекає найдальшу ціль, а не початок хвилі біля рук", () => {
    expect(playCone(CHEST.clone(), 14)).toBeGreaterThan(playCone(CHEST.clone(), 4) + 0.2);
  });

  it("невидимий заклинатель хвилі не показує, тож і чекати нема чого", () => {
    expect(playCone(null, 14)).toBe(playCone(null, 4));
  });
});
