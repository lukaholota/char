import { describe, expect, it } from "vitest";
import { applyStep, buildStep, reverseStep } from "@/rules/world3d/edit/document";
import { convertFlatScene } from "@/rules/world3d/flat-scene/convert-flat-scene";
import { buildPullEdits, findFlatChanges, hasFlatChanges, type FlatChanges } from "@/rules/world3d/flat-scene/pull-changes";
import type { FlatSource, FlatScene } from "@/rules/world3d/flat-scene/scene";
import type { WallNode, WorldDocument, WorldNode } from "@/rules/world3d/nodes";
import { parseWorldSettings } from "@/rules/world3d/parse";
import { projectWorldForPlayer } from "@/rules/world3d/projection";
import { buildChoice, buildDrawnWall, buildInn, buildLight } from "./helpers";
import { placeThing } from "./things";

const choice = buildChoice("building");
const table = () => placeThing("table-square-wood-ashen-a1", 0.3, 0.4);
const barrel = () => placeThing("barrel-metal-black-a1", 0.7, 0.6);
const inn = (patch: Partial<FlatScene> = {}) => buildInn({ objects: [table()], lights: [buildLight(0.6, 0.4)], ...patch });
const convert = (scene: FlatScene, given = choice) => convertFlatScene(scene, given)!;

/// Свіжий 3D-світ із 2D-сцени, як його записує сервер.
function create(scene: FlatScene = inn()) {
  const { world, size, taken } = convert(scene);
  const source: FlatSource = { scene: 1, choice, picture: "games/1/map/a", size, taken };
  return { settings: { ...world.settings, source }, nodes: world.nodes } satisfies WorldDocument;
}
function compare(document: WorldDocument, scene: FlatScene) {
  const source = document.settings.source!;
  const { size, taken, world } = convert(scene);
  const fresh = { nodes: world.nodes, size, taken };
  return { source, fresh, changes: findFlatChanges(document.nodes, source, fresh) };
}
function pull(document: WorldDocument, scene: FlatScene, picked?: readonly string[]) {
  const { source, fresh, changes } = compare(document, scene);
  const chosen = new Set(picked ?? changes.disputes.filter(({ isTakenByDefault }) => isTakenByDefault).map(({ key }) => key));
  const step = buildStep(document, "Зміни з 2D", buildPullEdits(document, source, fresh, changes, chosen));
  return { changes, step, after: step ? applyStep(document, step) : document };
}
const counts = ({ added, updated, redrawn, absent, disputes }: FlatChanges) => ({ added, updated, redrawn, absent, disputes: disputes.map(({ reason }) => reason) });
const nothing = { added: 0, updated: 0, redrawn: 0, absent: 0, disputes: [] };

const findKey = (document: WorldDocument, prefix: string) => document.settings.source!.taken.filter(([, key]) => key.startsWith(prefix)).map(([id]) => id);
const ofKey = (document: WorldDocument, key: string) => {
  const ids = new Set(document.settings.source!.taken.filter(([, own]) => own === key).map(([id]) => id));
  return document.nodes.filter(({ id }) => ids.has(id));
};
const tableKey = `o${table().id}`;
const patchNodes = (document: WorldDocument, ids: readonly string[], patch: (node: WorldNode) => WorldNode): WorldDocument => ({ ...document, nodes: document.nodes.map((node) => (ids.includes(node.id) ? patch(node) : node)) });
const dropNodes = (document: WorldDocument, ids: readonly string[]): WorldDocument => ({ ...document, nodes: document.nodes.filter(({ id }) => !ids.includes(id)) });
const shift = (node: WorldNode): WorldNode => ({ ...node, at: [node.at[0] + 500, node.at[1], node.at[2]] });
const moved = () => ({ ...table(), at: { x: 0.5, y: 0.6 } });
const listDoors = (document: WorldDocument) => document.nodes.filter((node): node is WallNode => node.kind === "wall").flatMap(({ openings }) => openings.filter(({ kind }) => kind === "door"));

