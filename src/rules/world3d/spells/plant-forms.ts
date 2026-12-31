/// Рослини як числа: кожна частина — стеблина чи листок на шарнірі, які рендер згинає й розкриває сам.
export type PlantForm = "flower" | "shoot";
export type PlantPart = "stem" | "leaf" | "petal" | "heart" | "seed";
/// Довжини — у частках висоти рослини, кути — в радіанах, opensAt і open — частки часу розкриття.
/// root — де на стеблі, tilt — нахил від стебла, коли розкрито, curl — наскільки кінчик загинається далі.
export type PlantBlade = { part: PlantPart; turn: number; root: number; length: number; width: number; tilt: number; curl: number; opensAt: number; open: number };

const TURN = Math.PI * 2;
const whorl = (count: number, blade: Omit<PlantBlade, "turn">, from = 0): PlantBlade[] =>
  Array.from({ length: count }, (_, index) => ({ ...blade, turn: from + (index / count) * TURN, opensAt: blade.opensAt + index * 0.012 }));

/// Порядок частин — порядок росту: насінина, стебло, листя, пелюстки.
const FORMS: Record<PlantForm, readonly PlantBlade[]> = {
  flower: [
    { part: "seed", turn: 0, root: 0, length: 0.2, width: 0.13, tilt: 0, curl: 0, opensAt: 0, open: 0.12 },
    { part: "stem", turn: 0, root: 0, length: 0.74, width: 0.026, tilt: 0.1, curl: 0.25, opensAt: 0.24, open: 0.36 },
    { part: "leaf", turn: 0.5, root: 0.12, length: 0.42, width: 0.12, tilt: 0.85, curl: 0.7, opensAt: 0.36, open: 0.3 },
    { part: "leaf", turn: 2.7, root: 0.2, length: 0.36, width: 0.11, tilt: 0.95, curl: 0.6, opensAt: 0.42, open: 0.3 },
    { part: "leaf", turn: 4.7, root: 0.08, length: 0.34, width: 0.1, tilt: 1.1, curl: 0.5, opensAt: 0.45, open: 0.3 },
    ...whorl(6, { part: "petal", root: 0.74, length: 0.4, width: 0.2, tilt: 1.12, curl: 0.55, opensAt: 0.56, open: 0.34 }),
    ...whorl(5, { part: "petal", root: 0.75, length: 0.27, width: 0.15, tilt: 0.62, curl: 0.4, opensAt: 0.62, open: 0.32 }, 0.5),
    { part: "heart", turn: 0, root: 0.75, length: 0.075, width: 0.085, tilt: 0, curl: 0, opensAt: 0.55, open: 0.3 },
  ],
  shoot: [
    { part: "stem", turn: 0, root: 0, length: 0.8, width: 0.02, tilt: 0.12, curl: 0.55, opensAt: 0, open: 0.65 },
    { part: "leaf", turn: 0.3, root: 0.3, length: 0.3, width: 0.085, tilt: 0.8, curl: 0.75, opensAt: 0.3, open: 0.4 },
    { part: "leaf", turn: 3.5, root: 0.42, length: 0.32, width: 0.09, tilt: 0.75, curl: 0.7, opensAt: 0.38, open: 0.4 },
    { part: "leaf", turn: 1.8, root: 0.6, length: 0.27, width: 0.08, tilt: 0.65, curl: 0.6, opensAt: 0.46, open: 0.4 },
    { part: "leaf", turn: 4.9, root: 0.72, length: 0.24, width: 0.07, tilt: 0.6, curl: 0.5, opensAt: 0.52, open: 0.4 },
    { part: "leaf", turn: 0.9, root: 0.79, length: 0.24, width: 0.06, tilt: 0.3, curl: 0.45, opensAt: 0.56, open: 0.4 },
    { part: "leaf", turn: 4, root: 0.79, length: 0.2, width: 0.055, tilt: 0.35, curl: 0.5, opensAt: 0.6, open: 0.4 },
  ],
};
export const PLANT_FORMS = Object.keys(FORMS) as PlantForm[];
export const listBlades = (form: PlantForm): readonly PlantBlade[] => FORMS[form];

export type PlantSpot = { x: number; z: number; height: number; wait: number };
const SHORTEST = 0.45;
/// Кільце сходів: нерівне, тож не читається обручем, але без великих проміжків. wait — частка розкиду, з якою сходить кожен.
export function listPlantSpots(amount: number, radius: number, roll: () => number, sown: "ring" | "patch" = "ring"): PlantSpot[] {
  if (!radius) return [{ x: 0, z: 0, height: 1, wait: 0 }];
  const start = roll() * TURN;
  return Array.from({ length: amount }, (_, index) => {
    const turn = start + ((index + (roll() - 0.5) * 0.7) / amount) * TURN;
    const far = radius * (sown === "patch" ? Math.sqrt(roll()) : 0.72 + roll() * 0.5);
    return { x: Math.cos(turn) * far, z: Math.sin(turn) * far, height: index ? SHORTEST + (1 - SHORTEST) * roll() : 1, wait: roll() };
  });
}
