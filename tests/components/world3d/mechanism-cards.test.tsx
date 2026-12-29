// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MechanismCards } from "@/components/games/world3d/MechanismCards";
import { createWorldHudStore } from "@/components/games/world3d/session/world-hud-store";
import { describeTrap } from "@/components/games/world3d/trap-answer";
import { parseGameRollDraft } from "@/server/game-sessions/parse-game-roll-draft";
import type { TrapState, ZoneNode, ZoneTrap } from "@/rules/world3d/nodes";

const calls = vi.hoisted(() => ({ roll: vi.fn(async (_target: object, _roll: object, _key: string) => true), toggle: vi.fn(async () => true), activate: vi.fn(async () => ({ ok: true })), refresh: vi.fn() }));
vi.mock("@/lib/actions/game-sessions", () => ({ activateGameSceneAction: calls.activate }));
vi.mock("@/lib/components/game/game-roll-publisher", async (load) => ({ ...(await load<object>()), sendGameRoll: calls.roll, findMyRollVisibility: () => "PUBLIC" }));
vi.mock("@/components/games/use-token-conditions", () => ({ useTokenConditionChanges: () => calls.toggle }));
vi.mock("@/components/no-ai/NoAiModeProvider", async (load) => ({ ...(await load<object>()), useModeRouter: () => ({ refresh: calls.refresh }) }));

beforeEach(() => { for (const call of Object.values(calls)) call.mockReset(); calls.roll.mockResolvedValue(true); calls.toggle.mockResolvedValue(true); calls.activate.mockResolvedValue({ ok: true }); });
afterEach(cleanup);

const SPIKES: ZoneTrap = { save: "DEX", dc: 13, damage: { count: 2, sides: 10, bonus: 3, type: "POISON" }, condition: "poisoned", isHalfOnSave: true };
const buildZone = (id: string, rest: Partial<ZoneNode>): ZoneNode => ({ id, kind: "zone", at: [0, 0, 0], yaw: 0, size: [2000, 2000, 2000], use: "trap", ...rest });

function openTable({ trap = SPIKES as ZoneTrap | undefined, state = null as TrapState | null, requests = {} as Record<string, string> } = {}) {
  const send = vi.fn(async (_order: object) => true);
  const hud = createWorldHudStore();
  hud.setState({
    nodes: [buildZone("trap", { name: "Шипи", trap }), buildZone("exit", { use: "exit", target: { scene: 7 } }), buildZone("lost", { use: "exit", target: { scene: 99 } })],
    runtime: { openings: {}, lights: {}, traps: state ? { trap: state } : {}, requests } as never,
    actors: [{ key: "hero:1", at: [0, 0, 0] }, { key: "hero:2", at: [0, 0, 0] }] as never,
  });
  const buildMember = (heroId: number, persName: string) => ({ heroId, persId: heroId + 4, userId: heroId, role: "PLAYER", persName, lifeState: { kind: "up" }, heroState: null, conditions: { conditions: ["prone"] } });
  const view = { id: 9, viewedSceneId: 4, myRole: "GM", myPersIds: [], members: [{ ...buildMember(3, "Майстер"), role: "GM", persId: null }, buildMember(1, "Каель"), buildMember(2, "Торвальд"), { ...buildMember(4, "Лінда"), userId: 3, role: "GM" }], creatures: [], combat: null, scenes: [{ id: 7, name: "Підземелля" }] };
  render(<MechanismCards view={view as never} hud={hud} session={{ hands: { send } } as never} />);
  return send;
}
const CALL = "3f2a9b10-7c4d-4e21-9a55-0123456789ab";
const waiting: TrapState = { state: "waiting", actors: ["hero:1"], callId: CALL };
const SPRUNG = { kind: "trap", zoneId: "trap", answer: "sprung" };
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("картка каже, хто ступив і що задано; «Застосувати» кидає шкоду й просить ряткидок у цілі", async () => {
  const send = openTable({ state: waiting });
  expect(screen.getByText("Шипи: Каель на межі")).toBeTruthy();
  press("Застосувати");
  await waitFor(() => expect(send).toHaveBeenCalledWith(SPRUNG));
  expect(calls.roll).toHaveBeenCalledTimes(1);
  const [target, roll, key] = calls.roll.mock.calls[0];
  expect(target).toMatchObject({ sessionId: 9, heroPersId: 5, creatureId: null });
  expect(roll).toMatchObject({ label: expect.stringContaining("Шипи"), kind: "damage", roll: { bonus: 3 }, save: { dc: 13, effect: { ability: "DEX", isHalfOnSave: true, condition: "poisoned" } } });
  expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  expect(calls.toggle).not.toHaveBeenCalled();
});

it("без ряткидка стан накладається одразу, без чисел нічого не кидається", async () => {
  openTable({ state: waiting, trap: { condition: "restrained" } });
  press("Застосувати");
  await waitFor(() => expect(calls.toggle).toHaveBeenCalledWith({ kind: "hero", id: 1 }, expect.anything(), { kind: "toggle", condition: "restrained", isActive: true }));
  expect(calls.roll).not.toHaveBeenCalled();
});

