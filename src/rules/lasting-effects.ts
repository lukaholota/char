export const LASTING_EFFECT_KINDS = ["fire", "lightning"] as const;
export type LastingEffectKind = (typeof LASTING_EFFECT_KINDS)[number];
/// heading — куди вітер хилить полумʼя, у градусах за годинниковою стрілкою від правого краю мапи; null — вітру немає.
export type LastingEffect = { kind: LastingEffectKind; power: number; speed: number; heading: number | null };

export const EFFECT_LEVELS = { min: 1, max: 5, initial: 3 } as const;
export const EFFECT_HEADINGS = [225, 270, 315, 180, null, 0, 135, 90, 45] as const;
const HEADED_KINDS: readonly LastingEffectKind[] = ["fire"];

export const hasHeading = (kind: LastingEffectKind) => HEADED_KINDS.includes(kind);
export const createLastingEffect = (kind: LastingEffectKind): LastingEffect => ({ kind, power: EFFECT_LEVELS.initial, speed: EFFECT_LEVELS.initial, heading: null });

const isEffectKind = (value: unknown): value is LastingEffectKind => LASTING_EFFECT_KINDS.includes(value as LastingEffectKind);
const isLevel = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= EFFECT_LEVELS.min && Number(value) <= EFFECT_LEVELS.max;
const isHeading = (value: unknown): value is number | null => value === null || (Number.isInteger(value) && Number(value) >= 0 && Number(value) < 360);

export function parseLastingEffect(raw: unknown): LastingEffect | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { kind, power, speed, heading = null } = raw as Record<string, unknown>;
  if (!isEffectKind(kind) || !isLevel(power) || !isLevel(speed) || !isHeading(heading)) return null;
  return { kind, power, speed, heading: hasHeading(kind) ? heading : null };
}

export const writeStoredEffect = ({ kind, power, speed, heading }: LastingEffect) => [kind, power, speed, ...(heading === null ? [] : [heading])].join(":");

export function readStoredEffect(stored: string | null): LastingEffect | null {
  if (!stored) return null;
  const [kind, power, speed, heading] = stored.split(":");
  return parseLastingEffect({ kind, power: Number(power), speed: Number(speed), heading: heading === undefined ? null : Number(heading) });
}
