import { describe, expect, it } from "vitest";
import { findRuinTrouble } from "@/rules/world3d/edit/wall-load";
import type { WallNode, WorldNode } from "@/rules/world3d/nodes";
import { buildCrate, buildDocument, buildTestSlab, buildTestWall } from "./helpers";

const flat = buildTestWall("w");
const ruin: WallNode = { ...flat, top: "broken" };
const floor = buildTestSlab("floor", { at: [0, 3240, 0] });
const change = (nodes: WorldNode[], before: WorldNode | null, after: WorldNode | null) => findRuinTrouble(buildDocument(nodes), { label: "зміна", changes: [{ id: (after ?? before)!.id, before, after }] });

describe("що не можна робити зі зруйнованою стіною", () => {
  it("зруйнувати можна вільну стіну, але не ту, що тримає перекриття", () => {
    expect(change([flat], flat, ruin)).toBeNull();
    expect(change([flat, floor], flat, ruin)).toContain("не втримається");
  });
  it("покласти перекриття на руїну не можна, поруч — можна", () => {
    expect(change([ruin], null, floor)).toContain("не втримається");
    expect(change([ruin], null, { ...floor, at: [0, 3240, 20000] })).toBeNull();
    expect(change([flat], null, floor)).toBeNull();
  });
  it("дах на руїну не ляже, а вільний поруч — так", () => {
    const roof: WorldNode = { id: "roof", kind: "roof", at: [0, 3000, 0], yaw: 0, size: [7000, 2500, 5000], shape: "gable", material: "thatch" };
    expect(change([ruin], null, roof)).toContain("не втримається");
    expect(change([flat, roof], flat, ruin)).toContain("не втримається");
    expect(change([ruin], null, { ...roof, at: [0, 3000, 20000] })).toBeNull();
  });
  it("потаємних дверей у руїні не буває", () => {
    const openings = [{ id: "d", kind: "door" as const, at: 0, width: 1000, height: 2000, sill: 0, isSecret: true }];
    expect(change([{ ...flat, openings }], { ...flat, openings }, { ...ruin, openings })).toContain("потаємні двері");
  });
  it("стара біда не заважає правити решту, а прибрати вантаж можна завжди", () => {
    const stuck = [ruin, floor];
    expect(change(stuck, null, buildTestWall("far", { at: [30000, 0, 0] }))).toBeNull();
    expect(change(stuck, null, buildCrate("c"))).toBeNull();
    expect(change(stuck, floor, null)).toBeNull();
  });
});
