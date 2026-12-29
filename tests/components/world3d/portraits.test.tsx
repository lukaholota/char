// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { foldSidePanel } from "@/components/games/room-tabs";
import { WorldPortraitButton, type WorldPortraits } from "@/components/games/world-portraits";
import { WorldRoom, type WorldRoomProps } from "@/components/games/world3d/WorldRoom";
import type { WorldHudState } from "@/components/games/world3d/session/world-hud-store";

const { openSession, openHeroSheet } = vi.hoisted(() => ({ openSession: vi.fn(), openHeroSheet: vi.fn() }));
vi.mock("@/components/games/world3d/session/world-session", () => ({ WorldSession: { open: openSession } }));
vi.mock("@/components/games/use-room-hero-sheet", () => ({ useRoomHeroSheetOpener: () => openHeroSheet }));
vi.mock("@/components/games/world3d/WorldCards", () => ({ WorldCards: () => null }));
vi.mock("@/components/games/world3d/WorldRail", () => ({ WorldRail: () => null }));
vi.mock("@/components/games/world3d/editor", () => ({ EditorPanels: () => null, WorldEditor: { open: vi.fn() } }));
vi.mock("@/components/games/world3d/actors/actor-label", () => ({ watchLabelSight: () => undefined }));
vi.mock("@/components/games/world3d/actors/label-walls", () => ({ centreInFreeArea: vi.fn() }));

let isDesk = true;
const select = vi.fn();
const startPlacing = vi.fn();
const goToActor = vi.fn();
const HEROES = [{ heroId: 1, userId: 1, role: "PLAYER", persId: 5, persName: "Каель" }, { heroId: 2, userId: 2, role: "PLAYER", persId: 6, persName: "Торвальд" }]
  .map((hero) => ({ ...hero, lifeState: { kind: "up" }, heroState: null, conditions: { conditions: [], exhaustionLevel: 0 } }));
const buildCreature = (id: number, creatureKey: string | null) => ({ id, creatureKey, label: `Істота ${id}`, playerLabel: `Істота ${id}`, imageUrl: null, conditions: { conditions: [], exhaustionLevel: 0 }, hitPoints: null });

beforeEach(() => {
  isDesk = true;
  [select, startPlacing, goToActor, openHeroSheet, openSession].forEach((spy) => spy.mockReset());
  foldSidePanel(false);
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: isDesk && query.includes("min-width"), addEventListener() {}, removeEventListener() {} }));
});
afterEach(cleanup);

async function openRoom(role: "GM" | "PLAYER", room: { isFullscreen?: boolean; isBeside?: boolean } = {}) {
  let hud!: WorldPortraits["hud"];
  openSession.mockImplementation(async (props: { hud: WorldPortraits["hud"] }) => {
    hud = props.hud;
    hud.setState({ phase: "ready", actors: [{ key: "hero:1" }, { key: "creature:4" }, { key: "creature:5" }] as never });
    return { context: { stage: {} }, sync: { snapshot: {}, document: {} }, stage: { rig: { want: { yaw: 0, pitch: 0, distance: 1, target: { clone: () => ({ x: 0, z: 0 }) } } } }, hands: { select, startPlacing }, navigator: { goToActor }, wake() {}, dispose() {}, refresh() {}, showPeople() {}, limitFrames() {}, startCast() {} };
  });
  let portraits: WorldPortraits | null = null;
  const onBeside = vi.fn();
  const view = { id: 1, myRole: role, myUserId: 1, myPersIds: [5], isArchived: false, members: HEROES, creatures: [buildCreature(4, "goblin"), buildCreature(5, null)], combat: null, canBuildWorlds: false };
  const props = { view, world: {}, snapshot: {}, isFullscreen: false, isBeside: false, ...room, onBeside, onFullscreen: vi.fn(), onFail: vi.fn(), onExit: vi.fn(), onPortraits: (next: WorldPortraits | null) => { portraits = next; } };
  render(<WorldRoom {...props as unknown as WorldRoomProps} />);
  await vi.waitFor(() => expect(portraits).not.toBeNull());
  const set = (state: Partial<WorldHudState>) => act(() => hud.setState(state));
  return { portraits: portraits!, onBeside, set, pick: (key: string) => set({ picked: { key } } as Partial<WorldHudState>), readCard: () => hud.getState().openCardId };
}

