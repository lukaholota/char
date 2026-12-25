import { describe, expect, it } from "vitest";
import { acceptSaved, buildDraftBase, listDraftEdits, mergeRemoteDraft, resolveConflict } from "@/rules/world3d/edit/draft-edits";
import { buildCrate } from "./helpers";

const base = buildDraftBase([{ revision: 1, doc: buildCrate("a") }, { revision: 2, doc: buildCrate("b") }]);
const moved = (id: string, x: number) => buildCrate(id, [x, 0, 0]);

describe("пачка збереження", () => {
  it("несе нове, змінене й видалене з ревізією кожного вузла", () => {
    expect(listDraftEdits(base, [moved("a", 5), buildCrate("c")])).toEqual([
      { nodeId: "a", baseRevision: 1, doc: moved("a", 5) }, { nodeId: "c", baseRevision: null, doc: buildCrate("c") }, { nodeId: "b", baseRevision: 2, doc: null },
    ]);
  });
  it("вузли в конфлікті не йдуть", () => expect(listDraftEdits(base, [moved("a", 5)], new Set(["a", "b"]))).toEqual([]));
  it("після відповіді сервера правок не лишається", () => {
    const nodes = [moved("a", 5)];
    const edits = listDraftEdits(base, nodes);
    const saved = acceptSaved(base, edits, 9);
    expect(saved.get("a")?.revision).toBe(9);
    expect(listDraftEdits(saved, nodes)).toEqual([]);
  });
});

describe("зведення з чужими змінами", () => {
  it("чужу зміну бере сам, мою лишає", () => {
    const merge = mergeRemoteDraft(base, [moved("a", 5), buildCrate("b")], [{ revision: 1, doc: buildCrate("a") }, { revision: 3, doc: moved("b", 8) }, { revision: 3, doc: buildCrate("z") }]);
    expect(merge.conflicts).toEqual([]);
    expect(merge.nodes).toEqual([moved("a", 5), moved("b", 8), buildCrate("z")]);
    expect(merge.changed.sort()).toEqual(["b", "z"]);
  });
  it("обидва змінили одне — конфлікт, і мовчки не перезаписується", () => {
    const merge = mergeRemoteDraft(base, [moved("a", 5), buildCrate("b")], [{ revision: 4, doc: moved("a", 9) }, { revision: 2, doc: buildCrate("b") }]);
    expect(merge.conflicts).toEqual([{ id: "a", mine: moved("a", 5), theirs: moved("a", 9) }]);
    expect(listDraftEdits(merge.base, merge.nodes, new Set(["a"]))).toEqual([]);
    expect(listDraftEdits(merge.base, resolveConflict(merge.nodes, merge.conflicts[0], "mine", "x"))).toEqual([{ nodeId: "a", baseRevision: 4, doc: moved("a", 5) }]);
    expect(resolveConflict(merge.nodes, merge.conflicts[0], "theirs", "x")).toEqual([moved("a", 9), buildCrate("b")]);
    expect(resolveConflict(merge.nodes, merge.conflicts[0], "both", "x")).toEqual([moved("a", 9), buildCrate("b"), moved("x", 5)]);
  });
  it("однакові правки конфліктом не є", () => expect(mergeRemoteDraft(base, [moved("a", 5), buildCrate("b")], [{ revision: 4, doc: moved("a", 5) }, { revision: 2, doc: buildCrate("b") }]).conflicts).toEqual([]));
  it("я видалив, а інший змінив", () => {
    const merge = mergeRemoteDraft(base, [buildCrate("b")], [{ revision: 4, doc: moved("a", 9) }, { revision: 2, doc: buildCrate("b") }]);
    expect(merge.conflicts).toEqual([{ id: "a", mine: null, theirs: moved("a", 9) }]);
    expect(resolveConflict(merge.nodes, merge.conflicts[0], "both", "x")).toEqual([moved("a", 9), buildCrate("b")]);
  });
  it("інший видалив, а я змінив — вибір «чуже» прибирає вузол", () => {
    const merge = mergeRemoteDraft(base, [moved("a", 5), buildCrate("b")], [{ revision: 2, doc: buildCrate("b") }]);
    expect(merge.conflicts).toEqual([{ id: "a", mine: moved("a", 5), theirs: null }]);
    expect(resolveConflict(merge.nodes, merge.conflicts[0], "theirs", "x")).toEqual([buildCrate("b")]);
  });
  it("нерозвʼязаний конфлікт переживає наступне зведення", () => {
    const first = mergeRemoteDraft(base, [moved("a", 5), buildCrate("b")], [{ revision: 4, doc: moved("a", 9) }, { revision: 2, doc: buildCrate("b") }]);
    const second = mergeRemoteDraft(first.base, first.nodes, [{ revision: 4, doc: moved("a", 9) }, { revision: 2, doc: buildCrate("b") }], first.conflicts);
    expect(second.conflicts).toHaveLength(1);
  });
});
