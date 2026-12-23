import { describe, expect, it } from "vitest";
import type { ShadowScene } from "@/rules/object-shadow";
import { findTokenShadow } from "@/rules/token-shadow";

const scene: ShadowScene = { lighting: "bright", frame: { aspect: 1, grid: { columns: 20, offsetX: 0, offsetY: 0, isVisible: true, opacity: 0.4 } }, aspect: 1, lights: [] };
const shadowAt = (elevationFeet: number, lighting: ShadowScene["lighting"] = "bright") => findTokenShadow({ at: { x: 0.5, y: 0.5 }, widthShare: 0.05, cells: 1, elevationFeet }, { ...scene, lighting });
const findReach = (elevationFeet: number) => Math.hypot(shadowAt(elevationFeet)!.offset.x, shadowAt(elevationFeet)!.offset.y);

describe("тінь токена", () => {
  it("на землі тінь лежить під токеном", () => {
    expect(shadowAt(0)).toMatchObject({ offset: { x: 0, y: 0 } });
    expect(shadowAt(0)!.opacity).toBeGreaterThan(0);
  });

  it("що вище, то далі, мʼякша й блідіша, але не далі межі", () => {
    expect(findReach(30)).toBeGreaterThan(findReach(10));
    expect(findReach(1000)).toBeCloseTo(3);
    expect(shadowAt(1000)!.blur).toBeGreaterThan(shadowAt(0)!.blur);
    expect(shadowAt(1000)!.opacity).toBeLessThan(shadowAt(0)!.opacity);
  });

  it("немає тіні з ями, під водою і в темряві", () => {
    expect(shadowAt(-5)).toBeNull();
    expect(shadowAt(30, "dark")).toBeNull();
  });
});
