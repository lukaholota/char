// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), addBreadcrumb: vi.fn() }));

import * as Sentry from "@sentry/nextjs";
import { toast } from "sonner";
import { OfflineActionError } from "@/lib/offline/action-guard";
import { askServer } from "@/lib/offline/ask-server";

const FAILED = "Не вдалося. Оновіть сторінку і спробуйте ще раз";
const staleAction = Object.assign(new Error("Server Action was not found"), { name: "UnrecognizedActionError" });

beforeEach(() => vi.clearAllMocks());

describe("BUG-095: зірвана дія не доходить до екрана помилки", () => {
  it("відповідь сервера, й відмову теж, віддає без змін і без повідомлень", async () => {
    const refusal = { ok: false as const, error: "Бій уже завершено" };
    await expect(askServer(Promise.resolve(refusal))).resolves.toBe(refusal);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("збій — null, одне повідомлення й запис про помилку", async () => {
    const crash = new Error("An unexpected response was received from the server.");
    await expect(askServer(Promise.reject(crash))).resolves.toBeNull();
    expect(vi.mocked(toast.error).mock.calls).toEqual([[FAILED]]);
    expect(Sentry.captureException).toHaveBeenCalledWith(crash);
  });

  it("порожня відповідь — теж null із повідомленням", async () => {
    await expect(askServer(Promise.resolve(undefined))).resolves.toBeNull();
    expect(vi.mocked(toast.error).mock.calls).toEqual([[FAILED]]);
  });

  it.each([["обрив мережі", new OfflineActionError()], ["стара версія сайту", staleAction]])("%s — без другого повідомлення", async (_name, error) => {
    await expect(askServer(Promise.reject(error))).resolves.toBeNull();
    expect(toast.error).not.toHaveBeenCalled();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });
});
