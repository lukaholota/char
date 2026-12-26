import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const ORIGIN = "https://char.holota.family";
const SERVICE_WORKER_PATH = path.join(process.cwd(), "public", "sw.js");

type FakeRequest = { url: string; method: string; mode?: string; headers?: Headers; referrer?: string };

function toCacheKey(request: FakeRequest | string): string {
  return new URL(typeof request === "string" ? request : request.url, ORIGIN).toString();
}

function createCacheStorage() {
  const stores = new Map<string, Map<string, Response>>();
  const writes = { hold: null as Promise<void> | null };

  const openStore = (name: string) => {
    const existing = stores.get(name);
    if (existing) return existing;

    const created = new Map<string, Response>();
    stores.set(name, created);
    return created;
  };

  return {
    stores,
    writes,
    async open(name: string) {
      const store = openStore(name);
      return {
        async put(request: FakeRequest | string, response: Response) {
          await writes.hold;
          store.delete(toCacheKey(request));
          store.set(toCacheKey(request), response);
        },
        async match(request: FakeRequest | string) {
          return store.get(toCacheKey(request));
        },
        async add(url: string) {
          store.set(toCacheKey(url), new Response("сторінка «немає мережі»"));
        },
        async keys() {
          return [...store.keys()].map((url) => ({ url, method: "GET" }));
        },
        async delete(request: FakeRequest | string) {
          return store.delete(toCacheKey(request));
        },
      };
    },
    async match(request: FakeRequest | string, options: { cacheName: string }) {
      return stores.get(options.cacheName)?.get(toCacheKey(request));
    },
    async keys() {
      return [...stores.keys()];
    },
    async delete(name: string) {
      return stores.delete(name);
    },
  };
}

function startServiceWorker(respondToRequest: (request: FakeRequest) => Promise<Response>) {
  const listeners = new Map<string, (event: unknown) => void>();
  const caches = createCacheStorage();
  const scope = {
    addEventListener: (type: string, handler: (event: unknown) => void) => void listeners.set(type, handler),
    location: new URL(ORIGIN),
    clients: { claim: async () => undefined },
    skipWaiting: async () => undefined,
  };

  const source = fs.readFileSync(SERVICE_WORKER_PATH, "utf8");
  new Function("self", "caches", "fetch", source)(scope, caches, respondToRequest);

  const dispatch = async (type: string, event: Record<string, unknown>) => {
    const waited: unknown[] = [];
    listeners.get(type)?.({ ...event, waitUntil: (value: unknown) => void waited.push(value) });
    await Promise.all(waited);
  };

  return { caches, dispatch, listeners };
}

async function requestPage(
  worker: ReturnType<typeof startServiceWorker>,
  request: FakeRequest,
): Promise<Response | null> {
  const { respondedWith, backgroundWork } = sendFetch(worker, request);
  const response = respondedWith ? await respondedWith : null;
  await Promise.all(backgroundWork);
  return response;
}

function sendFetch(worker: ReturnType<typeof startServiceWorker>, request: FakeRequest) {
  let respondedWith: Promise<Response> | null = null;
  const backgroundWork: unknown[] = [];
  worker.listeners.get("fetch")?.({
    request,
    respondWith: (value: Promise<Response>) => void (respondedWith = value),
    waitUntil: (value: unknown) => void backgroundWork.push(value),
  } as never);
  return { respondedWith: respondedWith as Promise<Response> | null, backgroundWork };
}

const sheetNavigation: FakeRequest = { url: `${ORIGIN}/char/42`, method: "GET", mode: "navigate" };

async function startWorkerWithCachedSheet(respondToRequest: (request: FakeRequest) => Promise<Response>) {
  const worker = startServiceWorker(respondToRequest);
  await worker.dispatch("install", {});

  const pages = await worker.caches.open("char-pages-v1");
  await pages.put(sheetNavigation, new Response("лист із кешу"));

  return worker;
}

