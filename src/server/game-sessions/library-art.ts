import { buildLibraryObjectKey, OBJECT_LIBRARY_CATEGORIES } from "@/lib/refs/object-library";
import { OBJECT_LIBRARY } from "@/lib/refs/object-library-catalog";
import frames from "@/lib/refs/object-library-frames.json";
import type { FlatObject } from "@/rules/world3d/flat-scene/scene";
import type { PictureFrame } from "@/rules/world3d/nodes";
import { toMm } from "@/rules/world3d/units";

const FRAMES: Record<string, number[] | undefined> = frames;
const HEIGHTS = new Map(OBJECT_LIBRARY_CATEGORIES.map(({ id, heightFeet }) => [id, toMm(heightFeet)]));
const OBJECTS = new Map(OBJECT_LIBRARY.map((object) => [buildLibraryObjectKey(object.slug), object]));

/// aspect — справжня пропорція полотна. null — картинка не з бібліотеки.
export function findLibraryArt(imageKey: string): (NonNullable<FlatObject["art"]> & { aspect: number }) | null {
  const object = OBJECTS.get(imageKey);
  if (!object) return null;
  const [left, top, width, height, aspect, color] = FRAMES[object.slug] ?? [0, 0, 1000, 1000, 1000, 0x808080];
  const frame: PictureFrame = [left, top, width, height];
  return { ...object, frame, aspect: aspect / 1000, color, height: HEIGHTS.get(object.category) ?? 0 };
}
