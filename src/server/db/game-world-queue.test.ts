import { setTimeout as wait } from "node:timers/promises";
import { expect, it, vi } from "vitest";
import { WorldBusyError } from "@/server/db/game-world-busy";
import { createQueue } from "@/server/db/game-world-queue";

const [MILL, TOWER] = [1, 2];

it("команди одного світу йдуть по одній і в порядку надходження, інший світ не чекає", async () => {
  const turns = new Map(), takeTurn = createQueue(5000, turns);
  const [firstEnd, secondEnd] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const log: string[] = [];
  const first = takeTurn(MILL, async () => { log.push("перша"); await firstEnd.promise; return 1; });
  const second = takeTurn(MILL, async () => { log.push("друга"); await secondEnd.promise; return 2; });
  expect(await takeTurn(TOWER, async () => { log.push("вежа"); return 3; })).toBe(3);
  await wait(20);
  expect(log).toEqual(["перша", "вежа"]);
  firstEnd.resolve();
  expect(await first).toBe(1);
  await wait(20);
  const third = takeTurn(MILL, async () => { log.push("третя"); return 4; });
  await wait(20);
  expect(log).toEqual(["перша", "вежа", "друга"]);
  secondEnd.resolve();
  expect(await Promise.all([second, third])).toEqual([2, 4]);
  expect(log).toEqual(["перша", "вежа", "друга", "третя"]);
  await vi.waitFor(() => expect(turns.size).toBe(0));
});

it("відмова й виняток не зупиняють черги", async () => {
  const turns = new Map(), takeTurn = createQueue(5000, turns);
  const failed = takeTurn(MILL, async () => { throw new Error("база"); });
  const broken = takeTurn(MILL, () => { throw new Error("ще до запиту"); });
  const refused = takeTurn(MILL, async () => ({ ok: false }));
  const done = takeTurn(MILL, async () => ({ ok: true }));
  await expect(failed).rejects.toThrow("база");
  await expect(broken).rejects.toThrow("ще до запиту");
  expect(await Promise.all([refused, done])).toEqual([{ ok: false }, { ok: true }]);
  await vi.waitFor(() => expect(turns.size).toBe(0));
});

it("хто не дочекався, дістає «зайнято» і вже не виконується, а завислий не тримає наступних", async () => {
  const turns = new Map(), takeTurn = createQueue(300, turns);
  const hung = Promise.withResolvers<string>();
  const late = vi.fn(async () => "запізно");
  const first = takeTurn(MILL, () => hung.promise);
  const abandoned = expect(takeTurn(MILL, late)).rejects.toBeInstanceOf(WorldBusyError);
  await wait(150);
  expect(await takeTurn(MILL, async () => "наступна")).toBe("наступна");
  await abandoned;
  expect(late).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(turns.size).toBe(0));
  hung.resolve("усе ж дописано");
  expect(await first).toBe("усе ж дописано");
});