describe("KR22.6 — service worker віддає збережений лист", () => {
  it("кладе сторінку «немає мережі» в кеш при встановленні", async () => {
    const worker = startServiceWorker(async () => new Response("з мережі"));
    await worker.dispatch("install", {});

    expect(worker.caches.stores.get("char-shell-v1")?.has(`${ORIGIN}/offline.html`)).toBe(true);
  });

  it("з мережею віддає свіжу сторінку і запамʼятовує її", async () => {
    const worker = startServiceWorker(async () => new Response("свіжий лист"));
    const response = await requestPage(worker, sheetNavigation);

    await expect(response?.text()).resolves.toBe("свіжий лист");
    expect(worker.caches.stores.get("char-pages-v1")?.has(`${ORIGIN}/char/42`)).toBe(true);
  });

  it("віддає сторінку, не чекаючи, поки вона запишеться в кеш — інакше телефон не бачить стрімінгу", async () => {
    const worker = startServiceWorker(async () => new Response("свіжий лист"));
    worker.caches.writes.hold = new Promise(() => undefined);

    const { respondedWith } = sendFetch(worker, sheetNavigation);
    const response = await Promise.race([respondedWith, new Promise((resolve) => setTimeout(() => resolve("чекає на кеш"), 50))]);

    expect(response).toBeInstanceOf(Response);
  });

  it("файл оболонки теж віддається, не чекаючи запису в кеш", async () => {
    const worker = startServiceWorker(async () => new Response("чанк"));
    worker.caches.writes.hold = new Promise(() => undefined);

    const { respondedWith } = sendFetch(worker, { url: `${ORIGIN}/_next/static/chunks/app.js`, method: "GET" });
    const response = await Promise.race([respondedWith, new Promise((resolve) => setTimeout(() => resolve("чекає на кеш"), 50))]);

    expect(response).toBeInstanceOf(Response);
  });

  it("без мережі віддає збережений лист", async () => {
    const worker = await startWorkerWithCachedSheet(async () => {
      throw new Error("мережі немає");
    });

    await expect((await requestPage(worker, sheetNavigation))?.text()).resolves.toBe("лист із кешу");
  });

  it("без мережі й без збереженої сторінки віддає екран «немає мережі»", async () => {
    const worker = startServiceWorker(async () => {
      throw new Error("мережі немає");
    });
    await worker.dispatch("install", {});

    await expect((await requestPage(worker, sheetNavigation))?.text()).resolves.toBe(
      "сторінка «немає мережі»",
    );
  });

  it("коли сервер живий, а база лягла, віддає збережений лист замість екрана помилки", async () => {
    const worker = await startWorkerWithCachedSheet(async () => new Response("500", { status: 500 }));

    await expect((await requestPage(worker, sheetNavigation))?.text()).resolves.toBe("лист із кешу");
  });

  it("«не знайдено» лишається чесним і не підміняється кешем", async () => {
    const worker = await startWorkerWithCachedSheet(async () => new Response("404", { status: 404 }));
    const response = await requestPage(worker, sheetNavigation);

    expect(response?.status).toBe(404);
  });

  it("не втручається в записи й у синхронізацію черги", async () => {
    const worker = startServiceWorker(async () => new Response("не мало б викликатись"));

    expect(await requestPage(worker, { url: `${ORIGIN}/char/42`, method: "POST", mode: "navigate" })).toBeNull();
    expect(await requestPage(worker, { url: `${ORIGIN}/api/offline-operations`, method: "GET" })).toBeNull();
  });

  it("вихід з акаунта прибирає збережені сторінки", async () => {
    const worker = await startWorkerWithCachedSheet(async () => new Response("свіжий лист"));

    await worker.dispatch("message", { data: "forget-offline-pages" });

    expect(worker.caches.stores.has("char-pages-v1")).toBe(false);
  });
});

