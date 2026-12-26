// @vitest-environment jsdom
import { Component, type ReactNode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useWildshapeState, type WildshapeState } from "@/lib/components/characterSheet/useWildshapeState";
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
