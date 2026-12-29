/**
 * Owner-run: encode map objects for the «Базові обʼєкти» library, upload them to R2 and rewrite the catalog with the picture frames.
 *   tsx scripts/add-object-library.ts <manifest.json> [--dry-run --out <dir>]
 * Manifest: [{ "source": "/abs/path.webp", "slug": "chest-wood-a1", "category": "storage" }]
 * Source art is drawn at 200px per grid cell (Forgotten Adventures), so the width in cells comes from the pixels.
 * Each object is stored as library/objects/<slug>.webp (≤1024px edge) and library/objects/<slug>-96.webp.
 * Slugs already in the store are not uploaded again, so an interrupted run can be repeated.
 */
import dotenv from "dotenv";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { buildMediaObjectKey } from "@/lib/media-url";
import { buildLibraryObjectKey, OBJECT_LIBRARY_CATEGORIES, type LibraryObject } from "@/lib/refs/object-library";
import { OBJECT_LIBRARY } from "@/lib/refs/object-library-catalog";
import frames from "@/lib/refs/object-library-frames.json";
import { detectImageType } from "@/server/media/image-processing";
import { hasMediaObject, isMediaStoreConfigured, putMediaObject } from "@/server/media/media-store";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });
dotenv.config({ path: path.resolve(process.cwd(), ".env") });

const CATALOG_PATH = path.resolve(process.cwd(), "src/lib/refs/object-library-catalog.ts");
const FRAMES_PATH = path.resolve(process.cwd(), "src/lib/refs/object-library-frames.json");
const SEEN_ALPHA = 60;
const SOLID_ALPHA = 200;
const UNKNOWN_COLOR = 0x808080;
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SOURCE_PIXELS_PER_CELL = 200;
const FULL_EDGE = 1024;
const THUMBNAIL_EDGE = 96;
const UPLOAD_BATCH = 8;
const CATEGORY_IDS = new Set(OBJECT_LIBRARY_CATEGORIES.map((category) => category.id));

type ManifestEntry = { source: string; slug: string; category: string };
type FramedObject = { object: LibraryObject; frame: number[] };

async function main() {
  const { manifestPath, isDryRun, outDir } = readArguments(process.argv.slice(2));
  const manifest = parseManifest(JSON.parse(await readFile(manifestPath, "utf8")));
  if (!isDryRun && !isMediaStoreConfigured()) throw new Error("Задайте R2_MEDIA_* у .env або запустіть з --dry-run --out <dir>");
  if (isDryRun) await mkdir(outDir, { recursive: true });
  const processed: FramedObject[] = [];
  for (let start = 0; start < manifest.length; start += UPLOAD_BATCH) {
    const batch = manifest.slice(start, start + UPLOAD_BATCH);
    processed.push(...(await Promise.all(batch.map((entry) => retry(() => processEntry(entry, isDryRun, outDir))))));
    console.log(`${processed.length}/${manifest.length}`);
  }
  if (isDryRun) return console.log(`Dry run: ${processed.length} обʼєктів закодовано в ${outDir}, каталог не змінено`);
  await writeFile(CATALOG_PATH, renderCatalog(mergeCatalog(OBJECT_LIBRARY, processed.map(({ object }) => object))));
  await writeFile(FRAMES_PATH, renderFrames({ ...frames, ...Object.fromEntries(processed.map(({ object, frame }) => [object.slug, frame])) }));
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
      typeof entry.category === "string" && CATEGORY_IDS.has(entry.category);
    if (!isValid) throw new Error(`Manifest, запис ${index}: перевірте source (абсолютний шлях), slug (унікальний, a-z0-9-), category (з OBJECT_LIBRARY_CATEGORIES)`);
    slugs.add(entry.slug!);
    return entry as ManifestEntry;
  });
}

