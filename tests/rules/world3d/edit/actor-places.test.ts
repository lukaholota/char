import { expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { describeHomeless, planActorPlaces, type SettlingActor } from "@/rules/world3d/edit/actor-places";
import type { WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";
import { buildTestSlab, buildTestWall } from "./helpers";

const FLOOR = buildTestSlab("floor");
const actor = (id: string, at: Vec3Mm, patch: Partial<SettlingActor> = {}): SettlingActor => ({ id, name: id, at, size: "MEDIUM", mode: "walk", ...patch });
const plan = (nodes: WorldNode[], ...actors: SettlingActor[]) => ({ ...planActorPlaces(buildWorldSpace(nodes), actors), space: buildWorldSpace(nodes) });
const names = (actors: readonly SettlingActor[]) => actors.map(({ name }) => name);

it("стіна на героях: обох відсунуто поруч, на різні вільні місця", () => {
  const { places, blocked, homeless, space } = plan([FLOOR, buildTestWall("wall")], actor("Арвен", [0, 0, 0]), actor("Гоблін", [300, 0, 0]), actor("Орися", [0, 0, 1500]));
  expect([names(blocked), homeless]).toEqual([["Арвен", "Гоблін"], []]);
  const [first, second, bystander] = ["Арвен", "Гоблін", "Орися"].map((id) => places.get(id)?.at ?? [0, 0, 0]);
  expect(bystander).toEqual([0, 0, 1500]);
  for (const at of [first, second]) {
    expect(space.isBodyClear(at as Vec3Mm, findActorBody("MEDIUM"))).toBe(true);
    expect(Math.hypot(at[0], at[2])).toBeLessThan(2000);
  }
  expect(Math.hypot(first[0] - second[0], first[2] - second[2])).toBeGreaterThanOrEqual(750);
});

it("підлогу прибрали: герой стає на нижчу, а трохи опущена підлога — не завада", () => {
  const removed = plan([FLOOR], actor("Арвен", [0, 6000, 0]));
  expect([names(removed.blocked), removed.places.get("Арвен")]).toEqual([["Арвен"], { at: [0, 0, 0], supportId: "floor" }]);
  const lowered = plan([FLOOR], actor("Арвен", [0, 400, 0]));
  expect([lowered.blocked, lowered.places.get("Арвен")?.at]).toEqual([[], [0, 0, 0]]);
});

it("землю чи помост підняли над героєм — він стає зверху", () => {
  expect(plan([buildTestSlab("floor", { at: [0, 3000, 0] })], actor("Арвен", [0, 0, 0])).places.get("Арвен")?.at).toEqual([0, 3000, 0]);
});

it("хто летить — не завада, але його місце зайняте", () => {
  const { places, blocked } = plan([FLOOR, buildTestWall("wall", { size: [400, 3000, 400] })], actor("Грифон", [600, 0, 0], { mode: "fly", size: "LARGE" }), actor("Арвен", [0, 0, 0]));
  expect(names(blocked)).toEqual(["Арвен"]);
  const at = places.get("Арвен")?.at ?? [600, 0, 0];
  expect(Math.hypot(at[0] - 600, at[2])).toBeGreaterThanOrEqual(1050);
  expect(places.has("Грифон")).toBe(false);
});

it("місця поруч немає — пояснюємо, кому саме", () => {
  const { homeless } = plan([buildTestSlab("floor", { size: [12_000, 240, 12_000] }), buildTestWall("rock", { size: [11_900, 9000, 11_900] })], actor("Арвен", [0, 0, 0]));
  expect(describeHomeless(homeless)[0]).toMatchObject({ level: "error", text: expect.stringContaining("Арвен") });
});
