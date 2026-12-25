import type { ModelReport } from "./inspect-model";
import { ASSET_LEVELS, type AssetPurpose } from "./limits";

export type PhoneLoad = { triangles: number; textureMegabytes: number; verdict: "easy" | "fair" | "heavy" };
/// Розпакована картинка з дрібнішими копіями: чотири байти на піксель і ще третина.
const PIXEL_BYTES = (4 * 4) / 3;
const [EASY_MB, FAIR_MB] = [24, 72];

/// Телефон бере середній рівень. Текстури рахуємо за найбільшою дозволеною стороною: менші займуть менше.
export function estimatePhoneLoad({ triangles, textures }: Pick<ModelReport, "triangles" | "textures">, purpose: AssetPurpose): PhoneLoad {
  const middle = ASSET_LEVELS[purpose][1];
  const textureMegabytes = Math.round((textures * middle.textureSide ** 2 * PIXEL_BYTES) / 1024 / 1024);
  return { triangles: Math.min(triangles, middle.triangles), textureMegabytes, verdict: textureMegabytes <= EASY_MB ? "easy" : textureMegabytes <= FAIR_MB ? "fair" : "heavy" };
}
