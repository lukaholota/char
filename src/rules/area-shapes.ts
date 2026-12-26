export const AREA_SHAPES = ["circle", "cone", "line", "square"] as const;
export type AreaShape = (typeof AREA_SHAPES)[number];

export const AREA_SHAPE_LABELS: Record<AreaShape, string> = { circle: "Коло", cone: "Конус", line: "Лінія", square: "Куб" };
