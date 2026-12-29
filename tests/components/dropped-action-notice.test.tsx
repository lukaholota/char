// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { toast, Toaster } from "sonner";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { installOfflineActionGuard, OFFLINE_ACTION_MESSAGE, showKeptOnDeviceNotice } from "@/lib/offline/action-guard";

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), addBreadcrumb: vi.fn() }));

const MINUTE = 60_000;
const pageFetch = window.fetch;
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const setOnline = (value: boolean) => Object.defineProperty(window.navigator, "onLine", { value, configurable: true });
const runAction = () => act(async () => { await window.fetch("/char/42", { method: "POST", headers: { "next-action": "abc123" } }).catch(() => undefined); });
const findUnknown = () => screen.queryAllByText(/невідомо, чи дію виконано/);

window.fetch = async () => { throw new TypeError("Failed to fetch"); };
installOfflineActionGuard();

beforeEach(() => {
  vi.useFakeTimers();
  setOnline(true);
  render(<Toaster closeButton />);
});
afterEach(async () => {
  toast.dismiss();
  await pass(MINUTE);
  cleanup();
  vi.useRealTimers();
  setOnline(true);
});
afterAll(() => { window.fetch = pageFetch; });

it("«невідомо, чи дію виконано» чекає, доки його закриють, і не множиться", async () => {
  await runAction();
  await runAction();
  await runAction();
  await pass(10 * MINUTE);
  expect(findUnknown()).toHaveLength(1);
  await act(async () => screen.getByRole("button", { name: "Close toast" }).click());
  await pass(1000);
  expect(findUnknown()).toHaveLength(0);
});

it("відмова без мережі зникає сама й не стирає попередження про невідому дію", async () => {
  await runAction();
  setOnline(false);
  await runAction();
  await pass(500);
  expect(screen.getByText(OFFLINE_ACTION_MESSAGE)).toBeTruthy();
  await pass(MINUTE);
  expect(screen.queryByText(OFFLINE_ACTION_MESSAGE)).toBeNull();
  expect(findUnknown()).toHaveLength(1);
});

it("зміну збережено на пристрої: попередження зникає, а нове повідомлення не застрягає", async () => {
  await runAction();
  act(() => showKeptOnDeviceNotice());
  await pass(500);
  await pass(500);
  expect(findUnknown()).toHaveLength(0);
  expect(screen.getByText(/зміну збережено на пристрої/)).toBeTruthy();
  await pass(MINUTE);
  expect(screen.queryByText(/зміну збережено на пристрої/)).toBeNull();
});
