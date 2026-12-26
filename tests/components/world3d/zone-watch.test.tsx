// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorldContext, WorldExtension } from "@/components/games/world3d/session/world-extension";
import { createWorldHudStore, TABLE_BUSY, ZONE_UNSENT, ZONE_WAITS } from "@/components/games/world3d/session/world-hud-store";
import { openZoneWatch } from "@/components/games/world3d/session/zone-watch";
import { findZoneForm, holdZone, orderZone, releaseZone, useZoneOrderStore, type ZoneOrder } from "@/lib/components/game/zone-orders";
import { clearOfflineQueue, queueOfflineOperation, trackSending } from "@/lib/offline/queue";
import type { OfflineOperation } from "@/lib/offline/operations";
import type { WorldDocument } from "@/rules/world3d/nodes";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import type { ZoneView } from "@/rules/world3d/zones";

const publishSpellCast = vi.hoisted(() => vi.fn());
vi.mock("@/lib/components/game/open-room-roll", () => ({ publishSpellCast }));

const cloud: ZoneView = { id: 4, spell: "cloudkill", name: "Смертоносна хмара", ruleset: "RULES_2014", volume: { shape: "sphere", origin: [0, 0, 0], sizeFeet: 20 }, anchorKey: null, ownerKey: null, ageMs: 0, remains: { ms: 5000 }, isConcentration: true, isHidden: false, canRemove: true };
const hero = { key: "hero:1", at: [0, 0, 0], size: "MEDIUM", mode: "walk", revision: 1, canMove: true, move: null, ability: { ruleset: "RULES_2024" } };
const snap = (turn: string | null, zones = [cloud]) => ({ zones, actors: [hero], turn: turn && { key: turn, spentMm: 0, dashes: 0 } }) as unknown as WorldSnapshot;
const order: ZoneOrder = { sceneId: 3, actorKey: "hero:1", spell: "fog-cloud", volume: cloud.volume, rollKey: null };

const sync = { snapshot: snap(null), isTableBusy: false, order: vi.fn(), refresh: vi.fn(async () => {}) };
let hud = createWorldHudStore();
let watch: WorldExtension;
const openWatch = () => openZoneWatch({ sync, hud, stage: { space: { isRayClear: () => true, findLowestFloor: () => 0, slits: [] } }, world: { sessionId: 1, sceneId: 3 }, findOwnKey: () => "hero:1", readView: () => ({ members: [{ heroId: 1, persId: 7 }] }) } as unknown as WorldContext);
/// Те, що після перезавантаження лишає сама вкладка: памʼять сторінки зникає, sessionStorage — ні.
const reloadPage = async () => {
  const kept = sessionStorage.getItem("holota-zone-orders")!;
  watch.dispose();
  useZoneOrderStore.setState({ queue: [], held: null });
  sessionStorage.setItem("holota-zone-orders", kept);
  await useZoneOrderStore.persist.rehydrate();
  watch = openWatch();
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  sync.isTableBusy = false;
  sync.order.mockResolvedValue({ ok: true });
  hud = createWorldHudStore();
  useZoneOrderStore.setState({ queue: [], held: null });
  watch = openWatch();
});
afterEach(() => { watch.dispose(); vi.useRealTimers(); });
const show = (snapshot: WorldSnapshot) => watch.showWorld!(snapshot, {} as WorldDocument);

const entry = { engName: "Fog Cloud", name: "Туманна хмара", ruleset: "RULES_2014" } as const;
const fog: ZoneView = { ...cloud, id: 5, spell: "fog-cloud", ownerKey: "hero:1" };
const showAfterReload = async (zones: ZoneView[]) => {
  await reloadPage();
  sync.snapshot = snap(null, zones);
  show(sync.snapshot);
  await vi.advanceTimersByTimeAsync(0);
  show(sync.snapshot);
};

