// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GameRoomMembers } from "@/components/games/GameRoomSidebar";
import type { GameSessionView } from "@/server/db/game-sessions";

vi.mock("@/lib/actions/game-sessions", () => ({}));
vi.mock("@/components/no-ai/NoAiModeProvider", () => ({ useModeRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/monitoring/game-analytics", () => ({ captureGameEvent: vi.fn() }));

afterEach(cleanup);

const view = (myRole: "GM" | "PLAYER") => ({ id: 1, myRole, myUserId: 1, isArchived: false, combat: null, members: [], parties: [], partyHeroes: [] }) as unknown as GameSessionView;

it("майстер ділить на партії з картки «Учасники», без окремого заголовка, доки партій немає", () => {
  render(<GameRoomMembers view={view("GM")} />);
  expect(screen.getByRole("button", { name: "Поділити на партії" })).toBeTruthy();
  expect(screen.queryByText("Партії")).toBeNull();
});

it("гравець керування партіями не бачить", () => {
  render(<GameRoomMembers view={view("PLAYER")} />);
  expect(screen.queryByRole("button", { name: "Поділити на партії" })).toBeNull();
});
