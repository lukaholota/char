import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const FOLDER = join(process.cwd(), "src/components/games/world3d/effects");
/// Три спалахи на секунду — межа WCAG 2.3.1.
const MOST_HERTZ = 3;
const readRates = (source: string) => [
  ...[...source.matchAll(/(?:sin|cos)\([^;]*?(?:\b|v)[aA]ge\s*\*\s*([\d.]+)/g)].map((match) => Number(match[1]) / (Math.PI * 2)),
  ...[...source.matchAll(/(?:floor|fract)\((?:min\()?v?[aA]ge(?:,[\d.]+\))?\s*\*\s*([\d.]+)/g)].map((match) => Number(match[1])),
];

describe("миготіння", () => {
  it.each(readdirSync(FOLDER).filter((name) => /^effect-.*\.ts$/.test(name)))("%s не блимає частіше за межу", (name) => {
    expect(readRates(readFileSync(join(FOLDER, name), "utf8")).filter((hertz) => hertz > MOST_HERTZ)).toEqual([]);
  });

  it("лічильник бачить усі записи миготіння", () => {
    expect(readRates("x=sin(age*43.);z=cos(age*31.);y=hash(floor(age*24.));w=fract(age*9.);")).toEqual([43 / (Math.PI * 2), 31 / (Math.PI * 2), 24, 9]);
  });
});
