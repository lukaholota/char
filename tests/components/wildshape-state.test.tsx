// @vitest-environment jsdom
import { Component, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast, Toaster } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useWildshapeState, type WildshapeState } from "@/lib/components/characterSheet/useWildshapeState";
import { DROPPED_ACTION_TOAST_ID, OfflineActionError } from "@/lib/offline/action-guard";
import { loadWildshapeForms } from "@/server/db/wildshape-actions";

vi.mock("@/server/db/wildshape-actions", () => ({ loadWildshapeForms: vi.fn() }));

type Loaded = Awaited<ReturnType<typeof loadWildshapeForms>>;
const load = vi.mocked(loadWildshapeForms);
const answer = (remaining: number) => ({ ok: true, forms: [], standing: null, active: null, uses: { featureId: 1, remaining, max: 2 } }) as unknown as Loaded;

class ErrorScreen extends Component<{ children: ReactNode }> {
  state = { hasFailed: false };
  static getDerivedStateFromError = () => ({ hasFailed: true });
  render = () => (this.state.hasFailed ? <p>Помилка 500</p> : this.props.children);
}

let sheet: WildshapeState;
function Sheet() {
  sheet = useWildshapeState(7);
  return <p>Використань: {sheet.uses?.remaining}</p>;
}

const openSheet = async () => {
  load.mockResolvedValueOnce(answer(2));
  await act(async () => void render(<ErrorScreen><Sheet /></ErrorScreen>));
  expect(screen.getByText("Використань: 2")).toBeTruthy();
};

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => {
  toast.dismiss();
  cleanup();
  vi.restoreAllMocks();
  load.mockReset();
});

describe("BUG-095: фонове оновлення Дикої форми", () => {
  it.each([
    ["запит зірвався", () => load.mockRejectedValueOnce(new Error("Failed to fetch"))],
    ["відповідь порожня", () => load.mockResolvedValueOnce(undefined as unknown as Loaded)],
  ])("%s — лист і старий стан на місці, наступне оновлення працює", async (_name, breakRequest) => {
    await openSheet();
    breakRequest();
    await act(async () => sheet.reload());
    expect(screen.queryByText("Помилка 500")).toBeNull();
    expect(screen.getByText("Використань: 2")).toBeTruthy();
    expect(sheet.isPending).toBe(false);

    load.mockResolvedValueOnce(answer(1));
    await act(async () => sheet.reload());
    expect(screen.getByText("Використань: 1")).toBeTruthy();
  });
});

const STALE = "Дика форма на листі не оновилася";
const druid = (remaining: number) => ({ ...answer(remaining), standing: { limits: { maxChallengeRating: 1 } } }) as unknown as Loaded;
const openDruidSheet = async (loaded = druid(2)) => {
  load.mockResolvedValueOnce(loaded);
  await act(async () => void render(<><Sheet /><Toaster /></>));
};
const reload = () => act(async () => sheet.reload());
const failOnce = () => void load.mockRejectedValueOnce(new Error("Failed to fetch"));
const pressRetry = () => act(async () => void fireEvent.click(screen.getByRole("button", { name: "Повторити" })));
const expectNoNotice = () => expect(toast.getToasts()).toEqual([]);

describe("BUG-111: дія пройшла, а лист не оновився", () => {
  it.each([
    ["запит зірвався", failOnce],
    ["сервер відмовив", () => void load.mockResolvedValueOnce({ ok: false, error: "Немає доступу" } as Loaded)],
    ["мережа зникла", () => void vi.spyOn(navigator, "onLine", "get").mockReturnValueOnce(false)],
  ])("%s — лист каже про це, «Повторити» оновлює", async (_name, breakRequest) => {
    await openDruidSheet();
    breakRequest();
    await reload();
    expect(await screen.findByText(STALE)).toBeTruthy();
    expect(screen.getByText("Використань: 2")).toBeTruthy();

    failOnce();
    await pressRetry();
    expect(await screen.findByText(STALE)).toBeTruthy();

    load.mockResolvedValueOnce(druid(1));
    await pressRetry();
    expect(screen.getByText("Використань: 1")).toBeTruthy();
    expectNoNotice();
  });

  it("нова невдача одразу після успіху лишається на екрані", async () => {
    await openDruidSheet();
    failOnce();
    await reload();
    expect(await screen.findByText(STALE)).toBeTruthy();
    load.mockResolvedValueOnce(druid(1));
    await reload();
    failOnce();
    await reload();
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.getByText(STALE)).toBeTruthy();
  });

  it("персонажеві без Дикої форми нічого не каже", async () => {
    await openDruidSheet({ ...druid(2), standing: { limits: null } } as unknown as Loaded);
    failOnce();
    await reload();
    expectNoNotice();
  });

  it("запізніла відмова старішого оновлення не перекриває вдале новіше", async () => {
    await openDruidSheet();
    let refuse!: (error: Error) => void;
    load.mockReturnValueOnce(new Promise((_resolve, reject) => (refuse = reject)));
    load.mockResolvedValueOnce(druid(1));
    await act(async () => {
      sheet.reload();
      sheet.reload();
    });
    await act(async () => refuse(new Error("Failed to fetch")));
    expect(screen.getByText("Використань: 1")).toBeTruthy();
    expectNoNotice();
  });

  it("закритий лист забирає повідомлення й не показує нового", async () => {
    load.mockResolvedValueOnce(druid(2));
    render(<Toaster />);
    const page = await act(async () => render(<Sheet />));
    failOnce();
    await reload();
    expect(await screen.findByText(STALE)).toBeTruthy();
    let refuse!: (error: Error) => void;
    load.mockReturnValueOnce(new Promise((_resolve, reject) => (refuse = reject)));
    await reload();
    page.unmount();
    await act(async () => refuse(new Error("Failed to fetch")));
    expectNoNotice();
  });

  it("не лишає поруч «дія не виконана», бо дія виконана", async () => {
    await openDruidSheet();
    load.mockImplementationOnce(async () => {
      toast.error("дія не виконана", { id: DROPPED_ACTION_TOAST_ID });
      throw new OfflineActionError();
    });
    await reload();
    expect(await screen.findByText(STALE)).toBeTruthy();
    await waitFor(() => expect(screen.queryByText("дія не виконана")).toBeNull());
  });
});