describe("Зміни з 2D: три боки", () => {
  it("без змін нічого не робить, навіть коли база повернула поля в іншому порядку", () => {
    const made = create();
    const stored = { ...made, nodes: made.nodes.map((node) => Object.fromEntries(Object.entries(node).reverse()) as WorldNode) };
    const { changes } = compare(stored, inn());
    expect(counts(changes)).toEqual(nothing);
    expect(hasFlatChanges(changes)).toBe(false);
    expect(pull(made, inn()).step).toBeNull();
  });

  it("нове в 2D додається, і вдруге вже нічого нового", () => {
    const next = inn({ objects: [table(), barrel()], lights: [buildLight(0.6, 0.4), buildLight(0.3, 0.7)] });
    const made = create();
    const { changes, after } = pull(made, next);
    expect(changes.added).toBeGreaterThanOrEqual(2);
    expect(changes.disputes).toEqual([]);
    expect(ofKey(after, `o${barrel().id}`).length).toBeGreaterThan(0);
    expect(made.nodes.every(({ id }) => after.nodes.some((node) => node.id === id))).toBe(true);
    expect(hasFlatChanges(compare(after, next).changes)).toBe(false);
  });

  it("незмінене в 3D оновлюється на місці: номер, група, поверх і замок лишаються", () => {
    const made = create();
    const [id] = ofKey(made, tableKey).map((node) => node.id);
    const grouped = patchNodes(made, [id], (node) => ({ ...node, group: "Мої меблі", level: "l1", isLocked: true }));
    const { changes, after } = pull(grouped, inn({ objects: [moved()] }));
    expect(counts(changes)).toEqual({ ...nothing, updated: 1 });
    expect(after.nodes.find((node) => node.id === id)).toMatchObject({ group: "Мої меблі", level: "l1", isLocked: true });
    expect(after.nodes.find((node) => node.id === id)!.at).not.toEqual(made.nodes.find((node) => node.id === id)!.at);
  });

  it("правку майстра не чіпає, доки та сама річ не змінилась у 2D", () => {
    const made = create();
    const edited = patchNodes(made, ofKey(made, tableKey).map(({ id }) => id), shift);
    expect(counts(compare(edited, inn({ objects: [table(), barrel()] })).changes)).toEqual({ ...nothing, added: 1 });
    const { after } = pull(edited, inn({ objects: [table(), barrel()] }));
    expect(ofKey(after, tableKey)).toEqual(ofKey(edited, tableKey));
  });

  it("змінене обабіч питає: «моє» лишає 3D, «з 2D» бере нове, і вдруге не питає", () => {
    const made = create();
    const edited = patchNodes(made, ofKey(made, tableKey).map(({ id }) => id), shift);
    const next = inn({ objects: [moved()] });
    const mine = pull(edited, next);
    expect(counts(mine.changes)).toEqual({ ...nothing, disputes: ["both"] });
    expect(ofKey(mine.after, tableKey)).toEqual(ofKey(edited, tableKey));
    expect(hasFlatChanges(compare(mine.after, next).changes)).toBe(false);
    const theirs = pull(edited, next, mine.changes.disputes.map(({ key }) => key));
    expect(ofKey(theirs.after, tableKey)).not.toEqual(ofKey(edited, tableKey));
    expect(ofKey(theirs.after, tableKey).map(({ id }) => id)).toEqual(ofKey(edited, tableKey).map(({ id }) => id));
  });

  it("прибране в 2D: нечіпане прибирається за замовчуванням, чіпане лишається", () => {
    const made = create();
    const gone = inn({ objects: [] });
    const plain = pull(made, gone);
    expect(plain.changes.disputes).toMatchObject([{ reason: "goneIn2d", isTakenByDefault: true }]);
    expect(ofKey(made, tableKey).some(({ id }) => plain.after.nodes.some((node) => node.id === id))).toBe(false);
    const edited = patchNodes(made, ofKey(made, tableKey).map(({ id }) => id), shift);
    const kept = pull(edited, gone);
    expect(kept.changes.disputes).toMatchObject([{ reason: "goneIn2d", isTakenByDefault: false }]);
    expect(ofKey(edited, tableKey).every(({ id }) => kept.after.nodes.some((node) => node.id === id))).toBe(true);
  });

  it("прибране з 3D не повертається саме, а змінене потім у 2D потрапляє у список", () => {
    const made = create();
    const removed = dropNodes(made, ofKey(made, tableKey).map(({ id }) => id));
    const same = pull(removed, inn({ objects: [table(), barrel()] }));
    expect(counts(same.changes)).toEqual({ ...nothing, added: 1, absent: 1 });
    expect(ofKey(same.after, tableKey)).toEqual([]);
    expect(compare(same.after, inn({ objects: [table(), barrel()] })).changes.absent).toBe(1);
    const changed = pull(removed, inn({ objects: [moved()] }));
    expect(changed.changes.disputes).toMatchObject([{ reason: "goneIn3d", mine: [], isTakenByDefault: false }]);
    expect(ofKey(changed.after, tableKey)).toEqual([]);
    const back = pull(removed, inn({ objects: [moved()] }), changed.changes.disputes.map(({ key }) => key));
    expect(ofKey(back.after, tableKey).length).toBeGreaterThan(0);
  });

  it("прибране з обох боків нікого не турбує", () => {
    const made = create();
    const removed = dropNodes(made, ofKey(made, tableKey).map(({ id }) => id));
    expect(counts(compare(removed, inn({ objects: [] })).changes)).toEqual(nothing);
  });

  it("пересунута стіна прибирається на старому місці й додається на новому, а відчинені двері на подовженій лишаються", () => {
    const made = create();
    const [door] = listDoors(made);
    const opened = patchNodes(made, made.nodes.map(({ id }) => id), (node) => (node.kind === "wall" ? { ...node, openings: node.openings.map((opening) => (opening.id === door.id ? { ...opening, isOpen: true } : opening)) } : node));
    const next = inn({ walls: buildInn().walls.with(2, buildDrawnWall([0.45, 0.2], [0.85, 0.2], [0.85, 0.8], [0.501, 0.8])) });
    const { changes, after } = pull(opened, next);
    expect(changes.disputes.map(({ reason }) => reason)).toEqual(["goneIn2d"]);
    expect(changes.updated).toBeGreaterThan(0);
    expect(listDoors(after)).toContainEqual(expect.objectContaining({ id: door.id, isOpen: true }));
  });

  it("мапа стала ширшою: картинка-підлога росте разом із речами", () => {
    const made = create();
    const wider = inn({ grid: { ...inn().grid!, columns: 24 } });
    const { changes, after } = pull(made, wider);
    expect(changes.isResized).toBe(true);
    expect(after.settings.underlay!.size[0]).toBeGreaterThan(made.settings.underlay!.size[0]);
    expect(after.settings.source!.size).toEqual(convert(wider).size);
    const bare = { ...made, settings: { ...made.settings, underlay: undefined } };
    expect(pull(bare, wider).after.settings.underlay).toBeUndefined();
  });

  it("стелю, яку майстер прибрав, не повертає, а нечіпана йде за стінами мовчки", () => {
    const made = create();
    const ceiling = findKey(made, "+ceiling");
    expect(ceiling.length).toBeGreaterThan(0);
    const bigger = inn({ grid: { ...inn().grid!, columns: 24 } });
    const followed = pull(made, bigger);
    expect(followed.changes.disputes.filter(({ key }) => key.startsWith("+"))).toEqual([]);
    const without = dropNodes(made, ceiling);
    const { changes, after } = pull(without, bigger);
    expect(changes.absent).toBe(0);
    expect(after.nodes.filter((node) => node.kind === "slab" && node.group?.startsWith("Стеля"))).toEqual([]);
  });

  it("одне «Скасувати» повертає й вузли, і памʼять про 2D", () => {
    const made = create();
    const { step, after } = pull(made, inn({ objects: [table(), barrel()] }));
    const back = applyStep(after, reverseStep(step!));
    expect(back.settings).toEqual(made.settings);
    expect(back.nodes.map(({ id }) => id).sort()).toEqual(made.nodes.map(({ id }) => id).sort());
  });

  it("звʼязок переживає перевірку налаштувань, а гравцеві не доходить", () => {
    const made = create();
    expect(parseWorldSettings(made.settings)?.source).toEqual(made.settings.source);
    const { source: _source, ...unlinked } = made.settings;
    expect(Object.keys(parseWorldSettings(unlinked)!)).not.toContain("source");
    expect(parseWorldSettings({ ...unlinked, source: { scene: "x" } })?.source).toBeUndefined();
    expect(JSON.stringify(projectWorldForPlayer(made, { openings: {}, revealed: [], lights: {} } as never).document)).not.toContain("source");
  });
});
