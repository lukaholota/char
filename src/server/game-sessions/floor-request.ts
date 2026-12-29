import type { NextRequest } from "next/server";
import { parseRowNumber } from "@/rules/world3d/row-number";
import { parseFloorSide, type FloorSide } from "@/rules/world3d/sight/floor";

/// ?hero= — картинка очима героя: чужого — лише для майстра.
export function parseFloorQuery({ nextUrl: { searchParams } }: NextRequest): { side: FloorSide; heroId: number | null } | null {
  const [side, rawHeroId] = [parseFloorSide(searchParams.get("side")), searchParams.get("hero")];
  const heroId = parseRowNumber(rawHeroId);
  return side && (rawHeroId === null || heroId) ? { side, heroId } : null;
}
