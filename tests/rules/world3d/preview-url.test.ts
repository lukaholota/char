import { existsSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HALL } from "@/rules/world3d/edit/furnish-hall";
import { HOMESTEAD } from "@/rules/world3d/edit/homestead";
import { VIGNETTE_IDS } from "@/rules/world3d/edit/vignette-sets";
import { findPreviewUrl, type PreviewKind } from "@/rules/world3d/preview-url";
import { WORLD_TEMPLATES } from "@/rules/world3d/template-names";
import { LIBRARY_ASSEMBLIES } from "@/rules/world3d/templates/library";

const CATALOGUE: Record<PreviewKind, readonly string[]> = {
  map: WORLD_TEMPLATES,
  library: LIBRARY_ASSEMBLIES.map(({ id }) => id),
  set: [...VIGNETTE_IDS, HOMESTEAD, HALL],
};
const urls = Object.entries(CATALOGUE).flatMap(([kind, ids]) => ids.map((id) => findPreviewUrl(kind as PreviewKind, id)));

describe("превʼю каталогу", () => {
  it("кожна мапа, заготовка й набір має свою картинку — інакше bun scripts/world-previews/render.ts", () => {
    expect(urls.filter((url) => !existsSync(`public${url}`))).toEqual([]);
  });

  it("картинок без господаря не лишилося", () => {
    const known = new Set(urls.map((url) => url.split("/").pop()));
    expect(readdirSync("public/world3d/previews").filter((file) => !known.has(file))).toEqual([]);
  });
});
