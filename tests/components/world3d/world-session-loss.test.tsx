// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { pickWorldProfile } from "@/components/games/world-client";
import { findGraphics } from "@/components/games/world3d/graphics-presets";
import { WorldSession, type SessionProps } from "@/components/games/world3d/session/world-session";

const { prepare, disposeStage } = vi.hoisted(() => ({ prepare: vi.fn(), disposeStage: vi.fn() }));
vi.mock("@/components/games/world3d/world-stage", () => ({
  WorldStage: class {
    renderer = { getContext: () => ({ isContextLost: () => true }) };
    prepare = prepare;
    dispose = disposeStage;
  },
}));

const onFail = vi.fn();
const buildProps = (host: HTMLElement) =>
  ({ host, snapshot: { document: null, runtime: [] }, graphics: findGraphics("high"), isAuto: true, onFail }) as unknown as SessionProps;

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) });
  vi.clearAllMocks();
  window.matchMedia = vi.fn(() => ({ matches: false })) as never;
});

it("відеокарту втрачено під час підготовки: пояснення, прибране полотно й легший наступний вхід", async () => {
  prepare.mockResolvedValue(true);
  const host = document.createElement("div");
  expect(await WorldSession.open(buildProps(host), () => true)).toBeNull();
  expect(onFail).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("Відеокарта закрила світ"));
  expect(disposeStage).toHaveBeenCalledOnce();
  expect(host.querySelector("canvas")).toBeNull();
  expect(pickWorldProfile("auto")).not.toBe("high");
});

it("скасований вхід нікого не лякає", async () => {
  prepare.mockResolvedValue(false);
  const host = document.createElement("div");
  expect(await WorldSession.open(buildProps(host), () => false)).toBeNull();
  expect(onFail).not.toHaveBeenCalled();
  expect(host.querySelector("canvas")).toBeNull();
});