describe("зони у відкритому світі", () => {
  it("знає форми за редакцією героя, а після виходу зі світу — жодної", () => {
    expect(findZoneForm("Fog Cloud")).toEqual({ ruleset: "RULES_2024", shape: "circle", sizeFeet: 20 });
    expect(findZoneForm("Wall of Fire")).toEqual({ ruleset: "RULES_2024", shape: "line", sizeFeet: 60 });
    expect(findZoneForm("Fireball")).toBeNull();
    watch.dispose();
    expect(findZoneForm("Fog Cloud")).toBeNull();
  });

  it("ставить замовлену зону й перечитує світ; зони іншої сцени не чіпає", async () => {
    orderZone(order);
    orderZone({ ...order, sceneId: 9 });
    await vi.waitFor(() => expect(sync.refresh).toHaveBeenCalledTimes(1));
    expect(sync.order.mock.calls).toEqual([[{ kind: "zone-cast", actor: { kind: "hero", memberId: 1 }, spell: "fog-cloud", volume: cloud.volume, rollKey: null }, expect.any(String)]]);
    expect(hud.getState()).toMatchObject({ isBusy: false, problem: null });
  });

  it("варіант їде до сервера, лише коли його має закляття редакції героя", async () => {
    orderZone({ ...order, spell: "healing-spirit", choice: "fey" });
    await vi.waitFor(() => expect(sync.order).toHaveBeenCalledTimes(1));
    orderZone({ ...order, spell: "healing-spirit", choice: "insanity" });
    await vi.waitFor(() => expect(sync.order).toHaveBeenCalledTimes(2));
    expect(sync.order.mock.calls.map(([command]) => command.choice)).toEqual(["fey", undefined]);
  });

  it("чекає, доки лист збереже концентрацію цього героя: і в дорозі, і в офлайн-черзі", async () => {
    const cast: OfflineOperation = { kind: "concentration", spellId: 5, isNewCast: true, operationId: "cast-1", persId: 7, createdAt: "2026-12-25T00:00:00.000Z" };
    let answer = () => {};
    void trackSending(cast, () => new Promise<void>((resolve) => { answer = resolve; }));
    orderZone(order);
    show(snap(null));
    expect(sync.order).not.toHaveBeenCalled();
    answer();
    await vi.waitFor(() => expect(sync.order).toHaveBeenCalledTimes(1));

    void trackSending({ ...cast, persId: 8 }, () => new Promise(() => {}));
    await trackSending(cast, async () => void queueOfflineOperation(cast));
    orderZone(order);
    expect(sync.order).toHaveBeenCalledTimes(1);
    expect(hud.getState().problem).toBe(ZONE_WAITS);
    clearOfflineQueue();
    await vi.waitFor(() => expect(sync.order).toHaveBeenCalledTimes(2));
    expect(hud.getState().problem).toBeNull();
  });

  it("відмову показує, а зайнятий стіл дає повторити", async () => {
    sync.order.mockResolvedValueOnce({ ok: false, message: "Задалеко: дальність 120 фт" });
    orderZone(order);
    await vi.waitFor(() => expect(hud.getState().problem).toBe("Задалеко: дальність 120 фт"));
    sync.isTableBusy = true;
    sync.order.mockResolvedValueOnce(null);
    orderZone(order);
    await vi.waitFor(() => expect(hud.getState().problem).toBe(TABLE_BUSY));
    sync.isTableBusy = false;
    hud.getState().retry!();
    await vi.waitFor(() => expect(hud.getState().problem).toBeNull());
    expect(sync.order).toHaveBeenCalledTimes(3);
    expect(sync.order.mock.calls[2]).toEqual(sync.order.mock.calls[1]);
    expect(useZoneOrderStore.getState().queue).toEqual([]);
  });

  it("сторінку перезавантажено, доки сервер не відповів: та сама команда йде ще раз, і лише раз", async () => {
    sync.order.mockResolvedValueOnce(null);
    orderZone({ ...order, rollKey: "roll-1" });
    await vi.waitFor(() => expect(hud.getState()).toMatchObject({ problem: ZONE_UNSENT, isBusy: false }));
    show(snap(null));
    expect(sync.order).toHaveBeenCalledTimes(1);
    await reloadPage();
    show(snap(null));
    show(snap(null));
    await vi.waitFor(() => expect(useZoneOrderStore.getState().queue).toEqual([]));
    expect(sync.order).toHaveBeenCalledTimes(2);
    expect(sync.order.mock.calls[1]).toEqual(sync.order.mock.calls[0]);
    await reloadPage();
    show(snap(null));
    expect(sync.order).toHaveBeenCalledTimes(2);
  });

  it("перезавантаження, доки кидок іще в дорозі, зони не губить, а запізнілу не ставить мовчки", async () => {
    holdZone(order);
    await reloadPage();
    show(snap(null));
    expect(sync.order).not.toHaveBeenCalled();
    releaseZone(order.volume, "roll-2");
    await vi.waitFor(() => expect(sync.order).toHaveBeenCalledTimes(1));
    expect(sync.order.mock.calls[0][0]).toMatchObject({ spell: "fog-cloud", rollKey: "roll-2" });

    watch.dispose();
    orderZone(order);
    vi.advanceTimersByTime(11 * 60_000);
    await reloadPage();
    show(snap(null));
    expect(sync.order).toHaveBeenCalledTimes(1);
    expect(hud.getState().problem).toContain("понад 10 хвилин");
    expect(useZoneOrderStore.getState().queue).toEqual([]);
  });

  it("зона з листа дає один запис у журналі, а прихована, відхилена чи з кидком — жодного", async () => {
    const cast = async (sent: ZoneOrder, zones: ZoneView[]) => {
      publishSpellCast.mockClear();
      sync.snapshot = snap(null);
      sync.refresh.mockImplementationOnce(async () => show((sync.snapshot = snap(null, zones))));
      orderZone(sent);
      await vi.waitFor(() => expect(sync.snapshot.zones).toEqual(zones));
      show(sync.snapshot);
      return publishSpellCast.mock.calls;
    };
    expect(await cast({ ...order, entry }, [cloud, fog])).toEqual([[{ ...entry, slotLabel: null, persId: 7 }]]);
    expect(await cast({ ...order, entry }, [cloud, { ...fog, isHidden: true }])).toEqual([]);
    expect(await cast(order, [cloud, fog])).toEqual([]);
    sync.order.mockResolvedValueOnce({ ok: false, message: "Ні" });
    expect(await cast({ ...order, entry }, [cloud, fog])).toEqual([]);
  });

  it("сторінку перезавантажено між відповіддю й знімком: запис у журналі один, команда не йде вдруге", async () => {
    sync.snapshot = snap(null);
    orderZone({ ...order, entry });
    await vi.waitFor(() => expect(sync.refresh).toHaveBeenCalledTimes(1));
    expect(publishSpellCast).not.toHaveBeenCalled();
    await showAfterReload([cloud, fog]);
    await showAfterReload([cloud, fog]);
    expect(publishSpellCast.mock.calls).toEqual([[{ ...entry, slotLabel: null, persId: 7 }]]);
    expect(sync.order).toHaveBeenCalledTimes(1);
    expect(useZoneOrderStore.getState().queue).toEqual([]);
  });

  it.each([["одразу", 0], ["за 11 хвилин", 11 * 60_000]])("сервер поставив зону, а відповідь не дійшла; сторінку відкрито знову %s: один запис і жодної скарги", async (_name, delayMs) => {
    sync.snapshot = snap(null);
    sync.order.mockReturnValueOnce(new Promise(() => {}));
    orderZone({ ...order, entry });
    show((sync.snapshot = snap(null, [cloud, fog])));
    expect(publishSpellCast).not.toHaveBeenCalled();
    vi.advanceTimersByTime(delayMs);
    await showAfterReload([cloud, fog]);
    expect(publishSpellCast).toHaveBeenCalledTimes(1);
    expect(sync.order).toHaveBeenCalledTimes(1);
    expect(hud.getState().problem).toBeNull();
    expect(useZoneOrderStore.getState().queue).toEqual([]);
  });

  it("повтор після втраченої відповіді не вважає власну зону давньою", async () => {
    sync.snapshot = snap(null);
    sync.isTableBusy = true;
    sync.order.mockResolvedValueOnce(null);
    orderZone({ ...order, entry });
    await vi.waitFor(() => expect(hud.getState().retry).not.toBeNull());
    sync.snapshot = snap(null, [cloud, fog]);
    hud.getState().retry!();
    await vi.waitFor(() => expect(publishSpellCast).toHaveBeenCalledTimes(1));
    expect(useZoneOrderStore.getState().queue).toEqual([]);
  });

  it("поставлена зона, яку прибрали до знімка, мовчки забувається", async () => {
    sync.snapshot = snap(null);
    orderZone({ ...order, entry });
    await vi.waitFor(() => expect(useZoneOrderStore.getState().queue).toMatchObject([{ isPlaced: true }]));
    vi.advanceTimersByTime(11 * 60_000);
    await showAfterReload([cloud]);
    expect([publishSpellCast.mock.calls, useZoneOrderStore.getState().queue, hud.getState().problem]).toEqual([[], [], null]);
    expect(sync.order).toHaveBeenCalledTimes(1);
  });

  it("нагадує про початок ходу в зоні раз і забуває з новим ходом; перший знімок мовчить", () => {
    show(snap("hero:1"));
    expect(hud.getState()).toMatchObject({ zones: [cloud], reminders: [] });
    show(snap("hero:2"));
    show(snap("hero:1"));
    expect(hud.getState().reminders).toMatchObject([{ zoneId: 4, actorKey: "hero:1", moment: "start" }]);
    show(snap("hero:1"));
    expect(hud.getState().reminders).toHaveLength(1);
    show(snap("hero:2"));
    expect(hud.getState().reminders).toEqual([]);
  });

  it("зникла зона забирає нагадування, а кінець тривалості сам просить свіжий знімок", () => {
    show(snap("hero:2"));
    show(snap("hero:1"));
    vi.advanceTimersByTime(5400);
    expect(sync.refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(sync.refresh).toHaveBeenCalledTimes(1);
    show(snap("hero:1", []));
    expect(hud.getState().reminders).toEqual([]);
  });
});
