import { z } from "zod";

/// Номери рядків і ревізій у базі — integer: більше число впало б уже в запиті, а не на перевірці.
const LARGEST = 2_147_483_647;
export const rowNumber = z.number().int().min(1).max(LARGEST);

export const parseRowNumber = (raw: string | null): number | null => (raw !== null && /^[1-9]\d{0,9}$/.test(raw) && Number(raw) <= LARGEST ? Number(raw) : null);
