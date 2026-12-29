import type { PropNode } from "../nodes";
import { WORLD_PROPS, type PropModel } from "../props";
import { toMm } from "../units";
import { MODEL_OUTLINES } from "./model-outlines";
import { findPictureHeight } from "./object-heights";
import { findObjectModel } from "./object-models";
import type { FlatObject } from "./scene";

const CELL_MM = 1524;
const HIGHEST_MM = 60_000;
const NEARLY_SQUARE = 1.15;
const FIT = { min: 0.6, max: 2.1 } as const;
/// Меншим за справжні меблі модель не стає: персонаж сидить на них.
const NATURAL_FIT = { min: 0.75, max: 1.35 } as const;
const PROP_SCALE = { min: 0.2, max: 5 } as const;
/// Наскільки інші пропорції картинки ще терпимі: ряд добирає довжину кількістю, а природне не розтягують.
const MOST_UNLIKE = { row: 2.6, natural: 1.5, other: 2.2 } as const;
/// Далі деформація гірша за розбіжність із картинкою.
const STRETCH = { min: 0.6, max: 1.6 } as const;

/// bodyShare — яку частку картинки займає саме тіло: у дерева це стовбур, а не крона.
export type ModelLook = Pick<PropNode, "stretch"> & { model: PropModel; scale: number; count: number; isTurned: boolean; height: number; bodyShare: number };
/// Без моделі лишається картинка заввишки height; 0 — пласка.
export type ObjectLook = ModelLook | { model: null; height: number };

type VisibleSize = { w: number; d: number };

export function chooseLook({ art, widthCells, heightFeet }: FlatObject, { w, d }: VisibleSize, cell: number, highest: number): ObjectLook {
  const wanted = heightFeet === null ? null : Math.min(HIGHEST_MM, toMm(heightFeet));
  const model = art && findModelLook(art, { w, d }, (widthCells * cell) / (art.widthCells * CELL_MM));
  if (model && (wanted === null || (wanted * 2 >= model.height && wanted <= model.height * 2))) return model;
  return { model: null, height: wanted ?? (art ? Math.round(Math.min(findPictureHeight(art.category, art.slug, art.height), highest, 2 * Math.max(w, d))) : 0) };
}

const findStretch = (one: number, other: number) => Math.max(one / other, other / one);

/// enlargement — у скільки разів майстер збільшив річ проти бібліотечного розміру. null — модель на картинку не схожа розміром.
function findModelLook(art: NonNullable<FlatObject["art"]>, visible: VisibleSize, enlargement: number): ModelLook | null {
  const found = findObjectModel(art.category, art.slug);
  if (!found) return null;
  const { model, isRow, isAnySize } = found;
  const [width, height, depth] = WORLD_PROPS[model].size;
  const [w0, d0] = MODEL_OUTLINES[model];
  const isTurned = (visible.w - visible.d) * (w0 - d0) < 0 && findStretch(visible.w, visible.d) > NEARLY_SQUARE && findStretch(w0, d0) > NEARLY_SQUARE;
  const [w, d] = (isTurned ? [visible.d, visible.w] : [visible.w, visible.d]).map((side) => side / enlargement);
  const count = isRow ? Math.max(1, Math.round(w / w0)) : 1;
  const [along, deep] = [w / count / w0, d / d0];
  const fit = isRow ? along : Math.sqrt(along * deep);
  if (findStretch(w / d, (w0 * count) / d0) > MOST_UNLIKE[isRow ? "row" : isAnySize ? "natural" : "other"] || (!isAnySize && (fit < FIT.min || fit > FIT.max))) return null;
  const scale = roundHundredth((isAnySize ? fit : clamp(fit, NATURAL_FIT)) * enlargement);
  if (scale < PROP_SCALE.min || scale > PROP_SCALE.max) return null;
  const sides = isAnySize ? [scale, scale] : width === depth ? [fit * enlargement, fit * enlargement] : [along * enlargement, deep * enlargement];
  const [x, z] = sides.map((side) => roundHundredth(clamp(side / scale, STRETCH)));
  return { model, scale, ...((x !== 1 || z !== 1) && { stretch: [x, z] }), count, isTurned, height: Math.round(height * scale), bodyShare: Math.min(1, width / w0) };
}

const clamp = (value: number, { min, max }: { min: number; max: number }) => Math.min(max, Math.max(min, value));
const roundHundredth = (value: number) => Math.round(value * 100) / 100;
