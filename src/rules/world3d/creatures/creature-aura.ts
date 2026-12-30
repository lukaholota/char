/// Епічні вороги, навколо яких сама земля поводиться інакше. Нова істота з аурою — це один рядок тут.
export type CreatureAura = "death";

const AURAS: Record<string, CreatureAura> = {
  lich: "death", demilich: "death", dracolich: "death", "adult-blue-dracolich": "death", "vecna-the-archlich": "death",
};

export const findCreatureAura = (creatureKey: string | null | undefined): CreatureAura | undefined =>
  creatureKey && Object.hasOwn(AURAS, creatureKey) ? AURAS[creatureKey] : undefined;
