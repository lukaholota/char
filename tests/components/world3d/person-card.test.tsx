// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PersonCard } from "@/components/games/world3d/PersonCard";
import { createWorldHudStore } from "@/components/games/world3d/session/world-hud-store";
import { toMm } from "@/rules/world3d/units";

vi.mock("@/lib/actions/game-area-spells", () => ({ listSummonSpellsAction: vi.fn() }));
vi.mock("@/lib/actions/game-sessions", () => ({ setRoomHeroCutoutAction: vi.fn(), changeHeroConditionsAction: vi.fn() }));
vi.mock("@/lib/actions/game-token-images", () => ({ setHeroTokenImagesAction: vi.fn(), uploadTokenImageAction: vi.fn(), deleteTokenImageAction: vi.fn() }));
vi.mock("@/lib/actions/game-image-library", () => ({ createImageFolderAction: vi.fn(), moveLibraryImageAction: vi.fn() }));
vi.mock("@/components/no-ai/NoAiModeProvider", async (load) => ({ ...(await load<object>()), useModeRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));

afterEach(cleanup);

const showEagle = (dashes: number, walkFeet = 10, lifeState: object = { kind: "up" }) => {
  const send = vi.fn();
  const hud = createWorldHudStore();
  const [walk, fly] = [toMm(walkFeet) * (1 + dashes), toMm(80) * (1 + dashes)];
  hud.setState({
    turn: { key: "hero:1", spentMm: toMm(5), dashes },
    actors: [{ key: "hero:1", canMove: true, ability: { strength: 10, ownSpeeds: [], budgetsMm: { walk, climb: walk, swim: walk, jump: walk, fly } } }] as never,
  });
  const member = { heroId: 1, userId: 1, role: "PLAYER", persId: 5, persName: "Каель", lifeState, heroState: null, conditions: { conditions: ["prone"], exhaustionLevel: 2 } };
  const view = { members: [member], creatures: [], combat: null, myUserId: 1, myPersIds: [5], myRole: "PLAYER", isArchived: false };
  render(<PersonCard view={view as never} actorKey="hero:1" session={{ hands: { send }, wake: vi.fn(), context: { host: document.body } } as never} hud={hud} sheet={{ isWide: false, canOpen: () => false, open: vi.fn(), openPicked: vi.fn() }} />);
  return send;
};

it("картка називає стани й рух для ходьби та польоту", () => {
  showEagle(1);
  expect(screen.getByText("Рух до кінця ходу: 15 фт, політ 155 фт")).toBeTruthy();
  expect(screen.getByText(/Виснажений 2/)).toBeTruthy();
});

it("у свій хід можна підвестися й зробити «Ривок»", () => {
  const send = showEagle(0);
  fireEvent.click(screen.getByRole("button", { name: "Підвестися −5 фт" }));
  fireEvent.click(screen.getByRole("button", { name: "Ривок +10 фт" }));
  expect(send.mock.calls.map(([order]) => order.change)).toEqual(["stand", "dash"]);
});

it("лежачому без швидкості картка каже, чому він не підведеться", () => {
  showEagle(0, 0);
  expect(screen.getByText("Швидкість 0: підвестися не вийде")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Підвестися/ })).toBeNull();
});