describe("портрет над 3D-світом", () => {
  it("вибирає, веде камеру й показує аркуш героя чи статблок істоти збоку", async () => {
    const { portraits, readCard } = await openRoom("GM");
    act(() => portraits.open(portraits.findHeroKey(5)));
    expect([select.mock.calls, goToActor.mock.calls, openHeroSheet.mock.calls, readCard()]).toEqual([[["hero:1"]], [["hero:1"]], [[5]], null]);
    act(() => portraits.open("creature:4"));
    expect([goToActor.mock.lastCall, readCard()]).toEqual([["creature:4"], 4]);
  });

  it("на вузькому екрані лише вибирає й веде камеру", async () => {
    isDesk = false;
    const { portraits, readCard } = await openRoom("GM");
    act(() => portraits.open("hero:1"));
    act(() => portraits.open("creature:4"));
    expect([goToActor.mock.calls.length, openHeroSheet.mock.calls, readCard()]).toEqual([2, [], null]);
  });

  it("під час прицілювання вибір і картка не змінюються", async () => {
    const { portraits, set, readCard } = await openRoom("GM");
    set({ aim: {} as never });
    act(() => portraits.open("creature:4"));
    expect([select.mock.calls, goToActor.mock.calls, readCard()]).toEqual([[], [["creature:4"]], null]);
  });

  it("героя поза сценою майстер ставить, а гравець чужого аркуша не відкриває", async () => {
    const master = await openRoom("GM");
    act(() => master.portraits.open("hero:2"));
    expect(startPlacing).toHaveBeenCalledWith("hero:2");
    cleanup();
    const player = await openRoom("PLAYER");
    act(() => player.portraits.open("hero:2"));
    expect([startPlacing.mock.calls.length, player.portraits.canPlace, openHeroSheet.mock.calls]).toEqual([1, false, []]);
  });

  it("кнопка каже, що станеться", async () => {
    const { portraits, set } = await openRoom("GM");
    set({ selectedKey: "hero:1" });
    render(<>{(["hero:1", "hero:2"] as const).map((key) => <WorldPortraitButton key={key} portraits={portraits} actorKey={key} name={key}>…</WorldPortraitButton>)}</>);
    expect(screen.getByRole("button", { name: "Вибрати «hero:1»" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Поставити «hero:2» на сцену" }));
    expect(startPlacing).toHaveBeenCalledWith("hero:2");
  });
});

describe("клік по фігурі", () => {
  it("майстрові змінює картку збоку, а гравцеві показує лише свій аркуш і статблок, відкритий йому", async () => {
    const master = await openRoom("GM");
    master.pick("hero:2");
    master.pick("creature:5");
    expect([openHeroSheet.mock.calls, master.readCard()]).toEqual([[[6]], 5]);
    cleanup();
    openHeroSheet.mockClear();
    const player = await openRoom("PLAYER");
    player.pick("hero:2");
    player.pick("creature:5");
    expect([openHeroSheet.mock.calls, player.readCard()]).toEqual([[], null]);
    player.pick("creature:4");
    expect(player.readCard()).toBe(4);
    player.pick("hero:1");
    expect(openHeroSheet).toHaveBeenCalledWith(5);
  });

  it("згорнутої колонки й світу на весь екран сам не чіпає, а портрет ставить колонку поруч", async () => {
    const whole = await openRoom("GM", { isFullscreen: true });
    whole.pick("creature:4");
    expect([whole.readCard(), whole.onBeside.mock.calls]).toEqual([null, []]);
    act(() => whole.portraits.open("creature:4"));
    expect([whole.readCard(), whole.onBeside.mock.calls]).toEqual([4, [[true]]]);
    cleanup();
    foldSidePanel(true);
    const folded = await openRoom("GM");
    folded.pick("creature:4");
    expect(folded.readCard()).toBeNull();
  });
});
