import { readCreatureResources, type CreatureResource } from "./game-creature-resources";
import { buildMediaImageUrl } from "@/lib/media-url";
import { findCreatureHitPoints, isCreatureDown, type CreatureHitPoints } from "@/rules/creature-hit-points";
import type { TokenLight } from "@/rules/game-lighting";
import { isOnMap, type TokenPosition } from "@/rules/game-map";
import { isTokenInvisible, normalizeTokenConditions, type TokenConditions } from "@/rules/token-conditions";
import type { TokenArt, TokenImages } from "@/rules/token-images";
import { readTokenTransform, type TokenTransform } from "@/rules/token-transform";

export const MAP_CREATURE_LIMITS = { perScene: 100, perAdd: 10, keyLength: 120, customNameLength: 40, imagesPerUser: 60 } as const;
export const HIDDEN_CREATURE_NAME = "Невідома істота";
export const MAP_CREATURE_RULESETS = ["RULES_2014", "RULES_2024"] as const;
export type MapCreatureRuleset = (typeof MAP_CREATURE_RULESETS)[number];

export const TOKEN_NAME_MODES = ["short", "wrap", "full"] as const;
export type TokenNameMode = (typeof TOKEN_NAME_MODES)[number];

/// Чиї підписи видно на мапі: named — лише істоти з власним іменем (НІПи), решту впізнають за картинкою й номером.
export const CREATURE_LABEL_CHOICES = ["all", "named", "none"] as const;
export type CreatureLabelChoice = (typeof CREATURE_LABEL_CHOICES)[number];

export const CREATURE_TOKEN_SIZES = ["tiny", "small", "medium", "large", "huge", "gargantuan"] as const;
export type CreatureTokenSize = (typeof CREATURE_TOKEN_SIZES)[number];

/// Множник до розміру токена героя: дракон на мапі більший за пацюка ще до того, як майстер щось змінить.
export const CREATURE_TOKEN_SIZE_SCALES: Record<CreatureTokenSize, number> = { tiny: 0.25, small: 0.5, medium: 1, large: 1.5, huge: 2, gargantuan: 2.6 };
/// Ширина токена в клітинках сітки: малий — половина середнього, крихітний — чверть, великий — 2×2, гігантський — 4×4.
export const CREATURE_SIZE_CELLS: Record<CreatureTokenSize, number> = { tiny: 0.25, small: 0.5, medium: 1, large: 2, huge: 3, gargantuan: 4 };
export const CREATURE_TOKEN_SIZE_LABELS: Record<CreatureTokenSize, string> = {
  tiny: "Крихітний",
  small: "Малий",
  medium: "Середній",
  large: "Великий",
  huge: "Величезний",
  gargantuan: "Гігантський",
};

export type MapCreatureRow = {
  id: number;
  creatureKey: string;
  ruleset: MapCreatureRuleset;
  number: number;
  borderColor: string | null;
  customName: string | null;
  tokenSize: string | null;
  isCutout: boolean;
  customImageKey: string | null;
  tokenX: number | null;
  tokenY: number | null;
  tokenRotation: number;
  tokenScalePercent: number;
  hpMax: number | null;
  hpCurrent: number | null;
  hpTemp?: number;
  resources?: unknown;
  conditions: string[];
  exhaustionLevel: number;
  lightBrightFeet: number;
  lightDimFeet: number;
  floor?: number | null;
  elevationFeet?: number;
  isNameHidden?: boolean;
  controllerMemberId?: number | null;
};
export type MapCreatureCatalogEntry = { name: string; size: string; hp?: string; imageUrl?: string; imageShape?: "round" };

/// creatureKey — лише майстру: статблок гравцям не віддається ніколи, картинка й назва лишаються.
/// customName і statblockName бачить лише майстер.
/// Числа хітів бачить лише майстер; гравцям іде тільки isDown.
/// playerLabel — що бачать гравці: з нього підписуються кидки істоти й ціль у журналі.
/// Герой, якому майстер передав істоту (фамільяр, прикликаний звір), бачить її статблок і хіти, як майстер.
export type MapCreatureView = {
  id: number;
  creatureKey: string | null;
  ruleset: MapCreatureRuleset;
  label: string;
  playerLabel: string;
  isNameHidden: boolean;
  isNamed: boolean;
  statblockName: string | null;
  customName: string | null;
  badge: number | null;
  borderColor: CreatureBorderColor;
  imageUrl: string | null;
  isRoundImage: boolean;
  customImageKey: string | null;
  tokenArt?: TokenArt;
  tokenImages?: TokenImages;
  tokenSize: CreatureTokenSize;
  isCutout: boolean;
  token: TokenPosition | null;
  tokenTransform: TokenTransform;
  hitPoints: CreatureHitPoints | null;
  isDown: boolean;
  resources?: CreatureResource[];
  conditions: TokenConditions;
  light: TokenLight;
  floor: number | null;
  elevationFeet: number;
  controllerHeroId: number | null;
};

