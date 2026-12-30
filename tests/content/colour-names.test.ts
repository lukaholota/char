import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import colors from "tailwindcss/colors";
import { expect, it } from "vitest";
import config from "../../tailwind.config";

/// Клас із невідомим кольором Tailwind мовчки пропускає: напис лишається без кольору.
it("кожен колір у класах відомий Tailwind", () => {
  const known = new Set([...Object.keys(colors), ...Object.keys((config.theme?.extend?.colors ?? {}) as object)]);
  const unknown = new Set<string>();
  for (const file of readdirSync("src", { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".tsx"))) {
    for (const [, colour] of readFileSync(join("src", file), "utf8").matchAll(/(?<![\w-])(?:text|bg|border|ring|from|via|to|fill|stroke|outline|shadow|decoration|accent|divide|caret)-([a-z]+)-\d{2,3}(?![\w-])/g)) {
      if (!known.has(colour)) unknown.add(`${colour} (${file})`);
    }
  }
  expect([...unknown]).toEqual([]);
});
