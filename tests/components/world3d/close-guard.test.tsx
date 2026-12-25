// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WorkshopDialog } from "@/components/games/hero-workshop/WorkshopDialog";
import { ConfirmDialogHost } from "@/components/ui/confirm-dialog";
import { DialogClose, DialogTitle } from "@/components/ui/dialog";

const QUESTION = "Закрити без збереження?";
const Workshop = () => <><DialogTitle>Майстер</DialogTitle><DialogClose>Закрити майстер</DialogClose></>;
const loadWorkshop = async () => Workshop;
const waitForHistory = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

beforeEach(() => {
  /// Як у Chromium: history.go повертається раніше за сам перехід.
  const go = History.prototype.go;
  vi.spyOn(window.history, "go").mockImplementation((delta?: number) => void setTimeout(() => go.call(window.history, delta), 0));
  window.history.pushState({ room: true }, "");
});
afterEach(async () => {
  cleanup();
  await waitForHistory();
  vi.restoreAllMocks();
});

async function open(unsaved: string | null) {
  const Room = () => {
    const [isOpen, setOpen] = useState(true);
    return <><WorkshopDialog title="Майстер" portraitUrl={null} loadWorkshop={loadWorkshop} workshop={{}} unsaved={unsaved} isOpen={isOpen} onOpenChange={setOpen} /><ConfirmDialogHost /></>;
  };
  render(<Room />);
  await screen.findByText("Закрити майстер");
  await waitForHistory();
}
const isOpen = () => screen.queryByText("Закрити майстер") !== null;
const isAsked = () => screen.queryByText(QUESTION) !== null;
const isInRoom = () => (window.history.state as { room?: true } | null)?.room === true;
const answer = async (name: "Продовжити" | "Закрити") => {
  fireEvent.click(within(screen.getByRole("dialog", { name: QUESTION })).getByRole("button", { name }));
  await waitForHistory();
};

const PATHS: [string, () => void][] = [
  ["Escape", () => fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" })],
  ["кнопка «Закрити»", () => fireEvent.click(screen.getByText("Закрити майстер"))],
  ["клік повз", () => { fireEvent.pointerDown(document.body); fireEvent.click(document.body); }],
  ["«Назад»", () => window.history.back()],
];

it.each(PATHS)("%s: незбережене спершу питає, «Продовжити» лишає майстер", async (_name, close) => {
  await open("Файл доведеться вибрати знову.");
  for (let time = 0; time < 2; time++) {
    act(close);
    await waitForHistory();
    expect(isAsked()).toBe(true);
    expect(screen.getByText("Файл доведеться вибрати знову.")).toBeTruthy();
    expect(document.activeElement?.textContent).toBe("Продовжити");
    await answer("Продовжити");
    expect([isAsked(), isOpen()]).toEqual([false, true]);
  }
});

it.each(PATHS)("%s: «Закрити» лишає людину в кімнаті без зайвого запису в історії", async (_name, close) => {
  await open("Файл доведеться вибрати знову.");
  act(close);
  await waitForHistory();
  await answer("Закрити");
  expect([isAsked(), isOpen(), isInRoom()]).toEqual([false, false, true]);
});

it.each(PATHS)("%s: без роботи майстер закривається одразу", async (_name, close) => {
  await open(null);
  act(close);
  await waitForHistory();
  expect([isAsked(), isOpen(), isInRoom()]).toEqual([false, false, true]);
});

it("Escape і «Назад» у запитанні означають «Продовжити»", async () => {
  await open("Файл доведеться вибрати знову.");
  for (const refuse of [PATHS[0][1], PATHS[3][1]]) {
    act(PATHS[0][1]);
    await waitForHistory();
    act(refuse);
    await waitForHistory();
    expect([isAsked(), isOpen()]).toEqual([false, true]);
  }
});
