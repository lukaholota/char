// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const reportBoundaryError = vi.hoisted(() => vi.fn());
vi.mock("@/lib/monitoring/report-error", () => ({ reportBoundaryError }));

const SCREEN_MODULE = "@/components/errors/WildMagicErrorScreen";
const crash = new Error("лист упав");

async function renderCrash(loadScreen: () => Promise<unknown>) {
  vi.resetModules();
  vi.doMock(SCREEN_MODULE, loadScreen as () => Promise<object>);
  const { default: GlobalError } = await import("@/app/global-error");
  const reset = vi.fn();
  render(<GlobalError error={crash} reset={reset} />, { container: document });
  return reset;
}

beforeEach(() => {
  reportBoundaryError.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.doUnmock(SCREEN_MODULE);
  vi.restoreAllMocks();
});

it("доки повний екран їде, видно простий, а звіт уже пішов", async () => {
  const arrival = Promise.withResolvers<object>();
  const reset = await renderCrash(() => arrival.promise);

  expect(screen.getByRole("heading", { name: "Сторінка не відкрилася" })).toBeTruthy();
  expect(reportBoundaryError).toHaveBeenCalledExactlyOnceWith(crash);
  fireEvent.click(screen.getByRole("button", { name: "Спробувати ще раз" }));
  expect(reset).toHaveBeenCalledOnce();

  await act(async () => arrival.resolve({ WildMagicErrorScreen: () => <h1>Повний екран</h1> }));
  expect(await screen.findByRole("heading", { name: "Повний екран" })).toBeTruthy();
  expect(screen.queryByText("Сторінка не відкрилася")).toBeNull();
  expect(reportBoundaryError).toHaveBeenCalledOnce();
});

it("чанк не доїхав: лишається простий екран зі звичайним посиланням на головну", async () => {
  const reset = await renderCrash(() => Promise.reject(new Error("Failed to load chunk /_next/static/chunks/a.js")));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

  expect(screen.getByRole("heading", { name: "Сторінка не відкрилася" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Повернутися на головну" }).getAttribute("href")).toBe("/");
  fireEvent.click(screen.getByRole("button", { name: "Спробувати ще раз" }));
  expect(reset).toHaveBeenCalledOnce();
  expect(reportBoundaryError).toHaveBeenCalledExactlyOnceWith(crash);
});
