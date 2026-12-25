// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DraftSync, type DraftStatus } from "@/components/games/world3d/editor/draft-sync";
import { DEFAULT_WORLD_SETTINGS, type WorldDocument, type WorldLevel, type WorldNode, type WorldSettings } from "@/rules/world3d/nodes";
import type { DraftNode } from "@/rules/world3d/protocol";
import { buildTestWall } from "../rules/world3d/edit/helpers";

vi.mock("@/lib/monitoring/game-analytics", () => ({ captureGameEvent: vi.fn() }));

type Tab = { lock: string; document: WorldDocument; status: Partial<DraftStatus>; sync: DraftSync };
const opened: Tab[] = [];
const held = new Set<string>();
const kept = new Map<string, string>();
const send = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const accept = () => send.mockImplementation(async () => answer({ ok: true, draftRevision: 6, settingsRevision: 2 }));
const refuse = () => send.mockImplementation(async () => answer({}, 400));
const wall = buildTestWall("w");
const at = (doc: WorldNode, revision = 1): DraftNode => ({ doc, revision });
const buildLevels = (...ids: string[]): WorldLevel[] => ids.map((id, index) => ({ id, name: id, fromMm: index * 3000, toMm: index * 3000 + 3000 }));

function openTab(nodes: DraftNode[] = [at(wall)], settings: WorldSettings = DEFAULT_WORLD_SETTINGS, userId = 7): Tab {
  const tab = { document: { nodes: nodes.map(({ doc }) => doc), settings }, status: {} } as Tab;
  tab.sync = new DraftSync({
    userId, world: { sessionId: 1, sceneId: 2 }, first: { nodes, settings, settingsRevision: 1, draftRevision: 5, publishedRevision: 1, versions: [] },
    readDocument: () => tab.document, takeMerged: (document) => { tab.document = document; }, onStatus: (status) => Object.assign(tab.status, status),
  });
  tab.lock = [...held].at(-1) ?? "";
  opened.push(tab);
  return tab;
}

const rename = (tab: Tab, name: string) => { tab.document = { ...tab.document, nodes: tab.document.nodes.map((node) => ({ ...node, name })) }; tab.sync.touch(); };
const setSettings = (tab: Tab, patch: Partial<WorldSettings>) => { tab.document = { ...tab.document, settings: { ...tab.document.settings, ...patch } }; tab.sync.touch(); };
/// Вкладка впала: замок відпустив сам браузер, а коду вона вже не виконає.
const crash = async (tab: Tab) => { await tab.sync.flush(); held.delete(tab.lock); };

beforeEach(() => {
  held.clear();
  kept.clear();
  vi.stubGlobal("fetch", send);
  vi.stubGlobal("localStorage", {
    get length() { return kept.size; }, key: (index: number) => [...kept.keys()][index] ?? null,
    getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key),
  });
  Object.defineProperty(navigator, "locks", { configurable: true, value: {
    request: async (name: string, hold: () => Promise<void>) => { held.add(name); await hold(); held.delete(name); },
    query: async () => ({ held: [...held].map((name) => ({ name })) }),
  } });
});
afterEach(async () => {
  accept();
  await Promise.all(opened.splice(0).map(({ sync }) => { sync.stop(); return sync.flush(); }));
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "locks");
});

describe("незбережене в браузері", () => {
  it("сусідня вкладка, зберігшись, не стирає чужої копії, а після аварії її правки повертаються", async () => {
    const [first, second] = [openTab(), openTab()];
    refuse();
    rename(second, "праця другої");
    await crash(second);
    accept();
    setSettings(first, { hour: 3 });
    expect(await first.sync.flush()).toBe(true);
    const next = openTab();
    expect(await next.sync.recover()).toEqual({ returned: 1, broken: 0 });
    expect(next.document.nodes[0].name).toBe("праця другої");
    expect(kept.size).toBe(1);
    expect(await next.sync.flush()).toBe(true);
    expect(kept.size).toBe(0);
  });

  it("покинуту чернетку в тому самому браузері знаходить лише її автор", async () => {
    const mine = openTab();
    refuse();
    rename(mine, "таємний хід");
    await crash(mine);
    accept();
    const stranger = openTab(undefined, undefined, 8);
    expect(await stranger.sync.recover()).toEqual({ returned: 0, broken: 0 });
    expect(stranger.document.nodes[0].name).toBeUndefined();
    expect(kept.size).toBe(1);
    const back = openTab();
    expect(await back.sync.recover()).toEqual({ returned: 1, broken: 0 });
    expect(back.document.nodes[0].name).toBe("таємний хід");
  });

  it("копії живої вкладки ніхто не забирає", async () => {
    const live = openTab();
    refuse();
    rename(live, "ще пишу");
    await live.sync.flush();
    const next = openTab();
    expect(await next.sync.recover()).toEqual({ returned: 0, broken: 0 });
    expect(next.document.nodes[0].name).toBeUndefined();
    expect(kept.size).toBe(1);
  });

  it("дві покинуті вкладки з різною правкою того самого — питання, а не тихий вибір", async () => {
    const [first, second] = [openTab(), openTab()];
    refuse();
    rename(first, "перша");
    rename(second, "друга");
    await first.sync.flush();
    await second.sync.flush();
    held.clear();
    const next = openTab();
    await next.sync.recover();
    expect(next.status.conflicts).toHaveLength(1);
    expect([next.document.nodes[0].name, next.status.conflicts?.[0].theirs?.name].sort()).toEqual(["друга", "перша"]);
  });

  it("розбіжність без відповіді лишається розбіжністю й після аварії", async () => {
    const tab = openTab();
    const remote = { settingsRevision: 1, draftRevision: 7, publishedRevision: 1, settings: DEFAULT_WORLD_SETTINGS, nodes: [at({ ...wall, name: "чуже" }, 7)], versions: [] };
    send.mockImplementation(async (_url, init) => answer(init?.body ? { ok: false, reason: "conflict", conflicts: [] } : remote));
    rename(tab, "моє");
    await crash(tab);
    expect(tab.status.conflicts).toHaveLength(1);
    const next = openTab(remote.nodes);
    await next.sync.recover();
    expect(next.status.conflicts).toMatchObject([{ id: "w", mine: { name: "моє" }, theirs: { name: "чуже" } }]);
  });
});

