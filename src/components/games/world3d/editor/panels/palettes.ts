import type { LightNode } from "@/rules/world3d/nodes";

/// Готові кольори — числа, як їх зберігає вузол.
export const LIGHT_COLORS = [
  { name: "Свічка", color: 0xffa24d }, { name: "Ліхтар", color: 0xffb765 }, { name: "Денне світло", color: 0xfff1da }, { name: "Місячне", color: 0x9cb8ff },
  { name: "Крижане", color: 0x6fd6ff }, { name: "Чародійське", color: 0xb48cff }, { name: "Отруйне", color: 0x8fe36a }, { name: "Криваве", color: 0xff5a4a },
] as const;

/// З чим джерело береться в руки. «Лише сяйво» свого вигляду не має: лишається вибраний.
export const LIGHT_LOOKS: Partial<Record<LightNode["style"], Pick<LightNode, "color" | "power" | "reach">>> = {
  lantern: { color: 0xffb765, power: 60, reach: 9144 },
  torch: { color: 0xffa24d, power: 70, reach: 9144 },
  candle: { color: 0xffa24d, power: 20, reach: 6096 },
  hearth: { color: 0xffa24d, power: 100, reach: 12192 },
  crystal: { color: 0x6fd6ff, power: 60, reach: 9144 },
};

export const PROP_COLORS = [
  { name: "Бордовий", color: 0x7d2b2b }, { name: "Вохра", color: 0xb98232 }, { name: "Лісовий", color: 0x41603c }, { name: "Синій", color: 0x35527d },
  { name: "Фіолетовий", color: 0x5d4076 }, { name: "Полотно", color: 0xcbbd9f }, { name: "Темне дерево", color: 0x4a3426 }, { name: "Сіре", color: 0x7a7d80 },
] as const;

/// Решта предметів має незмінну барву матеріалу: поле «Колір» нічого б у них не міняло.
const DYED_PROPS: ReadonlySet<string> = new Set([
  "bed", "armchair", "rug", "altar", "hangingSign", "tankardSign", "tent", "banner", "bedroll", "openBarrel", "openSack", "grainSack", "safe",
  "stalagmite", "stalactite", "crystalCluster", "caveColumn", "dripstoneCurtain", "saltGrowth", "saltPlate",
  "ruin-pile", "ruin-column", "ruin-stalagmites", "ruin-flowstone", "ruin-vault-edge",
  "fortress-buttress", "village-porch", "village-railing", "village-chimney",
]);
export const isPropDyed = (model: string) => DYED_PROPS.has(model);
