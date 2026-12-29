import { OBJECT_LIBRARY } from "@/lib/refs/object-library-catalog";
import { buildLibraryObjectKey } from "@/lib/refs/object-library";
import type { FlatObject } from "@/rules/world3d/flat-scene/scene";
import { findLibraryArt } from "@/server/game-sessions/library-art";

/// Рядок у базі має свій номер; у тестах його дає місце на мапі.
const countPlace = (x: number, y: number) => Math.round(x * 1000) * 10_000 + Math.round(y * 1000);

/// Справжній предмет бібліотеки, поставлений на мапу в бібліотечному розмірі.
export function placeThing(slug: string, x: number, y: number, patch: Partial<FlatObject> = {}): FlatObject {
  const imageKey = buildLibraryObjectKey(slug);
  const art = findLibraryArt(imageKey);
  if (!art) throw new Error(`Немає в бібліотеці: ${slug}`);
  return { id: countPlace(x, y), imageKey, at: { x, y }, widthCells: art.widthCells, aspect: art.aspect, heightScale: 1, rotation: 0, name: null, isHidden: false, floor: null, heightFeet: null, art, ...patch };
}

export const placeOwnPicture = (x: number, y: number, patch: Partial<FlatObject> = {}): FlatObject =>
  ({ id: countPlace(x, y), imageKey: "token-images/7/5b0c1d2e-aa", at: { x, y }, widthCells: 2, aspect: 2, heightScale: 1, rotation: 0, name: "Фонтан", isHidden: false, floor: null, heightFeet: null, art: null, ...patch });

export const listSlugs = (category: string) => OBJECT_LIBRARY.filter((object) => object.category === category).map(({ slug }) => slug);
