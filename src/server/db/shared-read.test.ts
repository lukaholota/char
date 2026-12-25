import { expect, it, vi } from "vitest";
import { createSharedRead } from "./shared-read";

const waitForTurn = () => new Promise((resolve) => setTimeout(resolve, 5));

function createSlowRead(limitMs?: number) {
  const started: Array<{ key: string; finish: (value: string) => void; fail: (error: Error) => void }> = [];
  const read = createSharedRead((room: number, after: number) => new Promise<string>((finish, fail) => started.push({ key: `${room}:${after}`, finish, fail })), limitMs);
  return { read, started };
}

it("хто прийшов разом — ділить одне читання, інша кімната читає своє", async () => {
  const { read, started } = createSlowRead();
  const together = [read(1, 0), read(1, 0), read(1, 0)];
  const other = read(2, 0);
  await waitForTurn();
  expect(started.map(({ key }) => key)).toEqual(["1:0", "2:0"]);
  started[0].finish("перша");
  started[1].finish("друга");
  expect(await Promise.all(together)).toEqual(["перша", "перша", "перша"]);
  expect(await other).toBe("друга");
});

it("хто прийшов під час читання, чекає нового, і воно одне на всіх", async () => {
  const { read, started } = createSlowRead();
  const early = read(1, 0);
  await waitForTurn();
  const late = [read(1, 0), read(1, 0)];
  await waitForTurn();
  expect(started).toHaveLength(1);
  started[0].finish("до запису");
  expect(await early).toBe("до запису");
  await waitForTurn();
  expect(started).toHaveLength(2);
  started[1].finish("після запису");
  expect(await Promise.all(late)).toEqual(["після запису", "після запису"]);
});

it("готова відповідь не зберігається: наступний читає базу знову", async () => {
  const load = vi.fn(async (room: number) => room);
  const read = createSharedRead(load);
  await read(1);
  await waitForTurn();
  await read(1);
  expect(load).toHaveBeenCalledTimes(2);
});

it("помилку дістають усі, хто чекав, а наступне читання її не успадковує", async () => {
  const { read, started } = createSlowRead();
  const failed = Promise.allSettled([read(1, 0), read(1, 0)]);
  await waitForTurn();
  const next = read(1, 0);
  started[0].fail(new Error("база не відповіла"));
  expect((await failed).map(({ status }) => status)).toEqual(["rejected", "rejected"]);
  await waitForTurn();
  started[1].finish("ціла");
  expect(await next).toBe("ціла");
});

it("читання, що впало ще до запиту, не лишає кімнату зламаною", async () => {
  const load = vi.fn((room: number) => Promise.resolve(room)).mockImplementationOnce(() => { throw new Error("клієнт не готовий"); });
  const read = createSharedRead(load);
  await expect(read(1)).rejects.toThrow("клієнт не готовий");
  expect(await read(1)).toBe(1);
});

it("завислий запит не тримає кімнату довше за межу", async () => {
  const { read, started } = createSlowRead(20);
  const stuck = read(1, 0);
  await waitForTurn();
  const next = read(1, 0);
  await expect(stuck).rejects.toThrow("timed out");
  await waitForTurn();
  started[1].finish("ціла");
  expect(await next).toBe("ціла");
});
