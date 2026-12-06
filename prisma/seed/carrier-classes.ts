import { APOTHECARY_CLASS_NAMES, APOTHECARY_SUBCLASS_NAMES } from "./apothecary";
import { BLOOD_HUNTER_CLASS_NAMES, BLOOD_HUNTER_SUBCLASS_NAMES } from "./bloodHunter";

/// Класи з власних носіїв (O45 Кривавий мисливець, O54 Аптекар). Гейти «база дорівнює нормалізованому файлу»
/// їх не рахують: звірку з носієм тримають tests/content/*-carrier.test.ts.
export const CARRIER_CLASS_NAMES = [...BLOOD_HUNTER_CLASS_NAMES, ...APOTHECARY_CLASS_NAMES] as const;
export const CARRIER_SUBCLASS_NAMES = [...BLOOD_HUNTER_SUBCLASS_NAMES, ...APOTHECARY_SUBCLASS_NAMES] as const;
