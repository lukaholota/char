import { Color, type Vector2 } from "three";
import { MTLLoader } from "three/examples/jsm/loaders/MTLLoader.js";
import { AssetRefusal } from "@/rules/world3d/assets/limits";
import { findNamedFile } from "@/rules/world3d/assets/pack-gltf";
import { readImageSize } from "@/rules/world3d/assets/read-image-size";

/// repeat і offset — як розтягнуто картинку в самому .mtl.
export type MeshImage = { bytes: Uint8Array; type: "png" | "jpeg"; repeat: Vector2; offset: Vector2 };
/// pbr і rest — поля матеріалу glTF; картинку й колір дописує той, хто складає файл.
export type MeshMaterial = { color: number[]; pbr: object; rest?: object; image?: MeshImage };
type RawMaterial = Record<string, string | number[] | undefined>;

/// Матеріали .mtl за назвами, лише ті, що є в моделі. Блиск і бампи старого формату передаємо приблизно, картинку кольору — точно.
export function readMtl(text: string, names: readonly string[], files: ReadonlyMap<string, Uint8Array>): Map<string, MeshMaterial> {
  const loader = new MTLLoader().parse(text, "");
  const known = loader.materialsInfo as Record<string, RawMaterial>;
  const used = names.flatMap((name) => (Object.hasOwn(known, name) ? [{ name, raw: known[name], map: findColorMap(loader, known[name]) }] : []));
  const missing = [...new Set(used.flatMap(({ map }) => (map && !findNamedFile(map.url, files) ? [map.url.split(/[\\/]/).at(-1)!] : [])))];
  if (missing.length) throw new AssetRefusal(`Бракує текстур: ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ` і ще ${missing.length - 5}` : ""}. Виберіть їх разом із .obj і .mtl або приберіть .mtl, щоб узяти один колір.`);
  return new Map(used.map(({ name, raw, map }) => [name, buildMaterial(raw, map && { ...readImage(map.url, files), repeat: map.scale, offset: map.offset })]));
}

function findColorMap(loader: ReturnType<MTLLoader["parse"]>, { map_kd: map }: RawMaterial) {
  if (typeof map !== "string" || !map) return null;
  return loader.getTextureParams(map, {} as Parameters<typeof loader.getTextureParams>[1]) as { url: string; scale: Vector2; offset: Vector2 };
}

function readImage(url: string, files: ReadonlyMap<string, Uint8Array>): Pick<MeshImage, "bytes" | "type"> {
  const bytes = findNamedFile(url, files)!;
  const type = readImageSize(bytes)?.type;
  if (!type || type === "webp") throw new AssetRefusal(`Картинку «${url.split(/[\\/]/).at(-1)}» не прочитати. Збережіть її як PNG чи JPEG і виправте назву в .mtl.`);
  return { bytes, type };
}

function buildMaterial(raw: RawMaterial, image: MeshImage | null): MeshMaterial {
  const read = (key: string, spare: number) => {
    const value = parseFloat(String(raw[key] ?? ""));
    return Number.isFinite(value) ? value : spare;
  };
  const share = (value: number) => Math.min(Math.max(value, 0), 1);
  const opacity = share(raw.d === undefined ? 1 - read("tr", 0) : read("d", 1));
  /// Старі програми пишуть поруч із картинкою чорний чи сірий колір, який її псує.
  const color = image ? [1, 1, 1] : toLinear(raw.kd) ?? [0.8, 0.8, 0.8];
  const isCutout = raw.map_d !== undefined && raw.map_d === raw.map_kd;
  return {
    color: [...color, opacity],
    pbr: {
      metallicFactor: share(read("pm", 0)),
      /// Так само рахує імпорт Blender: Ns 0 — матове, 1000 — дзеркальне.
      roughnessFactor: share(read("pr", 1 - Math.sqrt(share(read("ns", 10) / 1000)))),
    },
    rest: { emissiveFactor: toLinear(raw.ke) ?? [0, 0, 0], alphaMode: isCutout ? "MASK" : opacity < 1 ? "BLEND" : "OPAQUE" },
    ...(image ? { image } : {}),
  };
}

function toLinear(value: RawMaterial[string]): number[] | null {
  if (!Array.isArray(value) || !value.every(Number.isFinite)) return null;
  const [red, green, blue] = value.map((part) => Math.min(Math.max(part, 0), 1));
  return new Color().setRGB(red, green, blue, "srgb").toArray();
}
