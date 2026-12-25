import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { expect, vi } from "vitest";
import * as eventsRoute from "@/app/api/game-sessions/[id]/events/route";
import * as worldRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/route";
import * as streamRoute from "@/app/api/game-sessions/[id]/stream/route";
import type { GameRollVisibility } from "@/rules/game-roll";
import type { WorldCommand, WorldReply } from "@/rules/world3d/protocol";
import type { Draftless, Mill } from "./game-world-setup";
import { requestUser } from "./signed-in";

type Params = Record<string, string>;
type Handler<P extends Params> = (request: NextRequest, context: { params: Promise<P> }) => Promise<Response>;
type Call = { method?: string; query?: string; body?: unknown; params?: Params; signal?: AbortSignal };
export type HttpReply = { status: number; headers: [string, string][]; text: string };

/// Той самий обробник, що й на сайті: вхід, ліміти, розбір тіла й заголовки — справжні.
export async function open<P extends Params>(handler: Handler<P>, mill: Mill, userId: number, { method = "GET", query = "", body, params = {}, signal }: Call = {}): Promise<Response> {
  const request = new NextRequest(`http://localhost/room${query}`, { method, signal, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return requestUser.run(userId, () => handler(request, { params: Promise.resolve({ id: String(mill.sessionId), sceneId: String(mill.sceneId), ...params } as unknown as P) }));
}
export async function call<P extends Params>(handler: Handler<P>, mill: Mill, userId: number, options: Call = {}): Promise<HttpReply> {
  const response = await open(handler, mill, userId, options);
  return { status: response.status, headers: [...response.headers], text: await response.text() };
}

export const post = (mill: Mill, userId: number, command: Draftless<WorldCommand>, commandId: string = randomUUID()) =>
  call(worldRoute.POST, mill, userId, { method: "POST", body: { v: 1, commandId, ...command } });
export const readReply = ({ status, text }: HttpReply) => {
  expect(status).toBe(200);
  return JSON.parse(text) as WorldReply;
};

export const buildRoll = (label: string, visibility: GameRollVisibility, idempotencyKey: string = randomUUID()) => ({
  idempotencyKey, visibility, source: "FREE", persId: null, label, rolledAt: new Date().toISOString(),
  roll: { d20Mode: null, modeSources: [], groups: [{ sides: 8, values: [3, 4] }], extra: [], bonus: 0, total: 7, check: null },
});
export const postRoll = (mill: Mill, userId: number, roll: ReturnType<typeof buildRoll>) => call(eventsRoute.POST, mill, userId, { method: "POST", body: roll });
export const readJournal = (mill: Mill, userId: number) => call(eventsRoute.GET, mill, userId);

type Heard = { event: string; id: string | null; data: string };
/// Вкладка гравця: слухає потік, доки її не закрили.
export async function openTab(mill: Mill, userId: number, after: number | null = null) {
  const abort = new AbortController();
  const heard: Heard[] = [];
  const response = await open(streamRoute.GET, mill, userId, { query: after === null ? "" : `?after=${after}`, signal: abort.signal });
  expect(response.status).toBe(200);
  const decoder = new TextDecoder();
  let rest = "";
  void response.body!.pipeTo(new WritableStream({
    write(chunk) {
      const blocks = (rest + decoder.decode(chunk, { stream: true })).split("\n\n");
      rest = blocks.pop()!;
      for (const block of blocks) {
        const read = (field: string) => new RegExp(`^${field}: (.*)$`, "mu").exec(block)?.[1] ?? null;
        const event = read("event");
        if (event) heard.push({ event, id: read("id"), data: read("data") ?? "" });
      }
    },
  })).catch(() => undefined);
  await vi.waitFor(() => expect(heard.some(({ event }) => event === "ready")).toBe(true), 10_000);
  const count = (name: string) => heard.filter(({ event }) => event === name).length;
  const listRolls = () => heard.flatMap(({ event, data }) => (event === "roll" ? [JSON.parse(data) as { seq: number; label: string }] : []));
  return { heard, count, listRolls, close: () => abort.abort() };
}
