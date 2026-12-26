// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@sentry/nextjs", () => ({ captureMessage: vi.fn() }));

import { diceService } from "./diceService";

type Message = { action: string; id?: string; options?: { rollId: string; id: string; theme: string } };
type Reply = { action: string; id?: string; rollId?: string; die?: { rollId: string; value: number } };

/// Справжній dice-box, а підмінено лише його воркери: фізику й полотно.
class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((event: { data: Reply }) => void) | null = null;
  sent: Message[] = [];
  constructor() { FakeWorker.all.push(this); }
  postMessage(message: Message) {
    this.sent.push(message);
    if (message.action === "init") queueMicrotask(() => this.reply({ action: "init-complete" }));
    if (message.action === "loadTheme") queueMicrotask(() => this.reply({ action: "theme-loaded", id: message.options!.theme }));
  }
  reply(data: Reply) { this.onmessage?.({ data }); }
}

const findTable = () => FakeWorker.all.find(({ sent }) => sent.some(({ action }) => action === "loadTheme"))!;
const listThrown = () => findTable().sent.filter(({ action }) => action === "addDie").map(({ options }) => options!);
const land = (rollId: string, value: number) => findTable().reply({ action: "roll-result", die: { rollId, value } });

beforeEach(async () => {
  document.body.innerHTML = '<div id="dice-box"></div>';
  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal("OffscreenCanvas", class {});
  vi.stubGlobal("WebGLRenderingContext", class {});
  vi.stubGlobal("MessageChannel", class { port1 = {}; port2 = {}; });
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ name: "default", systemName: "default", theme: "default", diceAvailable: ["d4", "d6", "d8", "d10", "d12", "d20", "d100"] }), { headers: { "content-type": "application/json" } }));
  Object.assign(HTMLCanvasElement.prototype, { getContext: () => ({}), transferControlToOffscreen: () => ({}) });
  await diceService.init("#dice-box");
});

afterEach(() => vi.unstubAllGlobals());

it("кубики закрито чи кинуто знову, поки вони котяться: запізнілий результат нічого не ламає й не рахується", async () => {
  const onRolled = vi.fn();
  diceService.onRollComplete(onRolled);
  expect(diceService.getStatus()).toBe("ready");

  void diceService.roll(2, 6);
  await vi.waitFor(() => expect(listThrown()).toHaveLength(2));
  const [first, second] = listThrown().map(({ rollId }) => rollId);
  diceService.clear();
  expect(() => land(first, 6)).not.toThrow();

  diceService.clear();
  expect(() => land(second, 5)).not.toThrow();

  void diceService.roll(1, 20);
  await vi.waitFor(() => expect(listThrown()).toHaveLength(3));
  expect(() => land(second, 5)).not.toThrow();
  expect(() => land(first, 6)).not.toThrow();
  land(listThrown()[2].rollId, 17);
  findTable().reply({ action: "roll-complete" });
  expect(onRolled).toHaveBeenCalledOnce();
  expect(onRolled.mock.calls[0][0]).toMatchObject({ total: 17, rolls: [{ sides: 20, value: 17 }] });
});