describe("Офлайн-аудит 2026-09-18 — картинки листа й каталогів теж кешуються", () => {
  it("ілюстрації з public і з оптимізатора кладуться в кеш медіа й далі віддаються з нього", async () => {
    const served = vi.fn(async () => new Response("картинка"));
    const worker = startServiceWorker(served);

    await requestPage(worker, { url: `${ORIGIN}/images/races/elf.png`, method: "GET" });
    await requestPage(worker, { url: `${ORIGIN}/_next/image?url=%2Fimages%2Fdragon.png&w=640&q=75`, method: "GET" });
    await requestPage(worker, { url: `${ORIGIN}/images/races/elf.png`, method: "GET" });

    expect(served).toHaveBeenCalledTimes(2);
    const media = worker.caches.stores.get("char-media-v1");
    expect(media?.has(`${ORIGIN}/images/races/elf.png`)).toBe(true);
    expect(media?.has(`${ORIGIN}/_next/image?url=%2Fimages%2Fdragon.png&w=640&q=75`)).toBe(true);
  });

  it("портрет із медіа-домену кешується навіть непрозорою відповіддю", async () => {
    const opaque = new Response(null, { status: 200 });
    Object.defineProperty(opaque, "type", { value: "opaque" });
    Object.defineProperty(opaque, "ok", { value: false });
    const worker = startServiceWorker(async () => opaque);

    const portrait = "https://media.char.holota.family/portraits/42/full.webp";
    await requestPage(worker, { url: portrait, method: "GET" });

    expect(worker.caches.stores.get("char-media-v1")?.has(portrait)).toBe(true);
  });

  it("текстури й фізика 3D-кубиків кешуються, щоб кидок працював без мережі", async () => {
    const served = vi.fn(async () => new Response("файл кубиків"));
    const worker = startServiceWorker(served);

    const physics = `${ORIGIN}/assets/dice-box/ammo/ammo.wasm.wasm`;
    const texture = `${ORIGIN}/assets/dice-box/themes/default/diffuse-dark.png`;
    await requestPage(worker, { url: physics, method: "GET" });
    await requestPage(worker, { url: texture, method: "GET" });
    await requestPage(worker, { url: physics, method: "GET" });

    expect(served).toHaveBeenCalledTimes(2);
    const shell = worker.caches.stores.get("char-shell-v1");
    expect(shell?.has(physics)).toBe(true);
    expect(shell?.has(texture)).toBe(true);
  });

  it("інші чужі домени воркер не чіпає", async () => {
    const worker = startServiceWorker(async () => new Response("не мало б викликатись"));
    expect(await requestPage(worker, { url: "https://example.com/x.png", method: "GET" })).toBeNull();
  });
});

/// Модалка заклинання бере одну картку замість 1,8 МБ каталогу (2026-09-21) — і без мережі
/// має відкрити заклинання, яке на цьому листі вже бачила.
describe("картки заклинань", () => {
  const fireballCard: FakeRequest = { url: `${ORIGIN}/spell-cards/2014/123`, method: "GET" };

  it("з мережею беруться свіжими, навіть коли картка вже в кеші", async () => {
    let text = "стара картка";
    const worker = startServiceWorker(async () => new Response(text));
    await requestPage(worker, fireballCard);
    text = "нова картка";

    await expect((await requestPage(worker, fireballCard))?.text()).resolves.toBe("нова картка");
  });

  it("без мережі віддаються з кешу", async () => {
    let isOnline = true;
    const worker = startServiceWorker(async () => {
      if (!isOnline) throw new Error("мережі немає");
      return new Response("картка вогняної кулі");
    });
    await requestPage(worker, fireballCard);
    isOnline = false;

    await expect((await requestPage(worker, fireballCard))?.text()).resolves.toBe("картка вогняної кулі");
  });

  it("«не знайдено» в кеш не кладеться", async () => {
    const worker = startServiceWorker(async () => new Response("null", { status: 404 }));
    await requestPage(worker, fireballCard);

    expect(worker.caches.stores.get("char-spell-cards-v1")?.size ?? 0).toBe(0);
  });
});

