/// Окремо від будівників: форму сцени відкривають і там, де самого світу ніхто не вантажить.
export const WORLD_TEMPLATES = ["mill", "salt", "dragon", "bridge", "cathedral", "druid", "empty"] as const;
export type WorldTemplate = (typeof WORLD_TEMPLATES)[number];
export const isWorldTemplate = (value: unknown): value is WorldTemplate => WORLD_TEMPLATES.includes(value as WorldTemplate);
export const WORLD_TEMPLATE_NAMES: Record<WorldTemplate, string> = { mill: "Млин над урвищем", salt: "Соляні печери", dragon: "Гора дракона", bridge: "Міст над яром", cathedral: "Собор із цвинтарем", druid: "Дерево друїдів", empty: "Порожній світ" };
