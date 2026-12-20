import { countWithWordUk } from "@/lib/ukrainian-plural";

export const SUBCLASS_FORMS = { one: "підклас", few: "підкласи", many: "підкласів" };

export function describeSubclassCount(count: number): string {
  return countWithWordUk(count, SUBCLASS_FORMS);
}
