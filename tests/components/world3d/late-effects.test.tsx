import { Group, Scene } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { EffectCue, SustainedAura } from "@/components/games/world3d/effects/effect-cue";
import { LateEffects } from "@/components/games/world3d/session/late-effects";
import type { WorldBase } from "@/components/games/world3d/session/world-extension";
import type { StandingZone } from "@/rules/world3d/spells/zone-looks";

const { code, openEffects, offerReopeningOnce, player } = vi.hoisted(() => ({
  code: { lost: null as Error | null },
  openEffects: vi.fn(), offerReopeningOnce: vi.fn(),
  player: { isReady: vi.fn(), prepare: vi.fn(), play: vi.fn(), sustain: vi.fn(), standZones: vi.fn(), update: vi.fn(), clear: vi.fn(), dispose: vi.fn() },
}));
vi.mock("@/components/games/world3d/effects/open-effects", () => ({
  get openEffects() {
    if (code.lost) throw code.lost;
    return openEffects;
  },
}));
vi.mock("@/lib/offline/offer-reopening", () => ({ offerReopeningOnce }));

const LOST = new Error("Failed to load chunk /_next/static/chunks/a.js from module 1");
const CUE = {} as EffectCue;
const settlePart = vi.fn();
const scene = new Scene();
const wake = vi.fn();
const open = () => new LateEffects({ stage: { scene, settlePart }, wake } as unknown as WorldBase);

beforeEach(() => {
  openEffects.mockReturnValue(player);
  player.isReady.mockReturnValue(true);
  code.lost = null;
  scene.clear();
  settlePart.mockResolvedValue(undefined);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.resetAllMocks(); });

it("до приїзду показ іде без ефектів, а зони й аури ставить уже готовий програвач", async () => {
  const effects = open();
  expect([effects.isReady(), effects.update(0.1), effects.prepare(CUE)]).toEqual([false, false, { windup: 0, impact: 0, sounds: [] }]);
  expect(effects.play(CUE)).toMatchObject({ impact: 0, end: 0 });
  effects.play(CUE).cancel();
  effects.standZones([]);
  await effects.load();
  expect(wake).toHaveBeenCalled();
  expect(effects.isReady()).toBe(true);
  effects.standZones([]);
  effects.sustain([]);
  expect([player.standZones.mock.lastCall, player.sustain.mock.lastCall]).toEqual([[[]], [[]]]);
});

it("поки програвач гріється, кадри він отримує, а зони, аури й показ чекають", async () => {
  player.isReady.mockReturnValue(false);
  const effects = open();
  await effects.load();
  effects.update(0.1);
  effects.standZones([]);
  effects.sustain([]);
  expect([effects.isReady(), player.update.mock.calls.length, player.standZones.mock.calls.length, player.sustain.mock.calls.length]).toEqual([false, 1, 0, 0]);
});

it("давно чинним програвач лічить лише те, що стояло при вході: накладене, поки код їхав, іде другим переліком", async () => {
  const [old, gone, fresh] = [{ id: 1 }, { id: 2 }, { id: 3 }] as StandingZone[];
  const [bless, haste] = [{ key: "hero:1", spell: "bless", ruleset: "RULES_2014" }, { key: "hero:1", spell: "haste", ruleset: "RULES_2014" }] as SustainedAura[];
  const effects = open();
  effects.standZones([old, gone]);
  effects.sustain([bless]);
  await effects.load();
  effects.standZones([old, fresh]);
  effects.sustain([bless, haste]);
  expect(player.standZones.mock.calls).toEqual([[[old]], [[old, fresh]]]);
  expect(player.sustain.mock.calls).toEqual([[[bless]], [[bless, haste]]]);
});

it("обірваний код: гра йде далі без ефектів, гравцеві пропонуємо відкрити сторінку, у консолі запис", async () => {
  const complain = vi.spyOn(console, "error").mockImplementation(() => undefined);
  code.lost = LOST;
  const effects = open();
  await effects.load();
  expect([effects.isReady(), effects.play(CUE).impact, effects.prepare(CUE).windup]).toEqual([true, 0, 0]);
  expect(complain).toHaveBeenCalledOnce();
  expect(offerReopeningOnce.mock.calls).toEqual([["Закляття спрацьовують, але без видимих ефектів і звуку."]]);
});

it("вихід, поки ефекти готуються, прибирає їх і нічого не показує", async () => {
  let finishShaders = () => {};
  settlePart.mockReturnValue(new Promise<void>((resolve) => { finishShaders = resolve; }));
  const effects = open();
  const loading = effects.load();
  await vi.waitFor(() => expect(settlePart).toHaveBeenCalled());
  effects.dispose();
  expect(player.dispose).toHaveBeenCalledOnce();
  finishShaders();
  await loading;
  effects.update(0.1);
  expect(player.update).not.toHaveBeenCalled();
});