export type CreatureBorderColor = "green" | "red" | null;
export const isCreatureBorderColor = (value: unknown): value is CreatureBorderColor => value === null || value === "green" || value === "red";

export type NewMapCreatures = { creatureKey: string; ruleset: MapCreatureRuleset; count: number; customName: string | null; imageKey?: string | null };

export function parseNewMapCreatures(raw: unknown): NewMapCreatures | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { creatureKey, ruleset, count, customName, imageKey } = raw as Record<string, unknown>;
  if (typeof creatureKey !== "string" || !creatureKey || creatureKey.length > MAP_CREATURE_LIMITS.keyLength) return null;
  if (!MAP_CREATURE_RULESETS.includes(ruleset as MapCreatureRuleset)) return null;
  if (!Number.isInteger(count) || (count as number) < 1 || (count as number) > MAP_CREATURE_LIMITS.perAdd) return null;
  const name = parseCustomName(customName);
  if (name === undefined) return null;
  if (imageKey !== undefined && imageKey !== null && (typeof imageKey !== "string" || !imageKey || imageKey.length > MAP_CREATURE_LIMITS.keyLength)) return null;
  return { creatureKey, ruleset: ruleset as MapCreatureRuleset, count: count as number, customName: name, imageKey: imageKey ?? null };
}

/// undefined — недійсне імʼя; null — імені немає, гравці бачать справжню істоту.
export function parseCustomName(raw: unknown): string | null | undefined {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "string") return undefined;
  const name = raw.replace(/\s+/g, " ").trim();
  if (name.length > MAP_CREATURE_LIMITS.customNameLength) return undefined;
  return name || null;
}

export function parseTokenNameMode(raw: unknown): TokenNameMode | null {
  return TOKEN_NAME_MODES.includes(raw as TokenNameMode) ? (raw as TokenNameMode) : null;
}

export function parseCreatureTokenSize(raw: unknown): CreatureTokenSize | null {
  return CREATURE_TOKEN_SIZES.includes(raw as CreatureTokenSize) ? (raw as CreatureTokenSize) : null;
}

/// «Малий або Середній» — береться перший розмір.
export function findStatblockTokenSize(sizeLabel: string | undefined): CreatureTokenSize {
  const first = sizeLabel?.split(/\s+/)[0];
  return CREATURE_TOKEN_SIZES.find((size) => CREATURE_TOKEN_SIZE_LABELS[size] === first) ?? "medium";
}

/// Перейменовані істоти рахуються за своїм іменем, а не за статблоком: «Тінь 1, 2» не видають, що це ті самі гобліни.
export function findCreatureGroupKey(row: Pick<MapCreatureRow, "creatureKey" | "ruleset" | "customName">): string {
  return row.customName ? `name:${row.customName}` : `kind:${row.ruleset}:${row.creatureKey}`;
}

/// Нові копії займають найменші вільні номери: прибраний «Гоблін 2» звільняє двійку для наступного.
export function findFreeCreatureNumbers(takenNumbers: number[], count: number): number[] {
  const taken = new Set(takenNumbers);
  const free: number[] = [];
  for (let number = 1; free.length < count; number++) if (!taken.has(number)) free.push(number);
  return free;
}

