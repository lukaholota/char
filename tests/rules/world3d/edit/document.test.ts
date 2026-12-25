import { describe, expect, it } from "vitest";
import { applyEdits, applyStep, buildStep, isSameValue, joinEdits, makeRandomId, reverseStep } from "@/rules/world3d/edit/document";
import { dropBlockedStep, EMPTY_JOURNAL, JOURNAL_LIMIT, recordStep, redoStep, undoStep } from "@/rules/world3d/edit/journal";
import { buildCrate, buildDocument } from "./helpers";

describe("крок редактора", () => {
  const start = buildDocument([buildCrate("a"), buildCrate("b")]);

  it("скасування й повтор повертають документ точно", () => {
    const step = buildStep(start, "Правка", { put: [buildCrate("a", [5, 0, 0]), buildCrate("c")], remove: ["b"], settings: { ...start.settings, hour: 3 } })!;
    const after = applyStep(start, step);
    expect(after.nodes.map(({ id }) => id)).toEqual(["a", "c"]);
    expect(applyStep(after, reverseStep(step))).toEqual(start);
    expect(applyStep(applyStep(after, reverseStep(step)), step)).toEqual(after);
  });

  it("правка без змін кроку не створює", () => {
    expect(buildStep(start, "Нічого", { put: [buildCrate("a")], remove: ["нема"], settings: { ...start.settings } })).toBeNull();
    expect(applyEdits(start, {})).toBe(start);
  });

  it("зміна самих налаштувань не чіпає вузлів", () => {
    const after = applyEdits(start, { settings: { ...start.settings, weather: "snow" } });
    expect(after.settings.weather).toBe("snow");
    expect(after.nodes).toBe(start.nodes);
  });

  it("порівнює значення незалежно від порядку полів", () => {
    expect(isSameValue({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true);
    expect(isSameValue({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(isSameValue([1], { 0: 1 })).toBe(false);
    expect(isSameValue(null, {})).toBe(false);
  });

  it("зводить кілька правок в одну: пізніша перемагає", () => {
    const joined = joinEdits({ put: [buildCrate("a"), buildCrate("x")] }, { remove: ["a"], settings: start.settings }, { put: [buildCrate("x", [1, 1, 1])] }, { remove: ["y"] }, { put: [buildCrate("y")] });
    expect(joined.put?.map(({ id }) => id)).toEqual(["x", "y"]);
    expect(joined.remove).toEqual(["a"]);
    expect(joined.settings).toBe(start.settings);
  });

  it("id підходять серверу", () => expect(makeRandomId("wall")).toMatch(/^wall-[a-z0-9]{12}$/));
});

describe("журнал", () => {
  const start = buildDocument([buildCrate("a")]);
  const move = (document: typeof start, x: number) => buildStep(document, `До ${x}`, { put: [buildCrate("a", [x, 0, 0])] })!;

  it("пройшовши 60 кроків назад і вперед, повертає той самий світ", () => {
    let document = start;
    let journal = EMPTY_JOURNAL;
    for (let x = 1; x <= 60; x += 1) {
      const step = move(document, x);
      document = applyStep(document, step);
      journal = recordStep(journal, step);
    }
    const end = document;
    for (let count = 0; count < 60; count += 1) ({ journal, document } = undoStep(journal, document));
    expect(document).toEqual(start);
    expect(undoStep(journal, document).step).toBeNull();
    for (let count = 0; count < 60; count += 1) ({ journal, document } = redoStep(journal, document));
    expect(document).toEqual(end);
    expect(redoStep(journal, document).step).toBeNull();
  });

  it("не скасовує поверх чужої зміни", () => {
    const step = move(start, 1);
    const journal = recordStep(EMPTY_JOURNAL, step);
    const foreign = buildDocument([buildCrate("a", [77, 0, 0])]);
    const result = undoStep(journal, foreign);
    expect(result.blocked).toEqual(["a"]);
    expect(result.document).toBe(foreign);
    expect(dropBlockedStep(journal, "past").past).toHaveLength(0);
    expect(dropBlockedStep({ past: [], future: [step] }, "future").future).toHaveLength(0);
  });

  it("новий крок стирає повтор, а найстаріші відпадають", () => {
    const step = move(start, 1);
    let journal = undoStep(recordStep(EMPTY_JOURNAL, step), applyStep(start, step)).journal;
    expect(journal.future).toHaveLength(1);
    journal = recordStep(journal, step);
    expect(journal.future).toHaveLength(0);
    for (let count = 0; count < JOURNAL_LIMIT + 5; count += 1) journal = recordStep(journal, step);
    expect(journal.past).toHaveLength(JOURNAL_LIMIT);
  });
});
