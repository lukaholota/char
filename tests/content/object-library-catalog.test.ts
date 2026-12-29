import { describe, expect, it } from "vitest";
import { OBJECT_LIBRARY_CATEGORIES } from "@/lib/refs/object-library";
import { OBJECT_LIBRARY } from "@/lib/refs/object-library-catalog";
import frames from "@/lib/refs/object-library-frames.json";
import { OBJECT_LIMITS } from "@/rules/game-objects";

describe("каталог базових обʼєктів", () => {
  it("кожна категорія має обʼєкти, і кожен обʼєкт — у відомій категорії", () => {
    const categories = new Set(OBJECT_LIBRARY.map((object) => object.category));
    expect([...categories].toSorted()).toEqual(OBJECT_LIBRARY_CATEGORIES.map((category) => category.id).toSorted());
  });

  it("для кожного обʼєкта виміряно, де на картинці сам предмет", () => {
    expect(Object.keys(frames).toSorted()).toEqual(OBJECT_LIBRARY.map(({ slug }) => slug).toSorted());
    const broken = Object.entries(frames).filter(([, [left, top, width, height, aspect, color]]) => !(left >= 0 && top >= 0 && width > 0 && height > 0 && left + width <= 1000 && top + height <= 1000 && aspect > 0 && color >= 0 && color <= 0xffffff));
    expect(broken).toEqual([]);
  });

  it("назви унікальні, а ширина — чверті клітинки в межах, які приймає сервер", () => {
    expect(new Set(OBJECT_LIBRARY.map((object) => object.slug)).size).toBe(OBJECT_LIBRARY.length);
    const badWidths = OBJECT_LIBRARY.filter(({ widthCells }) => widthCells < OBJECT_LIMITS.widthCells.min || widthCells > OBJECT_LIMITS.widthCells.max || !Number.isInteger(widthCells * 4));
    expect(badWidths).toEqual([]);
  });
});