/// Гравці бачать лише видимих істот на мапі: ряд під мапою й чорне поле довкола — підготовка майстра до бою.
export function buildMapCreatureViews(
  rows: MapCreatureRow[],
  findEntry: (key: string, ruleset: MapCreatureRuleset) => MapCreatureCatalogEntry | null,
  isGm: boolean,
  myHeroIds: readonly number[] = [],
  findImages: (row: MapCreatureRow) => TokenImages | null = () => null,
): MapCreatureView[] {
  const copiesByGroup = new Map<string, number>();
  for (const row of rows) copiesByGroup.set(findCreatureGroupKey(row), (copiesByGroup.get(findCreatureGroupKey(row)) ?? 0) + 1);
  const isMine = (row: MapCreatureRow) => row.controllerMemberId != null && myHeroIds.includes(row.controllerMemberId);
  return rows
    .filter((row) => isGm || (row.tokenX !== null && row.tokenY !== null && isOnMap({ x: row.tokenX, y: row.tokenY }) && (isMine(row) || !isTokenInvisible(row.conditions))))
    .map((row) => {
      const canSeeStatblock = isGm || isMine(row);
      const entry = findEntry(row.creatureKey, row.ruleset);
      const hasCopies = (copiesByGroup.get(findCreatureGroupKey(row)) ?? 0) > 1;
      const statblockName = entry?.name ?? row.creatureKey;
      const name = row.customName ?? statblockName;
      const isNameHidden = row.isNameHidden ?? false;
      const numbered = (shown: string) => (hasCopies ? `${shown} ${row.number}` : shown);
      const playerLabel = numbered(isNameHidden ? HIDDEN_CREATURE_NAME : name);
      const hitPoints = findCreatureHitPoints(row, entry?.hp);
      return {
        id: row.id,
        creatureKey: canSeeStatblock ? row.creatureKey : null,
        ruleset: row.ruleset,
        label: isGm ? numbered(name) : playerLabel,
        playerLabel,
        isNameHidden: isGm && isNameHidden,
        isNamed: row.customName !== null && (isGm || !isNameHidden),
        statblockName: isGm && row.customName ? statblockName : null,
        customName: isGm ? row.customName : null,
        badge: hasCopies ? row.number : null,
        borderColor: isCreatureBorderColor(row.borderColor) ? row.borderColor : null,
        ...buildCreatureImages(row, entry, findImages(row), isGm),
        customImageKey: isGm ? row.customImageKey : null,
        tokenSize: parseCreatureTokenSize(row.tokenSize) ?? findStatblockTokenSize(entry?.size),
        isCutout: row.isCutout,
        token: row.tokenX !== null && row.tokenY !== null ? { x: row.tokenX, y: row.tokenY } : null,
        tokenTransform: readTokenTransform(row),
        hitPoints: canSeeStatblock ? hitPoints : null,
        isDown: isCreatureDown(hitPoints),
        ...(canSeeStatblock && row.resources ? { resources: readCreatureResources(row.resources) } : {}),
        conditions: normalizeTokenConditions(row),
        light: { brightFeet: row.lightBrightFeet, dimFeet: row.lightDimFeet },
        floor: row.floor ?? null,
    elevationFeet: row.elevationFeet ?? 0,
        controllerHeroId: canSeeStatblock ? row.controllerMemberId ?? null : null,
      };
    });
}

/// imageUrl — портрет; коли в істоти є набір, те, що стоїть на мапі, несе tokenArt.
function buildCreatureImages(row: MapCreatureRow, entry: MapCreatureCatalogEntry | null, images: TokenImages | null, isGm: boolean) {
  const buildUrl = (key: string | null) => (key ? buildMediaImageUrl(key, "full") : null);
  const mapUrl = buildUrl(row.customImageKey) ?? entry?.imageUrl ?? null;
  const isMapRound = !row.customImageKey && entry?.imageShape === "round";
  if (!images) return { imageUrl: mapUrl, isRoundImage: isMapRound };
  return {
    imageUrl: buildUrl(images.portrait) ?? mapUrl,
    isRoundImage: !images.portrait && isMapRound,
    tokenArt: { url: mapUrl, isRound: isMapRound, lyingUrl: buildUrl(images.lying), fallenUrl: buildUrl(images.fallen) },
    ...(isGm ? { tokenImages: images } : {}),
  };
}

export function isCreatureLabelShown(creature: Pick<MapCreatureView, "isNamed">, choice: CreatureLabelChoice): boolean {
  return choice === "all" || (choice === "named" && creature.isNamed);
}

export function buildCreatureInitials(label: string): string {
  const words = label.replace(/\s+\d+$/, "").split(/[\s-]+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2)).toUpperCase();
}