it("шкоду без виду з ряткидком сервер приймає", async () => {
  openTable({ state: waiting, trap: { save: "DEX", dc: 13, damage: { count: 2, sides: 6 } } });
  press("Застосувати");
  await waitFor(() => expect(calls.roll).toHaveBeenCalledTimes(1));
  const request = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 422 }));
  const { sendGameRoll } = await vi.importActual<typeof import("@/lib/components/game/game-roll-publisher")>("@/lib/components/game/game-roll-publisher");
  await sendGameRoll(...(calls.roll.mock.calls[0] as Parameters<typeof sendGameRoll>));
  const body: unknown = JSON.parse(String(request.mock.calls[0][1]?.body));
  request.mockRestore();
  expect(parseGameRollDraft(body)).toMatchObject({ draft: { roll: { groups: [{ sides: 6 }] }, saves: { persIds: [5], dc: 13, effect: { ability: "DEX", damageType: null, isHalfOnSave: false } } } });
});

it("ряткидок без шкоди теж іде цілі", async () => {
  openTable({ state: waiting, trap: { save: "CON", dc: 11, condition: "poisoned" } });
  press("Застосувати");
  await waitFor(() => expect(calls.roll).toHaveBeenCalledTimes(1));
  expect(calls.roll.mock.calls[0][1]).toMatchObject({ kind: null, save: { dc: 11, effect: { damageType: null, condition: "poisoned" } } });
});

it("доки кидок не дійшов, пастка не спрацювала: картка лишається, а повтор іде з тим самим ключем", async () => {
  calls.roll.mockResolvedValueOnce(false);
  const send = openTable({ state: waiting });
  press("Застосувати");
  await waitFor(() => expect(calls.roll).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.getByRole("button", { name: "Застосувати" })).toHaveProperty("disabled", false));
  expect(send).not.toHaveBeenCalled();
  press("Застосувати");
  await waitFor(() => expect(send).toHaveBeenCalledWith(SPRUNG));
  expect(calls.roll.mock.calls[1][2]).toBe(calls.roll.mock.calls[0][2]);
});

it("стан не накладено — пастка теж не спрацювала", async () => {
  calls.toggle.mockResolvedValueOnce(false);
  const send = openTable({ state: waiting, trap: { condition: "restrained" } });
  press("Застосувати");
  await waitFor(() => expect(calls.toggle).toHaveBeenCalled());
  await waitFor(() => expect(screen.getByRole("button", { name: "Застосувати" })).toHaveProperty("disabled", false));
  expect(send).not.toHaveBeenCalled();
});

it("шкода й ряткидок — окремо кожному, кого спинено", async () => {
  const send = openTable({ state: { ...waiting, actors: ["hero:1", "hero:2"] } });
  expect(screen.getByText("Шипи: Каель, Торвальд на межі")).toBeTruthy();
  press("Застосувати");
  await waitFor(() => expect(send).toHaveBeenCalledWith(SPRUNG));
  expect(calls.roll.mock.calls.map(([target]) => (target as { heroPersId: number }).heroPersId)).toEqual([5, 6]);
  expect(new Set(calls.roll.mock.calls.map(([, , key]) => key)).size).toBe(2);
});

it("учасника прибрали: застосувати нема до кого, решта відповідей лишається", () => {
  openTable({ state: { ...waiting, actors: ["creature:77"] } });
  expect(screen.getByText("Шипи: учасника вже немає")).toBeTruthy();
  expect(screen.getAllByRole("button").map(({ textContent }) => textContent)).toEqual(["Не спрацювала", "Зарядити знову", "Пастки: 1"]);
});

it.each([["Не спрацювала", "missed"], ["Зарядити знову", "rearm"]])("«%s» нічого не кидає", (label, answer) => {
  const send = openTable({ state: waiting });
  press(label);
  expect(send).toHaveBeenCalledWith({ kind: "trap", zoneId: "trap", answer });
  expect(calls.roll).not.toHaveBeenCalled();
});

it("зі списку пастку показують гравцям або заряджають знову", () => {
  const send = openTable();
  press("Пастки: 1");
  press("Показати гравцям");
  expect(send).toHaveBeenCalledWith({ kind: "trap", zoneId: "trap", answer: "show" });
  expect(calls.roll).not.toHaveBeenCalled();
  cleanup();
  const sendLater = openTable({ state: { state: "sprung" } });
  press("Пастки: 1");
  press("Зарядити знову");
  expect(sendLater).toHaveBeenCalledWith({ kind: "trap", zoneId: "trap", answer: "rearm" });
});

it("прохання перейти — одне на вихід; згода переводить стіл і прибирає його", async () => {
  const send = openTable({ requests: { "hero:1": "exit", "hero:2": "exit" } });
  expect(screen.getByText("Просять перейти до «Підземелля»: Каель, Торвальд")).toBeTruthy();
  expect(screen.getByText("Підуть усі гравці: Каель, Торвальд, Лінда")).toBeTruthy();
  press("Перевести всіх гравців");
  await waitFor(() => expect(send).toHaveBeenCalledWith({ kind: "pass-close", zoneId: "exit" }));
  expect(calls.activate).toHaveBeenCalledWith(9, 7);
});

it("коли сцени вже немає, прохання можна лише відхилити", () => {
  const send = openTable({ requests: { "hero:1": "lost" } });
  expect(screen.queryByRole("button", { name: "Перевести всіх гравців" })).toBeNull();
  press("Відхилити");
  expect(send).toHaveBeenCalledWith({ kind: "pass-close", zoneId: "lost" });
});

it("опис пастки — лише те, що задав майстер", () => {
  expect([describeTrap({}), describeTrap({ save: "DEX", dc: 12 }).includes("12"), describeTrap({ damage: { count: 1, sides: 6 } })]).toEqual(["", true, "1к6 шкоди"]);
});
