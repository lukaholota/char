import { readdirSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { listSheetUrls, pickSheetSet, pickWorldProfile, readWorldQuality, readWorldTuning, SHEET_SETS, WORLD_PROFILES } from "@/components/games/world-client";
import { findGraphics } from "@/components/games/world3d/graphics-presets";

const { ultra: sheetsToday } = SHEET_SETS;
/// Поки власних файлів Ultra немає, вона бере високі. Межу перевіряємо так, ніби вони вже є.
beforeEach(() => { SHEET_SETS.ultra = "ultra"; });
afterEach(() => {
  SHEET_SETS.ultra = sheetsToday;
  vi.unstubAllGlobals();
});

const DEVICES = [true, false].flatMap((isPhone) => [undefined, 4, 8, 64].flatMap((memory) => ["", "yes"].map((lost) => ({ isPhone, memory, lost }))));
const CHOICES = [undefined, "auto", ...WORLD_PROFILES].flatMap((quality) => [undefined, ...WORLD_PROFILES].map((textures) => ({ quality, textures })));

function listVisits() {
  return DEVICES.flatMap(({ isPhone, memory, lost }) => CHOICES.map(({ quality, textures }) => {
    const stored: Record<string, string | undefined> = { "world3d:gpu-lost": lost, "world3d:quality": quality, "world3d:tuning": JSON.stringify({ textures }) };
    vi.stubGlobal("window", { matchMedia: () => ({ matches: isPhone }) });
    vi.stubGlobal("navigator", { deviceMemory: memory });
    vi.stubGlobal("localStorage", { getItem: (key: string) => stored[key] ?? null });
    const profile = pickWorldProfile(readWorldQuality());
    return { isPhone, quality, textures, profile, ordered: listSheetUrls(pickSheetSet()), played: listSheetUrls(findGraphics(profile, readWorldTuning()).sheets) };
  }));
}
const isUltraFile = (url: string) => url.includes("/ultra/");

it("файли Ultra їдуть лише на компʼютер і лише тому, хто сам її вибрав", () => {
  const visits = listVisits();
  const hasUltra = visits.filter(({ ordered, played }) => [...ordered, ...played].some(isUltraFile));
  const chosen = visits.filter(({ isPhone, quality, textures }) => !isPhone && (textures ?? quality) === "ultra");
  expect(chosen.length).toBeGreaterThan(0);
  expect(hasUltra).toEqual(chosen);
});

it("«Авто» й телефон ніколи не беруть профіль Ultra", () => {
  const visits = listVisits();
  expect(visits.filter(({ profile }) => profile === "ultra").every(({ isPhone, quality }) => !isPhone && quality === "ultra")).toBe(true);
  expect(new Set(visits.filter(({ isPhone }) => isPhone).map(({ profile }) => profile))).not.toContain("ultra");
});

it("кнопка входу замовляє саме ті файли, які потім бере світ", () => {
  listVisits().forEach(({ ordered, played }) => expect(ordered).toEqual(played));
});

/// Нова тека Ultra поза оточенням обійшла б перевірку вище: спершу додайте її завантаження туди.
it("інших файлів Ultra на сайті немає", () => {
  const folders = readdirSync("public/world3d", { recursive: true, encoding: "utf8" }).filter((path) => /(^|\/)ultra$/.test(path));
  expect(folders.filter((path) => path !== "environment/ultra")).toEqual([]);
});
