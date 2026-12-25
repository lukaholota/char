import { z } from "zod";
import { AssetRefusal, requireLightEnough, ASSET_LIMITS } from "./limits";
import { BinChunks, packGlb } from "./pack-glb";
import { readImageSize } from "./read-image-size";

const size = z.number().int().min(0).max(ASSET_LIMITS.sourceBytes);
/// Лише те, що змінює пакування. Решту файлу перевірить openGlb, коли все вже буде разом.
const draft = z.looseObject({
  buffers: z.array(z.looseObject({ uri: z.string(), byteLength: size })).max(1000).default([]),
  bufferViews: z.array(z.looseObject({ buffer: z.number().int().min(0), byteOffset: size.default(0) })).max(ASSET_LIMITS.accessors).default([]),
  images: z.array(z.looseObject({ uri: z.string().optional() })).max(1000).default([]),
});

/// Збирає .gltf і файли поруч із ним в один .glb. Ключі files — імена, під якими людина їх вибрала.
export function packGltf(source: Uint8Array, files: ReadonlyMap<string, Uint8Array>): Uint8Array {
  const gltf = readDraft(source);
  requireAllFiles(gltf, files);
  const bin = new BinChunks();
  const starts = gltf.buffers.map(({ uri, byteLength }) => bin.add(readBuffer(uri, byteLength, files)));
  const bufferViews: object[] = gltf.bufferViews.map((view) => {
    const start = starts[view.buffer];
    if (start === undefined) throw new AssetRefusal("Файл .gltf пошкоджено: він посилається на дані, яких не описує. Збережіть його ще раз.");
    return { ...view, buffer: 0, byteOffset: start + view.byteOffset };
  });
  const images = gltf.images.map(({ uri, ...image }) => {
    if (uri === undefined) return image;
    const bytes = readData(uri, files);
    bufferViews.push({ buffer: 0, byteOffset: bin.add(bytes), byteLength: bytes.byteLength });
    return { ...image, mimeType: `image/${readImageSize(bytes)?.type ?? "png"}`, bufferView: bufferViews.length - 1 };
  });
  requireLightEnough(bin.size, ASSET_LIMITS.sourceBytes, "Файли разом завеликі");
  return packGlb({ ...gltf, buffers: bin.size ? [{ byteLength: bin.size }] : [], bufferViews, images }, bin.join());
}

function readDraft(source: Uint8Array) {
  try {
    return draft.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(source)));
  } catch {
    throw new AssetRefusal("Не вдалося прочитати .gltf: опис моделі пошкоджено. Збережіть її ще раз, найкраще одним файлом .glb.");
  }
}

function requireAllFiles({ buffers, images }: z.infer<typeof draft>, files: ReadonlyMap<string, Uint8Array>) {
  const links = [...buffers, ...images].flatMap(({ uri }) => (uri === undefined || isEmbedded(uri) ? [] : [uri]));
  const remote = links.find((uri) => /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(uri));
  if (remote) throw new AssetRefusal(`Модель бере дані з адреси «${remote.slice(0, 80)}», а ми читаємо лише вибрані файли. Збережіть усе в одному .glb.`);
  const missing = [...new Set(links.filter((uri) => !findNamedFile(uri, files)).map(readFileName))];
  if (missing.length) throw new AssetRefusal(`Бракує файлів: ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ` і ще ${missing.length - 5}` : ""}. Виберіть їх разом із .gltf.`);
}

const isEmbedded = (uri: string) => /^data:/i.test(uri);

function readBuffer(uri: string, byteLength: number, files: ReadonlyMap<string, Uint8Array>): Uint8Array {
  const bytes = readData(uri, files);
  if (bytes.byteLength < byteLength) throw new AssetRefusal(`Файл ${isEmbedded(uri) ? "моделі" : `«${readFileName(uri)}»`} коротший, ніж треба. Збережіть модель ще раз.`);
  return bytes.subarray(0, byteLength);
}

function readData(uri: string, files: ReadonlyMap<string, Uint8Array>): Uint8Array {
  if (!isEmbedded(uri)) return findNamedFile(uri, files) ?? new Uint8Array();
  try {
    return Uint8Array.from(atob(uri.slice(uri.indexOf(",") + 1)), (letter) => letter.charCodeAt(0));
  } catch {
    throw new AssetRefusal("Вбудовані дані моделі пошкоджено. Збережіть її ще раз одним файлом .glb.");
  }
}

/// Посилання — лише ключ для пошуку серед вибраних файлів. Коли людина вибрала файли без тек, вистачає імені, якщо воно одне.
export function findNamedFile(uri: string, files: ReadonlyMap<string, Uint8Array>): Uint8Array | null {
  const wanted = cleanLink(uri).toLowerCase();
  const named = [...files].filter(([name]) => readFileName(name).toLowerCase() === readFileName(wanted));
  const exact = named.find(([name]) => name.toLowerCase() === wanted || name.toLowerCase().endsWith(`/${wanted}`));
  return exact?.[1] ?? (named.length === 1 ? named[0][1] : null);
}

function cleanLink(uri: string): string {
  let link = uri;
  try {
    link = decodeURIComponent(uri);
  } catch {
    /// Імʼя зі знаком % без коду лишаємо як є.
  }
  return link.replaceAll("\\", "/").replace(/^(\.\/)+/, "");
}
const readFileName = (uri: string) => cleanLink(uri).split("/").at(-1) ?? "";
