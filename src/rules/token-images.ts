export const TOKEN_IMAGE_LIMITS = { map: 10, keyLength: 120 } as const;

export type TokenImages = { map: string[]; portrait: string | null; lying: string | null; fallen: string | null };

export const NO_TOKEN_IMAGES: TokenImages = { map: [], portrait: null, lying: null, fallen: null };

export type TokenArt = { url: string | null; isRound: boolean; lyingUrl: string | null; fallenUrl: string | null };

const isImageKey = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= TOKEN_IMAGE_LIMITS.keyLength;
const isImageSlot = (value: unknown): value is string | null => value === null || isImageKey(value);

export function parseTokenImages(raw: unknown): TokenImages | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { map, portrait, lying, fallen } = raw as Record<string, unknown>;
  if (!Array.isArray(map) || map.length > TOKEN_IMAGE_LIMITS.map || !map.every(isImageKey)) return null;
  if (!isImageSlot(portrait) || !isImageSlot(lying) || !isImageSlot(fallen)) return null;
  return { map: [...new Set(map)], portrait, lying, fallen };
}

export function listTokenImageKeys({ map, portrait, lying, fallen }: TokenImages): string[] {
  return [...map, ...[portrait, lying, fallen].filter((key) => key !== null)];
}

export function dropTokenImage(images: TokenImages, imageKey: string): TokenImages {
  const keep = (key: string | null) => (key === imageKey ? null : key);
  return { map: images.map.filter((key) => key !== imageKey), portrait: keep(images.portrait), lying: keep(images.lying), fallen: keep(images.fallen) };
}

export function findCreatureLookId(creature: { creatureKey: string; ruleset: string; customName: string | null }): string {
  return JSON.stringify([creature.creatureKey, creature.ruleset, creature.customName ?? ""]);
}

/// Однакові істоти спершу отримують різні токени: повтор — лише коли всі вже на мапі.
export function dealMapTokens(keys: readonly string[], worn: readonly (string | null)[], count: number, random: () => number = Math.random): string[] {
  if (!keys.length) return [];
  const uses = new Map(keys.map((key) => [key, worn.filter((other) => other === key).length]));
  return Array.from({ length: count }, () => {
    const fewest = Math.min(...uses.values());
    const rarest = [...uses.keys()].filter((key) => uses.get(key) === fewest);
    const dealt = rarest[Math.floor(random() * rarest.length)];
    uses.set(dealt, fewest + 1);
    return dealt;
  });
}

/// Кожен лишає свій токен, доки той не зайвий: набір із десяти не тримає всіх кобольдів на старому.
export function redealMapTokens(keys: readonly string[], worn: readonly (string | null)[], random: () => number = Math.random): (string | null)[] {
  if (!keys.length) return worn.map(() => null);
  const share = Math.ceil(worn.length / keys.length);
  const uses = new Map<string, number>();
  const kept = worn.map((key) => {
    const count = key === null ? 0 : (uses.get(key) ?? 0);
    if (key === null || !keys.includes(key) || count >= share) return null;
    uses.set(key, count + 1);
    return key;
  });
  const dealt = dealMapTokens(keys, kept, kept.filter((key) => key === null).length, random);
  return kept.map((key) => key ?? dealt.shift() ?? null);
}

export function buildPlainTokenArt(url: string | null, isRound = false): TokenArt {
  return { url, isRound, lyingUrl: null, fallenUrl: null };
}

export function pickTokenArt(art: TokenArt, { isDown, conditions }: { isDown: boolean; conditions: readonly string[] }) {
  const isLying = isDown || conditions.includes("prone") || conditions.includes("unconscious");
  const stateUrl = (isDown ? art.fallenUrl : null) ?? (isLying ? art.lyingUrl : null);
  return stateUrl ? { url: stateUrl, isRound: false, isState: true } : { url: art.url, isRound: art.isRound, isState: false };
}
