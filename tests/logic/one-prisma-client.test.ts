import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllEnvs());

it("дві копії модуля бази в production ділять один клієнт", async () => {
  vi.stubEnv("NODE_ENV", "production");
  const pages = await import("@/lib/prisma");
  vi.resetModules();
  const api = await import("@/lib/prisma");
  expect(api).not.toBe(pages);
  expect(api.prisma === pages.prisma).toBe(true);
});