it("стани свого героя змінюються тут-таки, без пласкої мапи", () => {
  showEagle(0);
  fireEvent.click(screen.getByRole("button", { name: "Стани" }));
  expect(screen.getByRole("dialog", { name: "Каель: стани" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Повалений" }).getAttribute("aria-pressed")).toBe("true");
});

it("за умирущого картка каже, скільки вже рятунків від смерті, і не пропонує руху", () => {
  showEagle(0, 10, { kind: "dying", successes: 1, failures: 2 });
  expect(screen.getByText("без тями, кидки смерті: успіхів 1 з 3, провалів 2 з 3")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Ривок|Підвестися/ })).toBeNull();
});

it.each([["portal", "Увійти в портал"], ["descent", "Спуститися"], ["exit", "Попросити перейти"]] as const)("у зоні %s герой має кнопку «%s»", (use, label) => {
  const send = vi.fn();
  const hud = createWorldHudStore();
  hud.setState({ actors: [{ key: "hero:1", canMove: true, at: [0, 0, 0] }] as never, nodes: [{ id: "gate", kind: "zone", at: [0, 0, 0], yaw: 0, size: [2000, 2000, 2000], use }] });
  const member = { heroId: 1, userId: 1, role: "PLAYER", persId: 5, persName: "Каель", lifeState: { kind: "up" }, heroState: null, conditions: { conditions: [] } };
  const view = { members: [member], creatures: [], combat: null, myUserId: 1, myPersIds: [5], myRole: "PLAYER", isArchived: false };
  render(<PersonCard view={view as never} actorKey="hero:1" session={{ hands: { send }, wake: vi.fn(), context: { host: document.body } } as never} hud={hud} sheet={{ isWide: false, canOpen: () => false, open: vi.fn(), openPicked: vi.fn() }} />);
  fireEvent.click(screen.getByRole("button", { name: label }));
  expect(send).toHaveBeenCalledWith({ kind: "pass", actor: { kind: "hero", memberId: 1 }, zoneId: "gate" });
});

const showWolf = (room: { myRole: "GM" | "PLAYER"; isArchived: boolean }) => {
  const hud = createWorldHudStore();
  hud.setState({ actors: [{ key: "creature:4", canMove: room.myRole === "GM", size: "MEDIUM" }] as never });
  const creature = { id: 4, creatureKey: "wolf", label: "Вовк", statblockName: "Вовк", playerLabel: "Вовк", tokenSize: "medium", customImageKey: null, imageUrl: null, conditions: { conditions: [], exhaustionLevel: 0 }, hitPoints: null };
  const view = { id: 1, viewedSceneId: 2, members: [], creatures: [creature], combat: null, myUserId: 1, myPersIds: [], ...room };
  render(<PersonCard view={view as never} actorKey="creature:4" session={{ hands: { send: vi.fn() }, wake: vi.fn(), context: { host: document.body } } as never} hud={hud} sheet={{ isWide: false, canOpen: () => false, open: vi.fn(), openPicked: vi.fn() }} />);
};
it("вигляд істоти змінює лише майстер живої кімнати", () => {
  for (const [room, isShown] of [[{ myRole: "GM", isArchived: false }, true], [{ myRole: "PLAYER", isArchived: false }, false], [{ myRole: "GM", isArchived: true }, false]] as const) {
    showWolf(room);
    expect(screen.getByText("Вовк")).toBeTruthy();
    expect(Boolean(screen.queryByRole("button", { name: "Вигляд у 3D" }))).toBe(isShown);
    cleanup();
  }
});

it("майстер з картки героя відкриває аркуш, переставляє й прибирає зі сцени; чужому гравцеві цих кнопок немає", () => {
  const hud = createWorldHudStore();
  hud.setState({ actors: [{ key: "hero:1", canMove: true }] as never });
  const [open, send, startPlacing] = [vi.fn(), vi.fn(), vi.fn()];
  const member = { heroId: 1, userId: 1, role: "PLAYER", persId: 5, persName: "Каель", lifeState: { kind: "up" }, heroState: null, conditions: { conditions: [], exhaustionLevel: 0 } };
  const show = (myRole: string) => {
    const view = { id: 1, viewedSceneId: 2, members: [member], creatures: [], combat: null, myUserId: 9, myPersIds: [], myRole, isArchived: false };
    render(<PersonCard view={view as never} actorKey="hero:1" session={{ hands: { send, startPlacing }, wake: vi.fn(), context: { host: document.body } } as never} hud={hud} sheet={{ isWide: true, canOpen: () => myRole === "GM", open, openPicked: vi.fn() }} />);
  };
  show("GM");
  for (const name of ["Картка", "Переставити", "Прибрати зі сцени"]) fireEvent.click(screen.getByRole("button", { name }));
  expect([open.mock.calls, startPlacing.mock.calls, send.mock.calls]).toEqual([[["hero:1"]], [["hero:1"]], [[{ kind: "remove", actor: { kind: "hero", memberId: 1 } }]]]);
  expect(screen.getByRole("button", { name: /Підсвітити/ }).getAttribute("aria-pressed")).toBe("false");
  cleanup();
  show("PLAYER");
  expect(screen.queryByRole("button", { name: /Картка|Переставити|Прибрати|Підсвітити/ })).toBeNull();
});
