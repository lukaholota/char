/// Літуни, що й без наказу не стоять на землі: на скільки міліметрів вони висять.
const HOVER_MM: Record<string, number> = {
  imp: 600, beholder: 500, spectator: 500, "beholder-zombie": 350,
  ghost: 300, specter: 300, wraith: 300, "will-o-wisp": 900, flameskull: 900,
};

export const findHoverMm = (creatureKey: string | null | undefined): number | undefined =>
  creatureKey && Object.hasOwn(HOVER_MM, creatureKey) ? HOVER_MM[creatureKey] : undefined;
