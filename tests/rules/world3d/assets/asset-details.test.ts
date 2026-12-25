import { describe, expect, it } from "vitest";
import { parseAssetDetails, parseAssetPurpose } from "@/rules/world3d/assets/asset-details";

const own = { name: " Лицар ", author: "Лука", sourceUrl: "", license: "own" };
const explain = (raw: unknown) => {
  const parsed = parseAssetDetails(raw);
  return parsed.ok ? null : parsed.reason;
};

describe("опис моделі", () => {
  it("приймає власну роботу без посилання й чужу — з ним", () => {
    expect(parseAssetDetails(own)).toEqual({ ok: true, details: { name: "Лицар", author: "Лука", sourceUrl: null, license: "own" } });
    expect(explain({ ...own, license: "cc-by", sourceUrl: "https://example.com/knight" })).toBeNull();
  });

  it("каже, чого бракує", () => {
    expect(explain({ ...own, license: "cc0" })).toContain("посилання на її сторінку");
    expect(explain({ ...own, license: "stolen" })).toBe("Оберіть умови використання");
    expect(explain({ ...own, name: "  " })).toBe("Дайте моделі назву");
    expect(explain({ ...own, author: "" })).toBe("Вкажіть автора моделі");
    for (const sourceUrl of ["javascript:alert(1)", "просто текст", "file:///etc/passwd"]) expect(explain({ ...own, sourceUrl })).toBe("Посилання має починатися з https://");
  });

  it("знає лише свої призначення", () => {
    expect([parseAssetPurpose("prop"), parseAssetPurpose("house"), parseAssetPurpose(null)]).toEqual(["prop", null, null]);
  });
});
