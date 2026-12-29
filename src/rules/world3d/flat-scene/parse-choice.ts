import { z } from "zod";
import { UNDERLAY_AUDIENCES } from "../nodes";
import { ASPECT, MAP_WIDTH_FEET } from "./map-size";
import { PLACE_GROUNDS, PLACE_LIMITS, PLACE_MATERIALS } from "./places";
import { FLAT_PLACES, type FlatChoice } from "./scene";

const within = ({ min, max }: { min: number; max: number }) => z.number().min(min).max(max);

export const flatChoice = z.strictObject({
  place: z.enum(FLAT_PLACES),
  height: within(PLACE_LIMITS.height).int(),
  thickness: within(PLACE_LIMITS.thickness).int(),
  material: z.enum(PLACE_MATERIALS),
  ground: z.enum(PLACE_GROUNDS),
  widthFeet: within(MAP_WIDTH_FEET).nullable(),
  aspect: within(ASPECT),
  shownTo: z.enum(UNDERLAY_AUDIENCES),
  hasCeiling: z.boolean(),
  hasTorches: z.boolean(),
});
export const parseFlatChoice = (raw: unknown): FlatChoice | null => flatChoice.safeParse(raw).data ?? null;

/// requestId дає діалог один раз на відкриття: повторений запит повертає вже створену сцену.
const request = z.strictObject({ requestId: z.uuid(), choice: flatChoice });
export type FlatRequest = { requestId: string; choice: FlatChoice };

export const parseFlatRequest = (raw: unknown): FlatRequest | null => request.safeParse(raw).data ?? null;
