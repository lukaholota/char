// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { GameRollEventView } from "@/server/db/game-roll-events";
import type { GameSessionView } from "@/server/db/game-sessions";

vi.mock("@/lib/actions/game-sessions", () => ({}));
vi.mock("@/lib/monitoring/game-analytics", () => ({ captureGameEvent: vi.fn() }));
vi.mock("@/components/games/JournalComposer", () => ({ JournalComposer: () => null }));

import { DamageReviewDialog } from "@/components/games/DamageReviewDialog";
import { GameJournal } from "@/components/games/GameJournal";
import { GameRollEntry } from "@/components/games/GameRollEntry";
import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";

const view = { myRole: "GM", myUserId: 1, members: [], creatures: [{ id: 2, label: "Вовк 1", imageUrl: "/wolf.webp" }] } as unknown as GameSessionView;
const byHero = {
  seq: 1, authorUserId: 7, authorName: "Оля", persName: "Торвальд", avatarUrl: "/torvald.webp", source: "CHARACTER", visibility: "PUBLIC", label: "Укус · Шкода", total: 6,
  roll: { d20Mode: null, modeSources: [], groups: [{ sides: 6, values: [6] }], extra: [], bonus: 0, total: 6, check: null },
  rolledAt: "2026-11-06T10:00:00.000Z", createdAt: "2026-11-06T10:00:00.000Z", target: null, saves: null, heroTarget: null,
} as unknown as GameRollEventView;
const byWolf = { ...byHero, source: "FREE", fromCreatureId: 2 } as GameRollEventView;

const readEntry = () => screen.getByRole("listitem");
const showEntry = (event: GameRollEventView) => render(<ol><GameRollEntry event={event} isMine={false} isNew={false} /></ol>);

beforeEach(() => useGameSessionLiveStore.setState({ sessionId: 5, status: "live", view, events: [] }));
afterEach(cleanup);

it("рядок журналу підписує удар істоти її іменем і портретом, поруч — гравець", () => {
  showEntry(byWolf);
  expect(screen.getByText("Вовк 1")).toBeTruthy();
  expect(screen.getByText("Оля")).toBeTruthy();
  expect(readEntry().textContent).not.toContain("Торвальд");
  expect(readEntry().querySelector("img")?.getAttribute("src")).toBe("/wolf.webp");
});

it("істоту, якої в сцені вже нема, підписує той, хто за неї кидав", () => {
  showEntry({ ...byWolf, fromCreatureId: 9 });
  expect(screen.getAllByText("Оля")).toHaveLength(1);
  expect(readEntry().textContent).not.toContain("Торвальд");
});

it.each(["CHARACTER", "FREE", "MESSAGE"] as const)("%s без істоти, як і раніше, підписано героєм", (source) => {
  showEntry({ ...byHero, source });
  expect(screen.getByText("Торвальд")).toBeTruthy();
  expect(readEntry().querySelector("img")?.getAttribute("src")).toBe("/torvald.webp");
});

it("оголошення журналу й вікно шкоди майстра називають ту саму істоту", () => {
  Element.prototype.scrollTo ??= () => undefined;
  render(<><GameJournal /><DamageReviewDialog /></>);
  act(() => useGameSessionLiveStore.setState({ events: [byHero] }));
  const review = { isPending: true, defenses: {}, parts: [{ damageType: "PIERCING", label: "", amount: 6, defense: null }] };
  const wolfHit = { ...byWolf, seq: 2, target: { kind: "damage", name: "Гоблін", damageDefenses: [] }, damageReview: review } as unknown as GameRollEventView;
  act(() => useGameSessionLiveStore.setState({ events: [byHero, wolfHit] }));
  expect(screen.getByText("Вовк 1: Укус · Шкода — 6")).toBeTruthy();
  expect(screen.getByRole("dialog", { name: "Вовк 1 → Гоблін" })).toBeTruthy();
});
