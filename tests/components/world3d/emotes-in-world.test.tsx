// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { showActorEmote } from "@/lib/components/game/live-actor-emotes";
import { readWorldQuality, readWorldTuning } from "@/components/games/world-client";
import { LEANS } from "@/components/games/world3d/actors/portrait-figure";
import { openEmoteWatch } from "@/components/games/world3d/session/emote-watch";
import { createWorldHudStore } from "@/components/games/world3d/session/world-hud-store";
import type { WorldSession } from "@/components/games/world3d/session/world-session";
import { WorldRail } from "@/components/games/world3d/WorldRail";
import { EMOTES } from "@/rules/world3d/emotes";
import type { GameSessionView } from "@/server/db/game-sessions";

const { toast } = vi.hoisted(() => ({ toast: { info: vi.fn(), error: vi.fn() } }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/components/games/AddMapCreaturesDialog", () => ({ AddMapCreaturesDialog: () => null }));
vi.mock("@/components/games/QuickNpcDialog", () => ({ QuickNpcDialog: () => null }));
vi.mock("@/components/games/world3d/sound/SoundPanel", () => ({ SoundPanel: () => null }));

const send = vi.fn(async (_path: string, _init: { body: string }) => ({ ok: true }));
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  vi.stubGlobal("fetch", send);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useGameSessionLiveStore.setState({ sessionId: null });
});

describe("кнопка «Емоції»", () => {
  const ready = { key: "hero:4", view: { canMove: true }, person: { isDown: false, conditions: [] as string[] } };
  const showRail = (mover: object | null, isArchived = false) => render(
    <WorldRail view={{ id: 7, myRole: "PLAYER", isArchived } as GameSessionView} session={{ hands: { findMover: () => mover }, navigator: { keepsBuildings: false }, stage: { world: { isUnderground: false } }, wake: () => {} } as unknown as WorldSession} hud={createWorldHudStore()} choice={{ quality: readWorldQuality(), tuning: readWorldTuning() }} onChoice={vi.fn()} isFullscreen={false} onFullscreen={vi.fn()} onExit={vi.fn()} isTight={false} isUnderStrip={false} />);
  const press = () => fireEvent.click(screen.getByRole("button", { name: "Емоції" }));

  it("відкриває коло, і вибір іде до кімнати за фігуру, що була вибрана", async () => {
    showRail(ready);
    press();
    fireEvent.click(await screen.findByRole("button", { name: "Уклін" }));
    expect(send.mock.calls[0][0]).toBe("/api/game-sessions/7/emote");
    expect(JSON.parse(send.mock.calls[0][1].body)).toEqual({ key: "hero:4", emote: "bow" });
    expect(screen.queryByRole("dialog", { name: "Емоції" })).toBeNull();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("звʼязку немає — гравець дізнається", async () => {
    send.mockRejectedValueOnce(new Error("offline"));
    showRail(ready);
    press();
    fireEvent.click(await screen.findByRole("button", { name: "Лайк" }));
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith("Не вдалося показати емоцію. Спробуйте ще раз"));
  });

  it.each([
    ["нікого не вибрано", null, "Спершу виберіть, хто покаже емоцію"],
    ["без свідомості", { ...ready, person: { isDown: true, conditions: [] } }, "Зараз не може діяти"],
    ["паралізований", { ...ready, person: { isDown: false, conditions: ["paralyzed"] } }, "Зараз не може діяти"],
  ])("%s — пояснення замість кола", (_name, mover, message) => {
    showRail(mover);
    press();
    expect(toast.info).toHaveBeenCalledWith(message);
    expect(screen.queryByRole("dialog", { name: "Емоції" })).toBeNull();
  });

  it("у закритій кімнаті кнопки немає", () => {
    showRail(ready, true);
    expect(screen.queryByRole("button", { name: "Емоції" })).toBeNull();
  });
});

it("кожен сигнал кімнати — один рух фігури, навіть однаковий двічі; чужа кімната й невідома емоція мовчать", () => {
  useGameSessionLiveStore.setState({ sessionId: 7 });
  const [crew, wake] = [{ act: vi.fn() }, vi.fn()];
  const watch = openEmoteWatch({ crew, wake } as unknown as Parameters<typeof openEmoteWatch>[0]);
  act(() => {
    showActorEmote(7, { key: "hero:4", emote: "bow" });
    showActorEmote(7, { key: "hero:4", emote: "bow" });
    showActorEmote(8, { key: "hero:4", emote: "bow" });
    showActorEmote(7, { key: "hero:4", emote: "wink" });
  });
  expect(crew.act.mock.calls).toEqual([["hero:4", "bow", null], ["hero:4", "bow", null]]);
  expect(wake).toHaveBeenCalledTimes(2);
  watch.dispose();
  showActorEmote(7, { key: "hero:4", emote: "dance" });
  expect(crew.act).toHaveBeenCalledTimes(2);
});

it("фігурка без моделі має нахил на кожну емоцію", () => {
  expect(EMOTES.filter(({ act: name }) => !LEANS[name])).toEqual([]);
});