describe("офлайн-готовність — сторінка, відкрита повз воркер, зберігається на прохання", () => {
  async function askToSave(worker: ReturnType<typeof startServiceWorker>, data: Record<string, unknown>) {
    const replies: unknown[] = [];
    await worker.dispatch("message", { data: { type: "save-for-offline", ...data }, ports: [{ postMessage: (reply: unknown) => replies.push(reply) }] });
    return replies;
  }

  it("кладе HTML сторінки й уже завантажені чанки та відповідає, що збережено", async () => {
    const requested: string[] = [];
    const worker = startServiceWorker(async (request) => {
      requested.push(String(request));
      return new Response("свіжий лист");
    });

    const replies = await askToSave(worker, { pages: [`${ORIGIN}/char/42`], assets: ["/_next/static/chunks/a.js"] });

    expect(replies).toEqual([{ saved: true }]);
    expect(worker.caches.stores.get("char-pages-v1")?.has(`${ORIGIN}/char/42`)).toBe(true);
    expect(worker.caches.stores.get("char-shell-v1")?.has(`${ORIGIN}/_next/static/chunks/a.js`)).toBe(true);
    expect(requested).toEqual([`${ORIGIN}/char/42`]);
  });

  it("помилку сервера не кладе замість сторінки й чесно відповідає, що не збережено", async () => {
    const worker = startServiceWorker(async () => new Response("впало", { status: 500 }));

    const replies = await askToSave(worker, { pages: [`${ORIGIN}/char/42`] });

    expect(replies).toEqual([{ saved: false }]);
    expect(worker.caches.stores.get("char-pages-v1")?.has(`${ORIGIN}/char/42`)).toBeFalsy();
  });
});

