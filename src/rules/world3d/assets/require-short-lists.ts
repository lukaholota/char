import { ASSET_LIMITS, requireWithin } from "./limits";

const EXTRA_DATA = "Приберіть зайві анімації й форми.";
const JOIN = "Обʼєднайте їх (Ctrl+J у Blender).";
type Bound = [path: string, limit: number, what: string, advice: string];
/// Усі списки, які читає схема (gltf-schema.ts), від зовнішніх до внутрішніх, і скільки записів можна разом в усіх таких списках файла; «*» — усі поля обʼєкта.
const BOUNDS: Bound[] = [
  ["nodes", ASSET_LIMITS.nodes, "Обʼєктів у файлі", JOIN],
  ["meshes", ASSET_LIMITS.nodes, "Сіток у файлі", JOIN],
  ["meshes.primitives", ASSET_LIMITS.nodes, "Окремих частин у файлі", JOIN],
  ["materials", ASSET_LIMITS.materials, "Матеріалів", "Обʼєднайте схожі матеріали."],
  ["images", ASSET_LIMITS.images, "Текстур", "Зведіть їх в один атлас."],
  ["accessors", ASSET_LIMITS.accessors, "Наборів даних", EXTRA_DATA],
  ["bufferViews", ASSET_LIMITS.accessors, "Ділянок даних", EXTRA_DATA],
  ["skins", ASSET_LIMITS.skins, "Скелетів у файлі", "Привʼяжіть усі частини до одного скелета."],
  ["skins.joints", ASSET_LIMITS.skinJoints, "Привʼязок до кісток разом", "Обʼєднайте частини, привʼязані до того самого скелета."],
  ...[
    "extensionsRequired", "extensionsUsed", "scenes", "scenes.nodes", "buffers", "samplers", "textures", "animations", "animations.channels", "animations.samplers",
    "nodes.children", "nodes.matrix", "nodes.translation", "nodes.rotation", "nodes.scale", "nodes.weights",
    "meshes.weights", "meshes.extras.targetNames", "meshes.primitives.targets", "meshes.primitives.attributes.*", "meshes.primitives.targets.*", "materials.pbrMetallicRoughness.baseColorFactor", "materials.emissiveFactor",
  ].map((path): Bound => [path, ASSET_LIMITS.jsonEntries, "Записів одного виду в описі моделі", EXTRA_DATA]),
];

const [QUOTE, BACKSLASH, COMMA] = [0x22, 0x5c, 0x2c];
const [OPENS, CLOSES] = [[0x5b, 0x7b], [0x5d, 0x7d]];

/// Рахуємо в байтах, ще до розбору: мільйон порожніх обʼєктів або мільйон вкладених дужок уже сам JSON.parse і обхід не витримують.
export function requireFewFields(json: Uint8Array) {
  let [commas, depth, deepest] = [0, 0, 0];
  let isText = false;
  for (let at = 0; at < json.byteLength; at += 1) {
    const byte = json[at];
    if (byte === QUOTE) isText = !isText;
    else if (isText) at += byte === BACKSLASH ? 1 : 0;
    else if (byte === COMMA) commas += 1;
    else if (OPENS.includes(byte)) deepest = Math.max(deepest, (depth += 1));
    else if (CLOSES.includes(byte)) depth -= 1;
  }
  requireWithin(commas, ASSET_LIMITS.jsonFields, "Полів в описі моделі разом", EXTRA_DATA);
  requireWithin(deepest, ASSET_LIMITS.jsonDepth, "Вкладених рівнів в описі моделі", "Приберіть власні поля (Custom Properties).");
}

/// Рахує записи сирого опису до перевірки схемою: на кожен запис схема виділяє памʼять, і мільйон порожніх поклав би сервер.
/// Заходимо лише в поля, які схема читає: чужі ключі можуть бути будь-якої довжини й кількості.
export function requireShortLists(raw: unknown) {
  for (const [path, limit, what, advice] of BOUNDS) requireWithin(collectEntries(raw, path).length, limit, what, advice);
}

const collectEntries = (raw: unknown, path: string) =>
  path.split(".").reduce<unknown[]>((entries, key) => entries.flatMap((entry) => (key === "*" ? Object.values(entry ?? {}) : (entry as Record<string, unknown> | null)?.[key] ?? [])), [raw]);
