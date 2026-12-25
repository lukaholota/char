// @vitest-environment jsdom
import { act, createElement } from "react";
import { hydrateRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const reloadIfOnline = vi.hoisted(() => vi.fn(() => true));
vi.mock("@/lib/offline/chunk-load-error", () => ({ reloadIfOnline }));

import { watchCutPage } from "@/lib/offline/revive-cut-page";

const SILENCE_MS = 25_000;
let listeners: AbortController;
let responseEnd: number;
let readyState: DocumentReadyState;

const findNotice = () => document.querySelector('[role="alert"]');
const rejectWith = (reason: unknown) =>
  window.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason }));
const closeConnection = () => rejectWith(new Error("Connection closed."));

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = "<button>Увійти в 3D</button>";
  sessionStorage.clear();
  reloadIfOnline.mockReset().mockReturnValue(true);
  responseEnd = 0;
  readyState = "loading";
  vi.spyOn(document, "readyState", "get").mockImplementation(() => readyState);
  performance.getEntriesByType = () => [{ responseEnd }] as unknown as PerformanceEntryList;
  listeners = new AbortController();
  const listen = window.addEventListener.bind(window);
  vi.spyOn(window, "addEventListener").mockImplementation((type: string, listener: EventListenerOrEventListenerObject) =>
    listen(type, listener, { signal: listeners.signal }),
  );
});

afterEach(() => {
  listeners.abort();
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const key of Object.keys(document.body)) Reflect.deleteProperty(document.body, key);
});

describe("обірвана сторінка без React", () => {
  it("20 с тиші перезавантажують її один раз", () => {
    watchCutPage();
    vi.advanceTimersByTime(SILENCE_MS - 1);
    expect(reloadIfOnline).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1 + 5 * SILENCE_MS);
    expect(reloadIfOnline).toHaveBeenCalledOnce();
    expect(findNotice()).toBeNull();
  });

  it("нові елементи починають відлік тиші наново", () => {
    watchCutPage();
    vi.advanceTimersByTime(SILENCE_MS - 5_000);
    document.body.append(document.createElement("p"));
    vi.advanceTimersByTime(20_000);
    expect(reloadIfOnline).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5_000);
    expect(reloadIfOnline).toHaveBeenCalledOnce();
  });

  it("«Connection closed.» перезавантажує одразу, інша відмова — ні", () => {
    readyState = "complete";
    watchCutPage();
    rejectWith(new Error("щось інше"));
    expect(reloadIfOnline).not.toHaveBeenCalled();
    closeConnection();
    closeConnection();
    expect(reloadIfOnline).toHaveBeenCalledOnce();
    expect(findNotice()).toBeNull();
  });
});

describe("сторінка, яку не можна чіпати", () => {
  it("документ дійшов, але файли ще вантажаться: таймер зупинено", () => {
    watchCutPage();
    responseEnd = 20_419;
    vi.advanceTimersByTime(5_000);
    expect(vi.getTimerCount()).toBe(0);
    expect(reloadIfOnline).not.toHaveBeenCalled();
  });

  it("жива під справжнім React: таймер зупинено, чужа відмова не перезавантажує", async () => {
    vi.useRealTimers();
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    document.head.innerHTML = "";
    const page = createElement("html", null, createElement("head"), createElement("body", null, createElement("button", null, "Увійти в 3D")));
    expect(Object.keys(document.body)).toEqual([]);
    let root!: ReturnType<typeof hydrateRoot>;
    await act(async () => { root = hydrateRoot(document, page); });
    expect(Object.keys(document.body).length).toBeGreaterThan(0);

    vi.useFakeTimers();
    watchCutPage();
    vi.advanceTimersByTime(5_000);
    expect(vi.getTimerCount()).toBe(0);
    closeConnection();
    expect(reloadIfOnline).not.toHaveBeenCalled();
    expect(findNotice()).toBeNull();
    vi.useRealTimers();
    await act(async () => root.unmount());
    if (!document.body) document.documentElement.append(document.createElement("body"));
  });

  it("React перейменував свій ключ: теж мовчимо", () => {
    Object.assign(document.body, { __renamedByReact$1: {} });
    watchCutPage();
    vi.advanceTimersByTime(5 * SILENCE_MS);
    closeConnection();
    expect(reloadIfOnline).not.toHaveBeenCalled();
  });
});

describe("повідомлення замість перезавантаження", () => {
  const expectNotice = () => {
    const notice = findNotice();
    expect(notice?.textContent).toContain("Сторінка не довантажилася: звʼязок обірвався.");
    const button = notice?.querySelector("button");
    expect(button?.textContent).toBe("Оновити");
    expect(button?.className).toContain("min-h-11");
    expect(document.activeElement).toBe(document.body);
  };

  it("знову мертва за хвилину: без циклу, а пізніше — знову одне перезавантаження", () => {
    sessionStorage.setItem("cut-page-reload", String(Date.now() - 59_000));
    watchCutPage();
    closeConnection();
    expect(reloadIfOnline).not.toHaveBeenCalled();
    expectNotice();

    sessionStorage.setItem("cut-page-reload", String(Date.now() - 61_000));
    watchCutPage();
    closeConnection();
    expect(reloadIfOnline).toHaveBeenCalledOnce();
  });

  it("немає мережі", () => {
    reloadIfOnline.mockReturnValue(false);
    watchCutPage();
    vi.advanceTimersByTime(SILENCE_MS);
    expectNotice();
  });

  it("sessionStorage недоступний: не перезавантажуємо, бо повтору не було б чим обмежити", () => {
    vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => { throw new DOMException("заборонено", "SecurityError"); });
    watchCutPage();
    closeConnection();
    expect(reloadIfOnline).not.toHaveBeenCalled();
    expectNotice();
  });
});
