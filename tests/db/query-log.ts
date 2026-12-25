import { Client } from "pg";
import { vi } from "vitest";

/// Усі запити, які база дістала, поки йшла дія: разом із BEGIN, COMMIT і сигналами.
export async function listQueries(run: () => Promise<unknown>): Promise<string[]> {
  const texts: string[] = [];
  const query = Client.prototype.query;
  const spy = vi.spyOn(Client.prototype, "query").mockImplementation(function (this: Client, ...args: unknown[]) {
    texts.push(typeof args[0] === "string" ? args[0] : (args[0] as { text: string }).text);
    return Reflect.apply(query, this, args);
  } as never);
  try {
    await run();
  } finally {
    spy.mockRestore();
  }
  return texts;
}
