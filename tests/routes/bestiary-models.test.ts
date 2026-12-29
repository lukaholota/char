import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/bestiary/models/route";
import { listModelledCreatureKeys } from "@/rules/world3d/modelled-creatures";

const findCurrentUserId = vi.hoisted(() => vi.fn<() => Promise<number | null>>());
vi.mock("@/lib/auth", () => ({ auth: async () => null }));
vi.mock("@/server/db/current-user", () => ({ findCurrentUserId }));

beforeEach(() => findCurrentUserId.mockReset().mockResolvedValue(7));
afterEach(() => vi.unstubAllEnvs());

const readKeys = async (access: string) => {
  vi.stubEnv("WORLD_3D_ACCESS", access);
  return (await GET()).json();
};

it("поки 3D вимкнено, список не віддається і база не чіпається", async () => {
  expect(await readKeys("")).toBeNull();
  expect(findCurrentUserId).not.toHaveBeenCalled();
});

it("у пілоті список бачить лише майстер зі списку", async () => {
  expect(await readKeys("7, 12")).toEqual(listModelledCreatureKeys());
  expect(await readKeys("12")).toBeNull();
});

it("гість без входу списку не отримує", async () => {
  findCurrentUserId.mockResolvedValue(null);
  expect(await readKeys("all")).toBeNull();
});
