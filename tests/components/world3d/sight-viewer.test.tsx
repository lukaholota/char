import { describe, expect, it } from "vitest";
import type { WorldDocument } from "@/rules/world3d/nodes";
import type { GameSessionView } from "@/server/db/game-sessions";
import { findActorShowing, findSightViewer, keepSameNodes } from "@/components/games/world3d/sight/viewer";

const buildMember = (heroId: number, userId: number, role = "PLAYER", conditions: string[] = []) => ({ heroId, userId, role, persId: heroId, conditions: { conditions } });
const members = [buildMember(1, 10), buildMember(2, 20), buildMember(3, 30, "PLAYER", ["invisible"])];
const buildView = (myRole: string, myUserId: number) => ({ members, creatures: [{ id: 7, controllerHeroId: 1, conditions: { conditions: [] } }, { id: 8, controllerHeroId: null, conditions: { conditions: ["invisible"] } }], myRole, myUserId }) as unknown as GameSessionView;

describe("чиїми очима дивиться екран", () => {
  it("гравець — своїми, глядач без героя — очима партії", () => {
    expect(findSightViewer(buildView("PLAYER", 20), null)?.eyeKeys).toEqual(["hero:2"]);
    expect(findSightViewer(buildView("PLAYER", 99), null)?.eyeKeys).toEqual(["hero:1", "hero:2", "hero:3"]);
  });

  it("майстер бачить усе, доки не ввійде в очі героя", () => {
    expect(findSightViewer(buildView("GM", 1), null)).toBeNull();
    expect(findSightViewer(buildView("GM", 1), "creature:7")).toBeNull();
    expect(findSightViewer(buildView("GM", 1), "hero:2")).toMatchObject({ userId: 20, eyeKeys: ["hero:2"], isMasterLooking: true });
  });

  it("власні герої майстра не звужують його огляд, а гравцям додають лише видиме їм", () => {
    const withMaster = (myRole: string, myUserId: number) => {
      const view = buildView(myRole, myUserId);
      return { ...view, members: [{ ...buildMember(9, 1, "GM"), persId: null }, buildMember(4, 1, "GM"), ...view.members] } as unknown as GameSessionView;
    };
    expect(findSightViewer(withMaster("GM", 1), null)).toBeNull();
    expect(findSightViewer(withMaster("GM", 1), "hero:4")).toMatchObject({ userId: 1, eyeKeys: ["hero:4"], isMasterLooking: true });
    expect(findSightViewer(withMaster("PLAYER", 20), null)?.eyeKeys).toEqual(["hero:2"]);
    expect(findSightViewer(withMaster("PLAYER", 99), null)?.eyeKeys).toEqual(["hero:4", "hero:1", "hero:2", "hero:3"]);
  });

  it("свої та їхні супутники видні завжди, чужі невидимі — ніколи, решту вирішує зір", () => {
    const view = buildView("PLAYER", 10);
    const viewer = findSightViewer(view, null)!;
    const show = (key: string) => findActorShowing(view, viewer, key);
    expect(["hero:1", "creature:7", "hero:2", "hero:3", "creature:8", "creature:404"].map(show)).toEqual(["always", "always", "bySight", "never", "never", "bySight"]);
  });
});

it("проєкція лишає старі вузли, крім стін, де зникли таємні двері", () => {
  const slab = { id: "a", kind: "slab" };
  const wall = { id: "w", kind: "wall", openings: [{ id: "secret" }] };
  const original = { settings: {}, nodes: [slab, wall] } as unknown as WorldDocument;
  const shown = { settings: { hour: 1 }, nodes: [{ ...slab }, { ...wall, openings: [] }, { id: "new", kind: "slab" }] } as unknown as WorldDocument;
  const kept = keepSameNodes(shown, original);
  expect(kept.nodes[0]).toBe(slab);
  expect(kept.nodes[1]).toBe(shown.nodes[1]);
  expect(kept.nodes[2]).toBe(shown.nodes[2]);
  expect(kept.settings).toBe(shown.settings);
});
