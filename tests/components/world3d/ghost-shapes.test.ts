import { Color, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import type { Ghost } from "@/components/games/world3d/effects/effect-ghosts";
import type { EffectShow, EffectStage } from "@/components/games/world3d/effects/effect-stage";
import { GHOST_FORMS, shapeGhosts } from "@/components/games/world3d/effects/ghost-shapes";
import { stageStep } from "@/components/games/world3d/effects/stage-steps";
import type { FigureStep } from "@/rules/world3d/spells/effect-steps";

const FLOOR = 0.2;
const HALF = 0.75;

function raise(form: FigureStep["form"], point: Vector3, size: number): Ghost[] {
  const ghosts = { raise: vi.fn((_: Ghost) => 0) };
  let seed = 0;
  const roll = () => (seed = (seed + 0.37) % 1);
  const stage = { ghosts, findFloor: (at: Vector3) => at.clone().setY(FLOOR) } as unknown as EffectStage;
  const colors = { core: new Color(), body: new Color(), edge: new Color(), dark: new Color() };
  const show = { startAt: 0, schedule: { impact: 200, flightAt: 100 }, center: point, origin: new Vector3(9, 0, 9), from: point, towards: new Vector3(0, 0, 1), marks: [], colors, roll, isCalm: false } as unknown as EffectShow;
  stageStep(stage, show, { kind: "figure", from: "impact", at: 0, lasts: 6000, place: "center", form, size });
  return ghosts.raise.mock.calls.map(([ghost]) => ghost);
}

describe("примарні речі", () => {
  it("кожна форма має власну сітку", () => {
    const { meta } = shapeGhosts().attributes;
    const parts = new Set(Array.from({ length: meta.count }, (_, index) => meta.getY(index)));
    expect([...parts].sort()).toEqual(GHOST_FORMS.map((_, index) => index));
  });

  it.each([
    { place: "куб на землі", center: FLOOR, foot: FLOOR },
    { place: "ціль у центрі куба", center: FLOOR + HALF, foot: FLOOR },
    { place: "куб у повітрі", center: 6, foot: 6 - HALF },
  ])("$place: від 10 до 14 кинджалів не вилітають за межі куба", ({ center, foot }) => {
    const daggers = raise("daggers", new Vector3(3, center, 4), 0.46);
    expect(daggers.length).toBeGreaterThanOrEqual(10);
    expect(daggers.length).toBeLessThanOrEqual(14);
    for (const { place, path: [radius, , , height] } of daggers) {
      expect(place[1]).toBeCloseTo(foot, 5);
      expect(radius).toBeLessThanOrEqual(HALF);
      expect(height).toBeGreaterThan(0);
      expect(height).toBeLessThan(HALF * 2);
    }
  });

  it("усі кинджали видно вже за 0,3 с після накладання", () => {
    raise("daggers", new Vector3(3, FLOOR, 4), 0.46).forEach(({ place }) => expect(place[3]).toBeLessThan(0.2 + 0.2));
  });

  it("бочка стоїть на землі, а кисть висить над нею", () => {
    expect(raise("barrel", new Vector3(3, 1, 4), 1)[0].place[1]).toBeCloseTo(FLOOR, 5);
    expect(raise("hand", new Vector3(3, 1, 4), 1)[0].place[1]).toBeGreaterThan(FLOOR + 0.8);
  });
});