describe("власна версія на сервері", () => {
  /// Сервер прийняв перше збереження, а відповідь уже нікому слухати.
  const saveWithoutReply = async (tab: Tab, edit: () => void) => {
    send.mockImplementation(() => new Promise(() => undefined));
    edit();
    void tab.sync.flush();
    await vi.waitFor(() => expect(send).toHaveBeenCalled());
  };

  it("вкладку закрито посеред збереження — питань нема, повертається новіша правка", async () => {
    send.mockClear();
    const tab = openTab();
    await saveWithoutReply(tab, () => { rename(tab, "перша"); setSettings(tab, { hour: 3 }); });
    rename(tab, "друга");
    setSettings(tab, { hour: 4 });
    held.delete(tab.lock);
    accept();
    const next = openTab([at({ ...wall, name: "перша" }, 6)], { ...DEFAULT_WORLD_SETTINGS, hour: 3 });
    expect(await next.sync.recover()).toEqual({ returned: 2, broken: 0 });
    expect(next.status.conflicts).toEqual([]);
    expect(next.status.settingsConflict).toBeNull();
    expect([next.document.nodes[0].name, next.document.settings.hour]).toEqual(["друга", 4]);
    opened.splice(opened.indexOf(tab), 1);
  });

  it("чужа зміна після мого надісланого — таки розбіжність", async () => {
    send.mockClear();
    const tab = openTab();
    await saveWithoutReply(tab, () => rename(tab, "перша"));
    rename(tab, "друга");
    held.delete(tab.lock);
    accept();
    const next = openTab([at({ ...wall, name: "чуже" }, 7)]);
    await next.sync.recover();
    expect(next.status.conflicts).toMatchObject([{ mine: { name: "друга" }, theirs: { name: "чуже" } }]);
    opened.splice(opened.indexOf(tab), 1);
  });

  it("відповідь загубилася, а правка пішла далі — свою версію не питаємо", async () => {
    const tab = openTab();
    send.mockImplementation(async () => { throw new TypeError("Failed to fetch"); });
    rename(tab, "перша");
    setSettings(tab, { hour: 3 });
    expect(await tab.sync.flush()).toBe(false);
    rename(tab, "друга");
    setSettings(tab, { hour: 4 });
    const saved = { settings: { ...DEFAULT_WORLD_SETTINGS, hour: 3 }, nodes: [at({ ...wall, name: "перша" }, 6)], settingsRevision: 2, draftRevision: 6, publishedRevision: 1, versions: [] };
    let isRead = false;
    send.mockImplementation(async (_url, init) => {
      if (!init?.method) { isRead = true; return answer(saved); }
      return answer(isRead ? { ok: true, draftRevision: 7, settingsRevision: 3 } : { ok: false, reason: "conflict", conflicts: [] });
    });
    expect(await tab.sync.flush()).toBe(true);
    expect(tab.status).toMatchObject({ save: "saved", conflicts: [], settingsConflict: null });
    expect([tab.document.nodes[0].name, tab.document.settings.hour]).toEqual(["друга", 4]);
  });
});

