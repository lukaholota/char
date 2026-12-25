import { gunzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/game-sessions/game-session-request", () => ({ NO_STORE_HEADERS: { "Cache-Control": "no-store, private" }, findMemberRequest: vi.fn(), respondWithError: (status: number, error: string) => Response.json({ error }, { status }) }));
vi.mock("@/server/game-sessions/world-access", () => ({ isWorldEntryOpen: () => true }));
import { WorldBusyError } from "@/server/db/game-world-busy";
import { readBoundedBody, readBoundedJson, respondWithWorldReply } from "./world-request";

const TIME = { totalMs: 5000, idleMs: 5000 };

/// Потік без Content-Length: сервер дізнається розмір, лише коли читає.
function buildStream(chunks: number, size: number) {
  const sent = { chunks: 0, isCancelled: false };
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent.chunks === chunks) return controller.close();
      sent.chunks += 1;
      controller.enqueue(new Uint8Array(size).fill(49));
    },
    cancel() { sent.isCancelled = true; },
  });
  return { sent, request: new Request("http://test/", { method: "POST", body, duplex: "half" } as RequestInit) };
}

describe("читання тіла з межею", () => {
  it("збирає тіло, яке вкладається рівно в межу", async () => {
    expect(await readBoundedBody(buildStream(4, 25).request, { bytes: 100, ...TIME })).toHaveLength(100);
  });

  it("безмежний потік обриває одразу після межі, а не читає до кінця", async () => {
    const { sent, request } = buildStream(1_000_000, 1000);
    expect(await readBoundedBody(request, { bytes: 10_000, ...TIME })).toBe("too_large");
    expect(sent.isCancelled).toBe(true);
    expect(sent.chunks).toBeLessThan(15);
  });

  it("чесний Content-Length відхиляє до читання", async () => {
    const { sent, request } = buildStream(3, 10);
    const large = new Request(request, { headers: { "content-length": "999999" } });
    expect(await readBoundedBody(large, { bytes: 100, ...TIME })).toBe("too_large");
    expect(sent.chunks).toBeLessThanOrEqual(1);
  });

  it("хто замовк посеред тіла, того відпускаємо після паузи", async () => {
    let isCancelled = false;
    const body = new ReadableStream<Uint8Array>({ start: (controller) => controller.enqueue(new Uint8Array(3)), cancel() { isCancelled = true; } });
    const request = new Request("http://test/", { method: "POST", body, duplex: "half" } as RequestInit);
    expect(await readBoundedBody(request, { bytes: 100, totalMs: 60_000, idleMs: 30 })).toBe("too_slow");
    expect(isCancelled).toBe(true);
  });

  it("хто шле по байту без пауз, той теж має кінець", async () => {
    let timer: NodeJS.Timeout | undefined;
    const body = new ReadableStream<Uint8Array>({ start: (controller) => void (timer = setInterval(() => controller.enqueue(new Uint8Array(1)), 5)), cancel: () => clearInterval(timer) });
    const request = new Request("http://test/", { method: "POST", body, duplex: "half" } as RequestInit);
    expect(await readBoundedBody(request, { bytes: 1_000_000, totalMs: 100, idleMs: 60_000 })).toBe("too_slow");
  });

  it("коли спільна памʼять скінчилася, тіло далі не читаємо", async () => {
    const { sent, request } = buildStream(1000, 10);
    let left = 25;
    expect(await readBoundedBody(request, { bytes: 100_000, ...TIME, holdBytes: (count) => (left -= count) >= 0 })).toBe("no_room");
    expect(sent.isCancelled).toBe(true);
  });

  it("json: завелике — 413, зіпсоване й порожнє — null", async () => {
    const reply = (await readBoundedJson(buildStream(9, 100).request, 100)) as Response;
    expect(reply.status).toBe(413);
    expect(await readBoundedJson(new Request("http://test/", { method: "POST", body: "{" }), 100)).toBeNull();
    expect(await readBoundedJson(new Request("http://test/", { method: "POST" }), 100)).toBeNull();
    expect(await readBoundedJson(new Request("http://test/", { method: "POST", body: '{"a":1}' }), 100)).toEqual({ a: 1 });
  });
});

describe("відповідь світу", () => {
  const people = { actors: Array.from({ length: 60 }, (_, id) => ({ id, name: `Ґоблін ${id}` })) };
  const respond = (body: unknown, acceptEncoding?: string) =>
    respondWithWorldReply(Promise.resolve(body), new Request("http://test/", { headers: acceptEncoding ? { "accept-encoding": acceptEncoding } : {} }));

  it.each(["gzip", "gzip, deflate, br, zstd", "br;q=1.0, GZIP;q=0.5"])("стискає довге тіло для «%s», і воно розпаковується в те саме", async (accepted) => {
    const response = await respond(people, accepted);
    const packed = Buffer.from(await response.arrayBuffer());
    expect(Object.fromEntries(response.headers)).toEqual({ "cache-control": "no-store, private", "content-encoding": "gzip", "content-type": "application/json", vary: "Accept-Encoding" });
    expect(gunzipSync(packed).toString()).toBe(JSON.stringify(people));
    expect(packed.length).toBeLessThan(JSON.stringify(people).length / 3);
  });

  it.each([undefined, "br", "gzip;q=0", "gzip; q=0.000, br", "x-gzip"])("без згоди на gzip («%s») віддає як було", async (accepted) => {
    const response = await respond(people, accepted);
    expect(response.status).toBe(200);
    expect(Object.fromEntries(response.headers)).toEqual({ "cache-control": "no-store, private", "content-type": "application/json", vary: "Accept-Encoding" });
    expect(await response.text()).toBe(JSON.stringify(people));
  });

  it("коротке тіло не стискає, а межу рахує в байтах, не в літерах", async () => {
    const short = await respond({ isDone: true }, "gzip");
    expect(short.headers.get("content-encoding")).toBeNull();
    expect(await short.json()).toEqual({ isDone: true });
    expect((await respond("ї".repeat(511), "gzip")).headers.get("content-encoding")).toBeNull();
    expect((await respond("ї".repeat(512), "gzip")).headers.get("content-encoding")).toBe("gzip");
  });

  it("закрита сцена, зайнятий світ і справжня поломка лишаються собою", async () => {
    const request = new Request("http://test/", { headers: { "accept-encoding": "gzip" } });
    const closed = await respondWithWorldReply(Promise.resolve(null), request);
    const busy = await respondWithWorldReply(Promise.reject(new WorldBusyError()), request);
    expect([closed.status, await closed.json(), busy.status, await busy.json()]).toEqual([404, { error: "bad_scene" }, 503, { error: "busy" }]);
    expect([closed, busy].map((response) => response.headers.get("content-encoding"))).toEqual([null, null]);
    await expect(respondWithWorldReply(Promise.reject(new Error("поломка")), request)).rejects.toThrow("поломка");
  });
});
