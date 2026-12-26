/// Те, що читає сама кнопка входу: профіль графіки цього пристрою, аркуші до нього й автовхід. Її вантажить кожна кімната, тож решта налаштувань і запити — у world-client.ts.
/// У браузерах гравців уже збережено high і light: значення лишаються, змінилися лише підписи.
export const WORLD_PROFILES = ["economy", "light", "high", "ultra"] as const;
export type WorldProfile = (typeof WORLD_PROFILES)[number];
export type WorldQuality = "auto" | WorldProfile;

export const WORLDS_CLOSED = "3D-світи зараз недоступні. Сцену збережено, а аркуші, черга й журнал працюють далі.";

export const QUALITY_KEY = "world3d:quality";
export const TUNING_KEY = "world3d:tuning";
export const GPU_LOST_KEY = "world3d:gpu-lost";
const AUTO_ENTRY_KEY = "world3d:auto-entry";

const isPhone = () => window.matchMedia("(pointer: coarse)").matches;
export const findDevice = () => (!isPhone() ? "computer" : Math.min(screen.width, screen.height) < 600 ? "phone" : "tablet");
/// Ultra лише для компʼютерів, і то власним вибором: телефон її не тягне, а «Авто» не вгадує.
export const canUseUltra = () => !isPhone();
export const findAllowedProfile = (stored: unknown) => WORLD_PROFILES.find((profile) => profile === stored && (profile !== "ultra" || canUseUltra()));

export const readWorldQuality = (): WorldQuality => findAllowedProfile(readStored(QUALITY_KEY)) ?? "auto";

export function readStoredTuning(): Record<string, unknown> {
  try {
    return Object(JSON.parse(readStored(TUNING_KEY) ?? "{}")) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/// «Авто» стартує з того, що пристрій напевно потягне. Safari не каже про памʼять нічого, тож там єдина чесна ознака браку — світ, який відеокарта вже закривала.
export function pickWorldProfile(quality: WorldQuality): WorldProfile {
  if (quality !== "auto") return quality;
  const isShort = ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4 || readStored(GPU_LOST_KEY) === "yes";
  if (isPhone()) return isShort ? "economy" : "light";
  return isShort ? "light" : "high";
}

export const WORLD_SHEETS = ["ground", "height", "plants"] as const;
/// Атласи замовляє вже кнопка входу, поки рушій ще їде.
export type SheetSet = "light" | "high" | "ultra";
export const SHEET_SETS: Record<WorldProfile, SheetSet> = { economy: "light", light: "light", high: "high", ultra: "ultra" };
export const pickSheetSet = () => SHEET_SETS[findAllowedProfile(readStoredTuning().textures) ?? pickWorldProfile(readWorldQuality())];
export const listSheetUrls = (quality: SheetSet) => WORLD_SHEETS.map((name) => `/world3d/environment/${quality}/${name}.webp`);

/// Сам світ відкривається лише там, де людина сама це ввімкнула, і ніколи — в режимі економії трафіку.
export const isAutoEntryChosen = () => readStored(AUTO_ENTRY_KEY) === "on";
export const canEnterAtOnce = () => isAutoEntryChosen() && !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
export const saveAutoEntry = (isOn: boolean) => writeStored(AUTO_ENTRY_KEY, isOn ? "on" : "off");

export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /// Приватний режим: вибір діє до кінця відвідування.
  }
}
