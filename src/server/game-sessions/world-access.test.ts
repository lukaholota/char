import { afterEach, expect, it, vi } from "vitest";
import { canBuildWorlds, canImportModels, canOpenSheetWorkshop, isWorldEntryOpen } from "./world-access";

afterEach(() => vi.unstubAllEnvs());
const listAccess = (userId: number) => [isWorldEntryOpen(), canBuildWorlds(userId), canImportModels(userId), canOpenSheetWorkshop(userId)];

it("без змінної 3D закрите всім", () => {
  vi.stubEnv("WORLD_3D_ACCESS", "");
  expect(listAccess(7)).toEqual([false, false, false, false]);
});

it("список id — закритий пілот: сторонній гравець не бачить 3D на своєму аркуші", () => {
  vi.stubEnv("WORLD_3D_ACCESS", "7, 12");
  expect(listAccess(12)).toEqual([true, true, true, true]);
  expect(listAccess(1)).toEqual([true, false, false, false]);
});

it("all відкриває все, а WORLD_3D_OFF вимикає лише названу частину", () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  vi.stubEnv("WORLD_3D_OFF", "edit, import");
  expect(listAccess(1)).toEqual([true, false, false, true]);
});
