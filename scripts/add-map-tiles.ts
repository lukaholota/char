/**
 * Owner-run: encode floor, terrain and wall textures for the map editor, upload them to R2 and rewrite the catalog.
 *   tsx scripts/add-map-tiles.ts <manifest.json> [--dry-run --out <dir>]
 * Manifest: [{ "source": "/abs/path.png", "slug": "kim-wood-1", "name": "Руді дошки", "category": "wood", "widthCells": 4 }]
 * widthCells is how many grid cells one copy of the texture covers.
 * Each tile is stored as library/tiles/<slug>.webp (≤1024px edge) and library/tiles/<slug>-96.webp.
 * Slugs already in the store are not uploaded again, so an interrupted run can be repeated.
 */
import dotenv from "dotenv";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { buildMediaObjectKey } from "@/lib/media-url";
import { LIBRARY_TILE_PREFIX, TILE_CATEGORIES, type LibraryTile } from "@/lib/refs/map-tiles";
import { TILE_LIBRARY } from "@/lib/refs/map-tiles-catalog";
import { detectImageType } from "@/server/media/image-processing";
import { hasMediaObject, isMediaStoreConfigured, putMediaObject } from "@/server/media/media-store";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });
dotenv.config({ path: path.resolve(process.cwd(), ".env") });

const CATALOG_PATH = path.resolve(process.cwd(), "src/lib/refs/map-tiles-catalog.ts");
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const FULL_EDGE = 1024;
const THUMBNAIL_EDGE = 96;
const STRIP_THUMBNAIL_RATIO = 4;
const UPLOAD_BATCH = 8;
const CATEGORY_IDS: ReadonlySet<string> = new Set(TILE_CATEGORIES.map((category) => category.id));

type ManifestEntry = LibraryTile & { source: string };

async function main() {
  const { manifestPath, isDryRun, outDir } = readArguments(process.argv.slice(2));
  const manifest = parseManifest(JSON.parse(await readFile(manifestPath, "utf8")));
  if (!isDryRun && !isMediaStoreConfigured()) throw new Error("Задайте R2_MEDIA_* у .env або запустіть з --dry-run --out <dir>");
  if (isDryRun) await mkdir(outDir, { recursive: true });
  const processed: LibraryTile[] = [];
  for (let start = 0; start < manifest.length; start += UPLOAD_BATCH) {
    const batch = manifest.slice(start, start + UPLOAD_BATCH);
    processed.push(...(await Promise.all(batch.map((entry) => processEntry(entry, isDryRun, outDir)))));
    console.log(`${processed.length}/${manifest.length}`);
  }
  if (isDryRun) return console.log(`Dry run: ${processed.length} плиток закодовано в ${outDir}, каталог не змінено`);
  await writeFile(CATALOG_PATH, renderCatalog(mergeCatalog(TILE_LIBRARY, processed)));
  console.log(`Каталог оновлено: ${CATALOG_PATH}`);
}

function readArguments(args: string[]) {
  const outIndex = args.indexOf("--out");
  const manifestPath = args.find((arg, index) => !arg.startsWith("--") && (outIndex === -1 || index !== outIndex + 1));
  if (!manifestPath) throw new Error("Вкажіть шлях до manifest.json");
  const isDryRun = args.includes("--dry-run");
  const outDir = isDryRun && outIndex !== -1 ? (args[outIndex + 1] ?? "") : "";
  if (isDryRun && !outDir) throw new Error("--dry-run потребує --out <dir>");
  return { manifestPath, isDryRun, outDir };
}

function parseManifest(raw: unknown): ManifestEntry[] {
  if (!Array.isArray(raw)) throw new Error("Manifest має бути масивом");
  const slugs = new Set<string>();
  return raw.map((item, index) => {
    const entry = item as Partial<ManifestEntry>;
    const isValid =
      typeof entry.source === "string" && path.isAbsolute(entry.source) && typeof entry.slug === "string" && SLUG_PATTERN.test(entry.slug) && !slugs.has(entry.slug) &&
      typeof entry.name === "string" && entry.name.trim().length > 0 &&
      typeof entry.category === "string" && CATEGORY_IDS.has(entry.category) && typeof entry.widthCells === "number" && entry.widthCells > 0;
    if (!isValid) throw new Error(`Manifest, запис ${index}: перевірте source (абсолютний шлях), slug (унікальний, a-z0-9-), name (назва для майстра), category (з TILE_CATEGORIES), widthCells (понад 0)`);
    slugs.add(entry.slug!);
    return entry as ManifestEntry;
  });
}

async function processEntry({ source, ...tile }: ManifestEntry, isDryRun: boolean, outDir: string): Promise<LibraryTile> {
  const bytes = new Uint8Array(await readFile(source));
  if (!detectImageType(bytes)) throw new Error(`${source}: підходять лише JPEG, PNG або WebP`);
  const fullKey = buildMediaObjectKey(LIBRARY_TILE_PREFIX + tile.slug, "full");
  const thumbnailKey = buildMediaObjectKey(LIBRARY_TILE_PREFIX + tile.slug, "thumbnail");
  if (!isDryRun && (await hasMediaObject(fullKey)) && (await hasMediaObject(thumbnailKey))) return tile;
  const [full, thumbnail] = await Promise.all([encodeWebp(bytes, { width: FULL_EDGE, height: FULL_EDGE, fit: "inside", withoutEnlargement: true }), encodeWebp(bytes, await findThumbnailFrame(bytes))]);
  if (isDryRun) await Promise.all([writeFile(path.join(outDir, path.basename(fullKey)), full), writeFile(path.join(outDir, path.basename(thumbnailKey)), thumbnail)]);
  else await Promise.all([putMediaObject(fullKey, full, "image/webp"), putMediaObject(thumbnailKey, thumbnail, "image/webp")]);
  return tile;
}

/// Смужка стіни, зменшена цілком, у палітрі стає ниткою, тож показуємо її шматок.
async function findThumbnailFrame(source: Uint8Array): Promise<sharp.ResizeOptions> {
  const { width = 1, height = 1 } = await sharp(source).metadata();
  return width / height > STRIP_THUMBNAIL_RATIO
    ? { width: THUMBNAIL_EDGE, height: THUMBNAIL_EDGE / STRIP_THUMBNAIL_RATIO, fit: "cover" }
    : { width: THUMBNAIL_EDGE, height: THUMBNAIL_EDGE, fit: "inside" };
}

async function encodeWebp(source: Uint8Array, frame: sharp.ResizeOptions): Promise<Uint8Array> {
  const encoded = await sharp(source, { failOn: "error" }).resize(frame).webp({ quality: 80, alphaQuality: 90 }).toBuffer();
  return new Uint8Array(encoded);
}

function mergeCatalog(existing: readonly LibraryTile[], added: readonly LibraryTile[]): LibraryTile[] {
  const addedSlugs = new Set(added.map((tile) => tile.slug));
  return [...existing.filter((tile) => !addedSlugs.has(tile.slug)), ...added];
}

function renderCatalog(tiles: readonly LibraryTile[]): string {
  const rows = tiles.map((tile) => `  ${JSON.stringify(tile)},`).join("\n");
  return `import type { LibraryTile } from "@/lib/refs/map-tiles";\n\n// Generated by scripts/add-map-tiles.ts. Do not edit by hand.\nexport const TILE_LIBRARY: readonly LibraryTile[] = [\n${rows}\n];\n`;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
