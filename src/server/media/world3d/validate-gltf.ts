import { validateBytes, type ValidationMessage } from "gltf-validator";
import { AssetRefusal } from "@/rules/world3d/assets/limits";

const WARNING = 1;
const MOST_ISSUES = 200;
/// Відхилення від стандарту, які ми самі виправляємо під час обробки: рахуємо їх попередженнями.
const REPAIRED: Record<string, string> = {
  ACCESSOR_VECTOR3_NON_UNIT: "нормалі не одиничної довжини", ACCESSOR_ANIMATION_SAMPLER_OUTPUT_NON_NORMALIZED_QUATERNION: "повороти в рухах не одиничної довжини",
  ACCESSOR_WEIGHTS_NON_NORMALIZED: "сума ваг кісток не дорівнює одиниці", ACCESSOR_WEIGHTS_NEGATIVE: "відʼємні ваги кісток", ACCESSOR_JOINTS_INDEX_DUPLICATE: "кістка записана у вершині двічі",
  ACCESSOR_INVALID_SIGN: "дотичні записано з помилкою", ACCESSOR_MIN_MISMATCH: "заявлені розміри не збігаються зі справжніми", ACCESSOR_MAX_MISMATCH: "заявлені розміри не збігаються зі справжніми",
  ACCESSOR_ELEMENT_OUT_OF_MIN_BOUND: "заявлені розміри не збігаються зі справжніми", ACCESSOR_ELEMENT_OUT_OF_MAX_BOUND: "заявлені розміри не збігаються зі справжніми",
  MESH_PRIMITIVE_POSITION_ACCESSOR_WITHOUT_BOUNDS: "розміри сітки не заявлено", ANIMATION_SAMPLER_INPUT_ACCESSOR_WITHOUT_BOUNDS: "тривалість рухів не заявлено",
  EMPTY_ENTITY: "порожні переліки", MESH_PRIMITIVE_TOO_FEW_TEXCOORDS: "текстура без розгортки",
  IMAGE_UNEXPECTED_EOS: "картинку записано з помилкою", IMAGE_DATA_INVALID: "картинку записано з помилкою", IMAGE_MIME_TYPE_INVALID: "формат картинки вказано не той",
  NODE_MATRIX_NON_TRS: "обʼєкт перекошено", SKIN_SKELETON_INVALID: "корінь скелета вказано не той", ACCESSOR_NON_CLAMPED: "кольори вершин поза межами",
};
const REASONS: readonly [code: RegExp, reason: string][] = [
  [/^GLB_|^BUFFER_|TOO_LONG|TOO_BIG/, "дані обрізано або їхню довжину записано неправильно"], [/^IMAGE_|^TEXTURE_/, "картинку пошкоджено або її формат записано неправильно"],
  [/UNRESOLVED_REFERENCE|UNDEFINED_PROPERTY/, "одна частина файла посилається на іншу, якої немає"], [/^NODE_|^SCENE_/, "обʼєкти сцени вкладено неправильно"],
  [/^SKIN_|JOINTS|IBM/, "скелет записано неправильно"], [/^ANIMATION_|ACCESSOR_ANIMATION/, "анімацію записано неправильно"], [/MORPH|TARGETS|WEIGHTS/, "форми (shape keys) записано неправильно"],
  [/^MESH_|^ACCESSOR_|ALIGNMENT|BYTE_?STRIDE/, "геометрію записано неправильно"], [/./, "опис моделі не відповідає стандарту glTF 2.0"],
];

/// Офіційна перевірка Khronos поверх наших меж. Помилка — відмова з кодом і місцем у файлі, решта — рядки для звіту.
export async function validateGltf(bytes: Uint8Array): Promise<string[]> {
  const { issues } = await validateBytes(bytes, { format: "glb", maxIssues: MOST_ISSUES, writeTimestamp: false, severityOverrides: Object.fromEntries(Object.keys(REPAIRED).map((code) => [code, WARNING])) });
  const error = issues.messages.find(({ severity }) => severity < WARNING);
  if (error) throw new AssetRefusal(explainError(error));
  const warnings = [...new Set(issues.messages.filter(({ severity }) => severity === WARNING).map(({ code }) => code))];
  const repaired = [...new Set(warnings.flatMap((code) => REPAIRED[code] ?? []))];
  const other = warnings.filter((code) => !REPAIRED[code]);
  return [
    ...(repaired.length ? [`Виправлено у файлі: ${repaired.join(", ")}.`] : []),
    ...(other.length ? [`Зауваження перевірки Khronos, показу вони не заважають: ${other.slice(0, 6).join(", ")}${other.length > 6 ? ` і ще ${other.length - 6}` : ""}.`] : []),
  ];
}

function explainError({ code, pointer }: ValidationMessage): string {
  const [, reason] = REASONS.find(([pattern]) => pattern.test(code))!;
  return `Файл не пройшов перевірку glTF: ${reason} (${code}${pointer ? `, ${pointer.slice(0, 80)}` : ""}). Збережіть модель у Blender як glTF Binary (.glb) ще раз.`;
}
