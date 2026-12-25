import { describe, expect, it } from "vitest";
import { LEVEL_STAGES, measureSending, measureStage, MODEL_STAGES, type ModelStage } from "@/rules/world3d/assets/model-stages";

describe("поступ завантаження моделі", () => {
  it("передавання — перша половина смуги, порожній розмір не ламає ділення", () => {
    expect(measureSending(0, 200)).toEqual({ share: 0, label: "Передаємо файл" });
    expect(measureSending(200, 200).share).toBe(0.5);
    expect(measureSending(5, 0).share).toBe(0);
  });

  it("кроки обробки ведуть смугу лише вперед і не обіцяють кінця завчасно", () => {
    const shares = (Object.keys(MODEL_STAGES) as ModelStage[]).map((stage) => measureStage(stage).share);
    expect(shares[0]).toBe(0.5);
    expect(shares).toEqual([...shares].sort((left, right) => left - right));
    expect(new Set(shares).size).toBe(shares.length);
    expect(shares.at(-1)).toBeLessThan(1);
    expect(LEVEL_STAGES.map((stage) => measureStage(stage).label)).toEqual(["Готуємо вигляд зблизька", "Готуємо вигляд здалеку", "Готуємо найпростіший вигляд"]);
  });
});