/// Відгук гравця 2026-10-24: на вулиці без світла звʼязок ледь живий — запити не падають, а висять,
/// і застосунок стояв на заставці, хоча лист був збережений.
describe("ледь живий звʼязок", () => {
  const hangingNetwork = async () => new Promise<Response>(() => undefined);
  const routerRequest: FakeRequest = {
    url: `${ORIGIN}/char/42?_rsc=abc`,
    method: "GET",
    headers: new Headers({ RSC: "1" }),
  };

  afterEach(() => vi.useRealTimers());

  async function settleAfter(respondedWith: Promise<Response> | null, ms: number) {
    let settled: Response | "висить" = "висить";
    void respondedWith?.then((response) => (settled = response));
    await vi.advanceTimersByTimeAsync(ms);
    return settled;
  }

  it("за кілька секунд без відповіді віддає збережений лист", async () => {
    const worker = await startWorkerWithCachedSheet(hangingNetwork);
    vi.useFakeTimers();

    const response = await settleAfter(sendFetch(worker, sheetNavigation).respondedWith, 4000);

    await expect((response as Response).text()).resolves.toBe("лист із кешу");
  });

  it("без збереженої сторінки чекає на мережу далі, а не показує «немає мережі»", async () => {
    const worker = startServiceWorker(hangingNetwork);
    await worker.dispatch("install", {});
    vi.useFakeTimers();

    expect(await settleAfter(sendFetch(worker, sheetNavigation).respondedWith, 10_000)).toBe("висить");
  });

  it("після одного зависання наступна сторінка відкривається з кешу одразу", async () => {
    const worker = await startWorkerWithCachedSheet(hangingNetwork);
    vi.useFakeTimers();
    await settleAfter(sendFetch(worker, sheetNavigation).respondedWith, 4000);
    const pages = await worker.caches.open("char-pages-v1");
    await pages.put(sheetNavigation, new Response("лист із кешу"));

    const response = await settleAfter(sendFetch(worker, sheetNavigation).respondedWith, 10);

    await expect((response as Response).text()).resolves.toBe("лист із кешу");
  });

  it("клієнтський перехід на збережений лист здається, щоб роутер завантажив сторінку з кешу", async () => {
    const worker = await startWorkerWithCachedSheet(hangingNetwork);
    vi.useFakeTimers();

    const response = await settleAfter(sendFetch(worker, routerRequest).respondedWith, 4000);

    expect((response as Response).status).toBe(504);
  });

  const refreshRequest: FakeRequest = { ...routerRequest, referrer: `${ORIGIN}/char/42` };
  const answerAfter = (ms: number) => () => new Promise<Response>((resolve) => setTimeout(() => resolve(new Response("rsc")), ms));

  it("оновлення відкритої сторінки чекає повільну відповідь: 504 перезавантажив би її й викинув гравця з 3D", async () => {
    const worker = await startWorkerWithCachedSheet(answerAfter(6000));
    vi.useFakeTimers();

    const response = await settleAfter(sendFetch(worker, refreshRequest).respondedWith, 6000);

    expect((response as Response).status).toBe(200);
    await expect((response as Response).text()).resolves.toBe("rsc");
  });

  it.each([
    ["з іншої сторінки", `${ORIGIN}/char/home`],
    ["з тієї ж сторінки з іншими параметрами", `${ORIGIN}/char/42?tab=spells`],
    ["без referrer", ""],
    ["з referrer, обрізаним до origin", `${ORIGIN}/`],
  ])("перехід на збережений лист %s здається через 4 с", async (_name, referrer) => {
    const worker = await startWorkerWithCachedSheet(answerAfter(6000));
    vi.useFakeTimers();

    const { respondedWith } = sendFetch(worker, { ...routerRequest, referrer });

    expect(await settleAfter(respondedWith, 3999)).toBe("висить");
    expect(((await settleAfter(respondedWith, 1)) as Response).status).toBe(504);
  });

  it("обрізаний до origin referrer не робить перехід на збережену головну оновленням", async () => {
    const worker = await startWorkerWithCachedSheet(hangingNetwork);
    const pages = await worker.caches.open("char-pages-v1");
    await pages.put(`${ORIGIN}/`, new Response("головна"));
    vi.useFakeTimers();

    const toHome = { ...routerRequest, url: `${ORIGIN}/?_rsc=abc`, referrer: `${ORIGIN}/` };
    const response = await settleAfter(sendFetch(worker, toHome).respondedWith, 4000);

    expect((response as Response).status).toBe(504);
  });

  it("оновлення не читає й не ставить памʼяті про повільну мережу", async () => {
    const worker = await startWorkerWithCachedSheet(hangingNetwork);
    vi.useFakeTimers();

    expect(await settleAfter(sendFetch(worker, refreshRequest).respondedWith, 10_000)).toBe("висить");
    const { respondedWith } = sendFetch(worker, routerRequest);
    expect(await settleAfter(respondedWith, 3999)).toBe("висить");
    expect(((await settleAfter(respondedWith, 1)) as Response).status).toBe(504);
    expect(await settleAfter(sendFetch(worker, refreshRequest).respondedWith, 5000)).toBe("висить");
  });

  it("коли мережа впала зовсім, оновлення падає одразу, як і раніше", async () => {
    const worker = await startWorkerWithCachedSheet(async () => {
      throw new Error("мережі немає");
    });

    await expect(sendFetch(worker, refreshRequest).respondedWith).rejects.toThrow("мережі немає");
  });

  it("клієнтський перехід зі швидкою мережею бере відповідь сервера", async () => {
    const worker = await startWorkerWithCachedSheet(async () => new Response("rsc"));

    await expect((await requestPage(worker, routerRequest))?.text()).resolves.toBe("rsc");
  });

  it("файл, яким користуються, переїжджає в кінець черги на викидання", async () => {
    const worker = startServiceWorker(async () => new Response("файл"));
    const css = { url: `${ORIGIN}/_next/static/chunks/app.css`, method: "GET" };
    await requestPage(worker, css);
    await requestPage(worker, { url: `${ORIGIN}/_next/static/chunks/page.js`, method: "GET" });

    await requestPage(worker, css);

    expect([...(worker.caches.stores.get("char-shell-v1")?.keys() ?? [])].at(-1)).toBe(css.url);
  });
});
