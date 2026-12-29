import { splitWords } from "./object-words";
import type { FlatObject } from "./scene";

/// isExtra — у рахунку для майстра це та сама річ, що й сусідній шматок.
export type ObjectPiece = FlatObject & { isExtra?: true };

/// Частка кутового стола, яку займає ширина кожного крила.
const WING = 0.41;

/// Кутовий стіл — два прямі: крило внизу картинки й крило праворуч, обидва шухлядами до внутрішнього кута. null — річ не кутовий стіл.
export function splitCornerDesk(object: FlatObject): ObjectPiece[] | null {
  const { art, rotation } = object;
  const words = splitWords(art?.slug ?? "");
  if (!art || !words.has("desk") || !words.has("corner")) return null;
  const [left, top, width, height] = art.frame;
  const [wingWidth, wingHeight] = [Math.round(width * WING), Math.round(height * WING)];
  const slug = art.slug.replace("corner", "rectangle");
  const turned = { ...object, rotation: rotation + 180 };
  return [
    { ...turned, art: { ...art, slug, frame: [1000 - left - width, 1000 - top - height, width, wingHeight] } },
    { ...turned, isExtra: true, art: { ...art, slug, frame: [1000 - left - width, 1000 - top - height + wingHeight, wingWidth, height - wingHeight] } },
  ];
}
