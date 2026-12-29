import { describe, expect, it } from "vitest";
import { carryHidden, dropHidden, hideGroup, isNodeHidden, listHiddenGroups, showGroup, splitHidden } from "@/rules/world3d/combat/hidden-groups";
import { DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type WorldNode } from "@/rules/world3d/nodes";

const buildNode = (id: string, group?: string): WorldNode =>
  ({ id, at: [0, 0, 0], yaw: 0, kind: "block", size: [1000, 1000, 1000], material: "planks", shape: "box", ...(group && { group }) });
const NODES = [buildNode("a", "Засідка"), buildNode("b", "Засідка"), buildNode("c", "Міст"), buildNode("d")];
const world = (nodes = NODES) => ({ settings: DEFAULT_WORLD_SETTINGS, nodes });
const listIds = (nodes: readonly WorldNode[]) => nodes.map(({ id }) => id);

describe("сховані групи", () => {
  it("нічого не сховано — світ лишається тим самим обʼєктом", () => {
    const document = world();
    expect(splitHidden(document, EMPTY_RUNTIME)).toMatchObject({ hidden: [] });
    expect(splitHidden(document, EMPTY_RUNTIME).nodes).toBe(document.nodes);
    expect(dropHidden(document, EMPTY_RUNTIME)).toBe(document);
  });

  it("схована група зникає зі світу вся, решта стоїть, і її можна повернути", () => {
    const runtime = hideGroup(EMPTY_RUNTIME, "Засідка");
    const played = splitHidden(world(), runtime);
    expect(listIds(played.nodes)).toEqual(["c", "d"]);
    expect(listHiddenGroups(played.hidden)).toEqual([{ group: "Засідка", count: 2 }]);
    expect(listIds(dropHidden(world(), runtime).nodes)).toEqual(["c", "d"]);
    expect(showGroup(runtime, "Засідка", played.hidden)).toEqual(EMPTY_RUNTIME);
  });

  it("повторне приховання не множить назв, а повернення однієї групи не чіпає другої", () => {
    const both = hideGroup(hideGroup(hideGroup(EMPTY_RUNTIME, "Засідка"), "Засідка"), "Міст");
    expect(both.hidden).toEqual({ groups: ["Засідка", "Міст"], nodes: [] });
    expect(showGroup(both, "Засідка", splitHidden(world(), both).hidden).hidden).toEqual({ groups: ["Міст"], nodes: [] });
    expect(showGroup(EMPTY_RUNTIME, "Міст", [])).toBe(EMPTY_RUNTIME);
  });
});

describe("сховане після публікації", () => {
  const runtime = hideGroup(EMPTY_RUNTIME, "Засідка");

  it("перейменована група лишається схованою під новою назвою", () => {
    const after = [buildNode("a", "Розбійники"), buildNode("b", "Розбійники"), buildNode("c", "Міст"), buildNode("d")];
    const carried = carryHidden(runtime, NODES, after);
    expect(listIds(splitHidden(world(after), carried).nodes)).toEqual(["c", "d"]);
  });

  it("вузол, переведений у видиму групу, ховає її з собою: краще зайве, ніж таємне", () => {
    const after = [buildNode("a", "Міст"), buildNode("b", "Засідка"), buildNode("c", "Міст"), buildNode("d")];
    expect(listIds(splitHidden(world(after), carryHidden(runtime, NODES, after)).nodes)).toEqual(["d"]);
  });

  it("розібрана група лишається схованою поіменно й повертається одним рядком", () => {
    const after = [buildNode("a"), buildNode("b"), buildNode("c", "Міст"), buildNode("d")];
    const carried = carryHidden(runtime, NODES, after);
    const played = splitHidden(world(after), carried);
    expect(listIds(played.nodes)).toEqual(["c", "d"]);
    expect(listHiddenGroups(played.hidden)).toEqual([{ group: null, count: 2 }]);
    expect(isNodeHidden(after[0], showGroup(carried, null, played.hidden))).toBe(false);
  });

  it("публікація без перейменувань стану не міняє, а нові вузли не ховає", () => {
    expect(carryHidden(runtime, NODES, [...NODES, buildNode("e", "Ліс")])).toBe(runtime);
  });
});
