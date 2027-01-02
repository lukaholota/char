/// bun scripts/world3d/sounds/studio/publish.ts  -> public/sounds/spells/*.mp3 and src/rules/world3d/spells/spell-sound-catalog.ts
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

import { LOOP_LAP } from "@/components/games/world3d/sound/sound-catalog";

const SOURCE = ".shots/sound-proto/batch";
const FOLDER = "public/sounds/spells";
const CATALOG = "src/rules/world3d/spells/spell-sound-catalog.ts";
const RATE = 48_000;
const FRAME_BYTES = 4;

const spells: { key: string; family: string; size: "big" | "small" }[] = JSON.parse(readFileSync(`${SOURCE}/map.json`, "utf8"));
const names = readdirSync(`${SOURCE}/final`).filter((file) => file.endsWith(".mp3")).map((file) => file.slice(0, -4)).sort();

const known = new Set(names);
const silent = spells.filter(({ key, family, size }) => ["cast", "impact"].some((stage) => !known.has(`spell.${key}.${stage}`) && !known.has(`family.${family}.${stage}-${size}`)));
assert.deepEqual(silent.map(({ key }) => key), [], "every spell has a cast and an impact sound");

const files: Record<string, string> = {};
const loops: Record<string, number> = {};

/// Кінець петлі перед початком і початок після кінця: кодек mp3 розмиває краї, а відтинок усередині лишається безшовним.
function wrapLoop(path: string) {
  const ffmpeg = (args: string[], input?: Buffer) => execFileSync("ffmpeg", ["-v", "error", ...args], { input, maxBuffer: 1 << 26 });
  const raw = ["-f", "s16le", "-ar", String(RATE), "-ac", "2"];
  const pcm = ffmpeg(["-i", path, ...raw, "-"]);
  const lap = Math.round(LOOP_LAP * RATE) * FRAME_BYTES;
  const wrapped = Buffer.concat([pcm.subarray(-lap), pcm, pcm.subarray(0, lap)]);
  const bytes = ffmpeg([...raw, "-i", "-", "-b:a", "160k", "-f", "mp3", "-"], wrapped);
  return { bytes, seconds: pcm.length / FRAME_BYTES / RATE };
}

rmSync(FOLDER, { recursive: true, force: true });
mkdirSync(FOLDER, { recursive: true });
for (const name of names) {
  const path = `${SOURCE}/final/${name}.mp3`;
  const isLoop = /\.(aim|sustain)$/.test(name);
  const { bytes, seconds } = isLoop ? wrapLoop(path) : { bytes: readFileSync(path), seconds: 0 };
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 8);
  writeFileSync(`${FOLDER}/${name}.${hash}.mp3`, bytes);
  files[name] = hash;
  if (isLoop) loops[name] = Number(seconds.toFixed(3));
}

const families = Object.fromEntries(spells.map(({ key, family, size }) => [key, [family, size]]));
writeFileSync(CATALOG, `/// Згенеровано scripts/world3d/sounds/studio/publish.ts: не редагувати.
export const SPELL_SOUND_FILES: Readonly<Record<string, string>> = ${JSON.stringify(files)};
/// Довжина петлі всередині файлу з запасом LOOP_LAP по краях, с.
export const SPELL_LOOP_SECONDS: Readonly<Record<string, number>> = ${JSON.stringify(loops)};
export const SPELL_SOUND_FAMILIES: Readonly<Record<string, readonly [family: string, size: "big" | "small"]>> = ${JSON.stringify(families).replaceAll('"],', '"],\n')};
`);
console.log(names.length, "sounds,", Object.keys(loops).length, "loops,", spells.length, "spells");