it("чекаємо лише на програми самих ефектів: решта світу вже зібрана", async () => {
  const [world, spark] = [new Group(), new Group()];
  scene.add(world);
  openEffects.mockImplementation(() => { scene.add(spark); return player; });
  await open().load();
  expect(settlePart.mock.calls).toEqual([[[spark]]]);
});

it("зона чи аура вже стоїть при вході: код їде до першого кадру, і вони не чекають кінця прогріву", async () => {
  player.isReady.mockReturnValue(false);
  const effects = open();
  const [standing, aura] = [{ id: 4 } as StandingZone, { key: "hero:5" } as SustainedAura];
  effects.standZones([standing]);
  effects.sustain([aura]);
  await effects.loadStanding();
  effects.standZones([standing]);
  effects.sustain([aura]);
  expect([player.standZones.mock.lastCall, player.sustain.mock.lastCall]).toEqual([[[standing]], [[aura]]]);
  expect(effects.isReady()).toBe(false);
  await effects.load();
  expect(openEffects).toHaveBeenCalledOnce();
});

it("при вході нічого не стоїть: перший кадр коду ефектів не чекає, а накладене згодом чекає прогріву", async () => {
  player.isReady.mockReturnValue(false);
  const effects = open();
  effects.standZones([]);
  effects.sustain([]);
  await effects.loadStanding();
  expect(openEffects).not.toHaveBeenCalled();
  await effects.load();
  effects.standZones([{ id: 4 } as StandingZone]);
  expect(player.standZones).not.toHaveBeenCalled();
});

it.each([
  ["уже їде код", [{ id: 1 }] as StandingZone[]],
  ["ще нічого не стоїть", []],
])("зона, поставлена під час завантаження гравця, не губиться: %s", async (_, atEntry) => {
  let warm = false;
  player.isReady.mockImplementation(() => warm);
  const effects = open();
  const now = [...atEntry, { id: 2 } as StandingZone];
  effects.standZones(atEntry);
  const entering = effects.loadStanding();
  effects.standZones(now);
  await entering;
  await effects.load();
  warm = true;
  effects.standZones(now);
  expect(player.standZones.mock.calls).toEqual([[atEntry], [now]]);
});

/// Мережа обриває файл: insist просить його знову через 5 с і ще через 20 с, тож на шостій секунді ефектів ще немає.
async function enterWithStuckEffects(standing: StandingZone) {
  vi.useFakeTimers();
  code.lost = new Error("Мережа зникла");
  const effects = open();
  const entered = vi.fn();
  effects.standZones([standing]);
  void effects.loadStanding().then(entered);
  await vi.advanceTimersByTimeAsync(5_999);
  expect(entered).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(entered).toHaveBeenCalledOnce();
  expect([effects.isReady(), effects.play(CUE).impact, offerReopeningOnce.mock.calls.length]).toEqual([false, 0, 0]);
  return effects;
}

it("зона стоїть, а ефекти не їдуть: вхід чекає 6 с, далі зона вмикається сама після прогріву й без повідомлення", async () => {
  const complain = vi.spyOn(console, "error").mockImplementation(() => undefined);
  let isWarm = false;
  player.isReady.mockImplementation(() => isWarm);
  const standing = { id: 4 } as StandingZone;
  const effects = await enterWithStuckEffects(standing);
  code.lost = null;
  await vi.advanceTimersByTimeAsync(20_000);
  expect([openEffects.mock.calls.length, wake.mock.calls.length]).toEqual([1, 1]);
  const now = [standing, { id: 5 } as StandingZone];
  effects.standZones(now);
  expect(player.standZones).not.toHaveBeenCalled();
  isWarm = true;
  effects.standZones(now);
  expect(player.standZones.mock.calls).toEqual([[[standing]], [now]]);
  expect([complain.mock.calls.length, offerReopeningOnce.mock.calls.length]).toEqual([0, 0]);
});

it("ефекти обірвалися вже після входу: повідомлення одне, другого не буде й від повторного запиту", async () => {
  const complain = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const effects = await enterWithStuckEffects({ id: 4 } as StandingZone);
  code.lost = LOST;
  await vi.advanceTimersByTimeAsync(20_000);
  await effects.load();
  expect([effects.isReady(), complain.mock.calls.length, offerReopeningOnce.mock.calls.length]).toEqual([true, 1, 1]);
});
