import { readFileSync } from "node:fs";
import path from "node:path";
import { build, type Metafile } from "esbuild";
import { beforeAll, describe, expect, it } from "vitest";

/// Оболонку (layout, межі помилок) вантажить кожна сторінка сайту: зайвий імпорт тут платять усі.
const SHELL_ENTRIES = ["src/app/layout.tsx", "src/app/error.tsx"];
const GLOBAL_ERROR = "src/app/global-error.tsx";
const WORLD_ENTRY = "src/components/games/WorldEntry.tsx";
const WORLD_ROOM = "src/components/games/world3d/WorldRoom.tsx";
const HERO_LOOK = "src/components/games/hero-workshop/HeroLookDialog.tsx";

const HEAVY_IN_SHELL = [
  { what: "словник перекладів", pattern: /^src\/lib\/refs\/translation\.ts$/, instead: "малий файл поруч, як damage-type-labels.ts" },
  { what: "геометрія мапи", pattern: /^src\/rules\/game-(map|grid|areas)\.ts$/, instead: "area-shapes.ts" },
  { what: "3D-світ", pattern: /^src\/(components\/games\/(world3d\/|WorldEntry|world-(client|profile|opening))|rules\/world3d\/)/, instead: "import() за дією гравця" },
];

let inputs: Metafile["inputs"];

beforeAll(async () => {
  const root = path.resolve(import.meta.dirname, "../..");
  const { metafile } = await build({
    absWorkingDir: root,
    entryPoints: [...SHELL_ENTRIES, GLOBAL_ERROR, WORLD_ENTRY, HERO_LOOK],
    alias: { "@": path.join(root, "src") },
    bundle: true,
    splitting: true,
    format: "esm",
    packages: "external",
    metafile: true,
    write: false,
    outdir: "shell-weight",
    logLevel: "error",
    loader: { ".css": "empty" },
  });
  inputs = metafile.inputs;
});

const listStaticImports = (file: string) =>
  inputs[file].imports.filter((found) => !found.external && found.kind !== "dynamic-import").map((found) => found.path);

/// Сервер теж читає layout, тож рахуємо лише те, що лежить за межею "use client"; серверні дії в браузер не їдуть.
function collectClientFiles(entries: string[], areEntriesClient = false): string[] {
  const visited = new Set<string>();
  const client = new Set<string>();
  const visit = (file: string, isUnderClient: boolean) => {
    const source = readFileSync(path.resolve(import.meta.dirname, "../..", file), "utf8");
    if (/^\s*["']use server["']/.test(source)) return;
    const isClient = isUnderClient || /^\s*["']use client["']/m.test(source);
    const seen = isClient ? client : visited;
    if (seen.has(file)) return;
    seen.add(file);
    for (const next of listStaticImports(file)) visit(next, isClient);
  };
  for (const entry of entries) visit(entry, areEntriesClient);
  return [...client];
}

describe("вага оболонки, яку вантажить кожна сторінка", () => {
  it.each(HEAVY_IN_SHELL)("$what не лежить у спільній частині", ({ pattern, instead }) => {
    const files = collectClientFiles(SHELL_ENTRIES);
    expect(files).toContain("src/lib/components/dice/DiceTray.tsx");
    expect(files.filter((file) => pattern.test(file)), `замість цього: ${instead}`).toEqual([]);
  });

  it("global-error несе лише простий екран і звіт про помилку", () => {
    expect(collectClientFiles([GLOBAL_ERROR]).sort()).toEqual([
      GLOBAL_ERROR,
      "src/app/globals.css",
      "src/components/errors/PlainErrorScreen.tsx",
      "src/lib/monitoring/report-error.ts",
    ]);
  });

  it("кнопка входу у 3D не тягне в кімнату того, що потрібне лише після натискання", () => {
    const files = collectClientFiles([WORLD_ENTRY]);
    expect(files).toContain("src/components/games/world-profile.ts");
    expect(files.filter((file) => /\/(world3d\/|world-(client|usage|opening)\.)/.test(file))).toEqual([]);
  });

  /// zod — понад 60 КіБ до першого кадру на телефоні; схеми лежать окремо від сталих, які бере клієнт.
  it("вхід у 3D не тягне zod: до першого кадру клієнт нічого ним не перевіряє", () => {
    const files = collectClientFiles([WORLD_ROOM, "src/components/games/world-opening.ts"], true);
    expect(files).toContain("src/rules/world3d/loot.ts");
    expect(files.filter((file) => inputs[file].imports.some(({ path: from, kind }) => from === "zod" && kind !== "dynamic-import"))).toEqual([]);
  });

  it("аркуш персонажа не несе майстерні, доки її не відкрили", () => {
    expect(collectClientFiles([HERO_LOOK]).sort()).toEqual([HERO_LOOK, "src/lib/offline/chunk-load-error.ts"]);
  });
});
