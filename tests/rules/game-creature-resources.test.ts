import { describe, expect, it } from "vitest";
import { changeCreatureResources, parseCreatureResourceChange, readCreatureResources } from "@/rules/game-creature-resources";

const id = "caea8121-4194-4694-9f78-82dd15ca6a78";
const resource = { id, name: "Стріли", max: 3, remaining: 1 };

describe("ресурси токена", () => {
  it("зчитує дійсні записи й обмежує залишок", () => {
    expect(readCreatureResources(null)).toEqual([]);
    expect(readCreatureResources([null, { ...resource, max: 0 }, { ...resource, remaining: 5 }])).toEqual([{ ...resource, remaining: 3 }]);
  });

  it("дозволяє валідні зміни й відкидає пошкоджені", () => {
    expect(parseCreatureResourceChange(null)).toBeNull();
    expect(parseCreatureResourceChange({ kind: "remove", id: "3" })).toBeNull();
    expect(parseCreatureResourceChange({ kind: "step", id, step: 2 })).toBeNull();
    expect(parseCreatureResourceChange({ kind: "step", id, step: 1 })).toEqual({ kind: "step", id, step: 1 });
    expect(parseCreatureResourceChange({ kind: "add", id, name: "  ", max: 2 })).toBeNull();
    expect(parseCreatureResourceChange({ kind: "add", id, name: "Стріли", max: 1000 })).toBeNull();
    expect(parseCreatureResourceChange({ kind: "add", id, name: " Стріли ", max: 3 })).toEqual({ kind: "add", id, name: "Стріли", max: 3 });
  });

  it("захищає межі витрати й повторне додавання", () => {
    const full = changeCreatureResources([], { kind: "add", id, name: "Стріли", max: 3 });
    expect(full).toEqual([{ ...resource, remaining: 3 }]);
    expect(changeCreatureResources(full, { kind: "add", id, name: "Інше", max: 3 })).toBe(full);
    expect(changeCreatureResources(full, { kind: "step", id, step: 1 })).toEqual(full);
    expect(changeCreatureResources([{ ...resource, remaining: 0 }], { kind: "step", id, step: -1 })[0].remaining).toBe(0);
    expect(changeCreatureResources(full, { kind: "remove", id })).toEqual([]);
  });
});
