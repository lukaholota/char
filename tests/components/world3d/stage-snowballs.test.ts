import { Color, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import type { EffectShow, EffectStage } from "@/components/games/world3d/effects/effect-stage";
import { throwSnowballs } from "@/components/games/world3d/effects/stage-snowballs";
import { listSpots } from "@/components/games/world3d/effects/stage-spots";
import type { FlightStep } from "@/rules/world3d/spells/effect-steps";
import { react } from "@/rules/world3d/spells/presentation-parts";

const BALLS = 12;
const SWARM = { kind: "flight", balls: BALLS, width: 0.14, metersPerSecond: 12, tailMs: 2000 } as FlightStep;
const body = { key: "hero", yaw: 0, spot: new Vector3(4, 0, 0), figure: { height: 1.8 } };

function throwAt(outcomes: readonly ("hit" | "miss")[], isCalm = false) {
  const stage = {
    base: { crew: { act: vi.fn() } }, findActor: () => body, findFloor: (at: Vector3) => at.clone().setY(0), wait: vi.fn(), follow: vi.fn(),
    props: { place: vi.fn(() => ({ move: vi.fn() })) }, sparks: { throw: vi.fn() }, washes: { show: vi.fn() }, flash: { openReach: null },
  };
  const color = new Color("#ffffff");
  const show = {
    from: new Vector3(0, 1.3, 0), center: new Vector3(4, 0, 0), origin: new Vector3(), volume: { sizeFeet: 5 }, roll: () => 0.5, isCalm, colors: { core: color, edge: color },
    startAt: 0, schedule: { impact: 700, flightAt: 200 }, marks: outcomes.map((outcome) => ({ target: { outcome }, point: body.spot, impactAt: 0.7 })),
  } as unknown as EffectShow;
  throwSnowballs(stage as unknown as EffectStage, show, SWARM, 0.2, 0.7);
  return { lumps: stage.props.place.mock.calls.length, powder: stage.sparks.throw.mock.calls.length, ground: stage.washes.show.mock.calls.length };
}

describe("рій сніжок", () => {
  it("частина грудок влучає в тіла, решта розбивається об землю", () => {
    expect(throwAt(["hit"]).ground).toBeGreaterThan(0);
    expect(throwAt(["hit"]).ground).toBeLessThan(BALLS);
    expect(throwAt([]).ground).toBe(BALLS);
  });

  it("у спокійному режимі нічого не летить, а сніг на тілах і землі лишається", () => {
    const calm = throwAt(["hit"], true);
    expect(calm.powder).toBe(0);
    expect(calm.lumps).toBeGreaterThan(0);
    expect(calm.lumps).toBe(throwAt(["hit"]).lumps - BALLS);
  });
});

describe("місце кроку", () => {
  const listFor = (outcome: "hit" | "miss") => listSpots({ marks: [{ target: { outcome }, point: body.spot, impactAt: 1 }], origin: body.spot, startAt: 0, schedule: { impact: 0 } } as unknown as EffectShow, { ...react("shake", 0.3, 400), place: "source", when: "hit" });

  it("крок заклинача з умовою влучання мовчить, коли всі промахнулися", () => {
    expect(listFor("hit")).toHaveLength(1);
    expect(listFor("miss")).toHaveLength(0);
  });
});
