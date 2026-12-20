import { SettingSwitches } from "@/components/catalogs/SettingSwitches";
import { countWithWordUk, type UkrainianWordForms } from "@/lib/ukrainian-plural";

/// Пошук знайшов те, що ховає вимкнений сетинг: кажемо про це й даємо ввімкнути на місці.
export function HiddenBySettingNotice({ codes, wordForms }: { codes: readonly (string | null | undefined)[]; wordForms: UkrainianWordForms }) {
  return <SettingSwitches codes={codes} describeCount={(count) => `Приховано за цим запитом: ${countWithWordUk(count, wordForms)}`} />;
}
