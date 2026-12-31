import { describe, expect, it } from "vitest";
import { listDrawnEffects } from "@/components/games/lasting-effects/effects-canvas";
import { createLastingEffect } from "@/rules/lasting-effects";
import type { SceneDrawingView } from "@/rules/game-drawings";

const buildCircle = (id: number, more: Partial<SceneDrawingView> = {}): SceneDrawingView => ({ id, userId: 1, shape: "circle", isFilled: true, fillOpacity: 1, color: "#f97316", width: "bold", points: [{ x: 0.5, y: 0.5 }, { x: 0.56, y: 0.5 }], label: null, rotation: 0, sortOrder: 0, isHidden: false, widthScale: 1, effect: createLastingEffect("fire"), ...more });

describe("ефекти на полотні", () => {
  const drawings = [buildCircle(1), buildCircle(2), buildCircle(3, { effect: null })];
  const shown = listDrawnEffects(drawings, 1, []);

  it("бере лише малюнки з ефектом", () => expect(shown).toHaveLength(2));

  it("ті самі малюнки новими обʼєктами лишаються тими самими вогнями", () => {
    const next = listDrawnEffects(structuredClone(drawings), 1, shown);
    next.forEach((effect, index) => expect(effect).toBe(shown[index]));
  });

  it("готує наново лише змінений, а за інших пропорцій мапи — усі", () => {
    const next = listDrawnEffects([drawings[0], buildCircle(2, { color: "#38bdf8" })], 1, shown);
    expect(next[0]).toBe(shown[0]);
    expect(next[1].prepared).not.toBe(shown[1].prepared);
    expect(listDrawnEffects(drawings, 2, shown).some((effect) => shown.includes(effect))).toBe(false);
  });
});
