import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { addNearLevels, openModelPack } from "@/components/games/world3d/assets/model-pack";
import { openHeroPack } from "@/components/games/world3d/hero/hero-pack";

/// Набір з усіма трьома рівнями, як його бачить докладна картинка.
export function openWholePack(folder: string, name: string) {
  const models = openModelPack(openFile(`${folder}/${name}.bin`));
  addNearLevels(openFile(`${folder}/${name}-near.bin`), models);
  return models;
}

function openFile(path: string) {
  const { buffer, byteOffset, byteLength } = gunzipSync(readFileSync(path));
  return openHeroPack<never>(buffer.slice(byteOffset, byteOffset + byteLength) as ArrayBuffer);
}