describe("сховище й копії", () => {
  it("сховище повне — про копію в браузері не обіцяємо", async () => {
    const tab = openTab();
    vi.spyOn(localStorage, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    send.mockImplementation(async () => { throw new TypeError("Failed to fetch"); });
    rename(tab, "нове");
    await tab.sync.flush();
    expect(tab.sync.isKept).toBe(false);
    expect(tab.status.saveTrouble).toContain("лише в цій вкладці");
    expect(tab.status.saveTrouble).not.toContain("лежать у браузері");
    send.mockImplementation(async () => answer({}, 403));
    await tab.sync.flush();
    expect(tab.status.saveTrouble).not.toContain("лишилися в цьому браузері");
  });

  it("пошкоджену правку рахують, решту повертають", async () => {
    const tab = openTab([at(wall), at(buildTestWall("v"))]);
    refuse();
    rename(tab, "праця");
    await crash(tab);
    accept();
    const [[key, text]] = [...kept];
    const copy = JSON.parse(text) as { edits: { nodeId: string; doc: { size: unknown } }[] };
    copy.edits.find(({ nodeId }) => nodeId === "v")!.doc.size = "криво";
    kept.set(key, JSON.stringify(copy));
    kept.set(key.replace(/[^:]+$/, "друга"), "{");
    const next = openTab([at(wall), at(buildTestWall("v"))]);
    expect(await next.sync.recover()).toEqual({ returned: 1, broken: 2 });
    expect(next.document.nodes.map(({ name }) => name).sort()).toEqual(["праця", undefined]);
    expect(kept.size).toBe(1);
  });
});

describe("відновлення налаштувань", () => {
  const base = { ...DEFAULT_WORLD_SETTINGS, levels: buildLevels("ground") };
  const leaveUnsaved = async (patch: Partial<WorldSettings>) => {
    const tab = openTab([], base);
    refuse();
    setSettings(tab, patch);
    await crash(tab);
    accept();
  };

  it("чужі поля й поверхи лишаються, моє поле лягає поруч", async () => {
    await leaveUnsaved({ hour: 3 });
    const next = openTab([], { ...base, levels: buildLevels("ground", "theirs"), weather: "rain" });
    expect(await next.sync.recover()).toEqual({ returned: 1, broken: 0 });
    expect(next.document.settings).toMatchObject({ hour: 3, weather: "rain", levels: [{ id: "ground" }, { id: "theirs" }] });
    expect(next.status.settingsConflict).toBeNull();
  });

  it("те саме поле — розбіжність; «їхнє» не губить інших моїх змін", async () => {
    await leaveUnsaved({ hour: 3, windPercent: 80 });
    const next = openTab([], { ...base, hour: 12 });
    await next.sync.recover();
    expect(next.document.settings.hour).toBe(3);
    expect(next.status.settingsConflict).toMatchObject({ hour: 12 });
    next.sync.resolveSettings("theirs");
    expect(next.document.settings).toMatchObject({ hour: 12, windPercent: 80 });
  });
});

describe("стан збереження", () => {
  it("«Збережено» зʼявляється лише після відповіді сервера, навіть коли правку встигли скасувати", async () => {
    const tab = openTab();
    let respond: (response: Response) => void = () => undefined;
    send.mockImplementation(() => new Promise((resolve) => { respond = resolve; }));
    rename(tab, "нове");
    const saved = tab.sync.flush();
    await vi.waitFor(() => expect(send).toHaveBeenCalled());
    tab.document = { ...tab.document, nodes: [wall] };
    tab.sync.touch();
    expect(tab.status.save).not.toBe("saved");
    accept();
    respond(answer({ ok: true, draftRevision: 6, settingsRevision: 1 }));
    expect(await saved).toBe(true);
    expect(tab.status.save).toBe("saved");
  });

  it("сервер читає, але не записує — лишається «Не збережено», а не «Змінено»", async () => {
    vi.useFakeTimers();
    const tab = openTab();
    send.mockImplementation(async (_, init) => {
      if (init?.method) throw new TypeError("Failed to fetch");
      return answer({ nodes: [at(wall)], settings: DEFAULT_WORLD_SETTINGS, settingsRevision: 1, draftRevision: 5, publishedRevision: 1, versions: [] });
    });
    rename(tab, "нове");
    const saving = tab.sync.flush();
    await vi.advanceTimersByTimeAsync(3000);
    expect(await saving).toBe(false);
    tab.sync.noticeRemote();
    send.mockClear();
    await vi.advanceTimersByTimeAsync(3500);
    expect(send.mock.calls.some(([, init]) => !init?.method)).toBe(true);
    expect(tab.status).toMatchObject({ save: "failed", saveTrouble: expect.stringContaining("Немає звʼязку") });
  });

  it("безперервні правки не відкладають збереження довше за пʼять секунд", () => {
    vi.useFakeTimers();
    const tab = openTab();
    accept();
    send.mockClear();
    const save = vi.spyOn(tab.sync, "flush");
    for (let step = 0; step < 6; step += 1) {
      rename(tab, `крок ${step}`);
      vi.advanceTimersByTime(1000);
    }
    expect(save).toHaveBeenCalled();
  });
});