async function processEntry(entry: ManifestEntry, isDryRun: boolean, outDir: string): Promise<FramedObject> {
  const source = new Uint8Array(await readFile(entry.source));
  if (!detectImageType(source)) throw new Error(`${entry.source}: підходять лише JPEG, PNG або WebP`);
  const { width = 0 } = await sharp(source).metadata();
  if (!width) throw new Error(`${entry.source}: не вдалося прочитати розміри`);
  const key = buildLibraryObjectKey(entry.slug);
  const object = { slug: entry.slug, category: entry.category, widthCells: findWidthCells(width) };
  const frame = await measureFrame(source);
  const fullKey = buildMediaObjectKey(key, "full");
  const thumbnailKey = buildMediaObjectKey(key, "thumbnail");
  if (!isDryRun && (await hasMediaObject(fullKey)) && (await hasMediaObject(thumbnailKey))) return { object, frame };
  const [full, thumbnail] = await Promise.all([encodeWebp(source, FULL_EDGE), encodeWebp(source, THUMBNAIL_EDGE)]);
  if (isDryRun) await Promise.all([writeFile(path.join(outDir, path.basename(fullKey)), full), writeFile(path.join(outDir, path.basename(thumbnailKey)), thumbnail)]);
  else await Promise.all([putMediaObject(fullKey, full, "image/webp"), putMediaObject(thumbnailKey, thumbnail, "image/webp")]);
  return { object, frame };
}

async function retry<T>(run: () => Promise<T>, attemptsLeft = 3): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (attemptsLeft <= 1) throw error;
    console.warn(`Повтор після помилки: ${String(error)}`);
    return retry(run, attemptsLeft - 1);
  }
}

const findWidthCells = (widthPixels: number) => Math.max(0.25, Math.round((widthPixels / SOURCE_PIXELS_PER_CELL) * 4) / 4);

async function encodeWebp(source: Uint8Array, edge: number): Promise<Uint8Array> {
  const encoded = await sharp(source, { failOn: "error" }).resize(edge, edge, { fit: "inside", withoutEnlargement: true }).webp({ quality: 80, alphaQuality: 90 }).toBuffer();
  return new Uint8Array(encoded);
}

/// Where the art itself sits on its transparent canvas: left, top, width, height in thousandths, then the canvas aspect and the mean 0xRRGGBB of its middle.
async function measureFrame(source: Uint8Array): Promise<number[]> {
  const { data, info: { width, height } } = await sharp(source).resize(FULL_EDGE, FULL_EDGE, { fit: "inside", withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let [left, right, top, bottom] = [width, 0, height, 0];
  for (let index = 0; index < width * height; index += 1) {
    if (data[index * 4 + 3] <= SEEN_ALPHA) continue;
    const [x, y] = [index % width, Math.floor(index / width)];
    [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x + 1), Math.min(top, y), Math.max(bottom, y + 1)];
  }
  if (right <= left) [left, right, top, bottom] = [0, width, 0, height];
  const color = findMiddleColor(data, width, { left, right, top, bottom });
  const [startX, startY] = [Math.floor((left * 1000) / width), Math.floor((top * 1000) / height)];
  return [startX, startY, Math.ceil((right * 1000) / width) - startX, Math.ceil((bottom * 1000) / height) - startY, Math.round((width * 1000) / height), color];
}

function findMiddleColor(data: Uint8Array, width: number, { left, right, top, bottom }: Record<"left" | "right" | "top" | "bottom", number>): number {
  const [marginX, marginY] = [(right - left) / 4, (bottom - top) / 4];
  const sum = [0, 0, 0, 0];
  for (let y = Math.floor(top + marginY); y < bottom - marginY; y += 1) {
    for (let x = Math.floor(left + marginX); x < right - marginX; x += 1) {
      const at = (y * width + x) * 4;
      if (data[at + 3] < SOLID_ALPHA) continue;
      [0, 1, 2].forEach((part) => { sum[part] += data[at + part]; });
      sum[3] += 1;
    }
  }
  return sum[3] ? sum.slice(0, 3).reduce((hex, part) => hex * 256 + Math.round(part / sum[3]), 0) : UNKNOWN_COLOR;
}

const renderFrames = (all: Record<string, number[]>) => `{\n${Object.entries(all).map(([slug, frame]) => `  ${JSON.stringify(slug)}: [${frame.join(", ")}]`).join(",\n")}\n}\n`;

function mergeCatalog(existing: readonly LibraryObject[], added: readonly LibraryObject[]): LibraryObject[] {
  const addedSlugs = new Set(added.map((object) => object.slug));
  return [...existing.filter((object) => !addedSlugs.has(object.slug)), ...added];
}

function renderCatalog(objects: readonly LibraryObject[]): string {
  const rows = objects.map((object) => `  ${JSON.stringify(object)},`).join("\n");
  return `import type { LibraryObject } from "@/lib/refs/object-library";\n\n// Generated by scripts/add-object-library.ts. Do not edit by hand.\nexport const OBJECT_LIBRARY: readonly LibraryObject[] = [\n${rows}\n];\n`;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
