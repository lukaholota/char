import { describe, expect, it } from "vitest";
import { WallDraft } from "@/components/games/world3d/session/wall-draft";
import { findWall } from "@/rules/world3d/spells/wall-forms";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import { findWallLengthMm, findWallSide } from "@/rules/world3d/wall-volume";

const feet = (x: number, z = 0): Vec3Mm => [toMm(x), 0, toMm(z)];
const keep = (point: Vec3Mm) => point;
const draft = (spell: string) => new WallDraft("RULES_2014", spell, findWall("RULES_2014", spell)!.forms, feet(0));

describe("стіна точками", () => {
  it("готова лише з двома закріпленими точками й показує те саме, що підтвердять", () => {
    const wall = draft("wall-of-fire");
    expect(wall.isReady()).toBe(false);
    wall.pin();
    expect(wall.isReady()).toBe(false);
    wall.hover(feet(20));
    expect(wall.build().points).toEqual([feet(0), feet(20)]);
    expect(wall.isReady()).toBe(false);
    wall.pin();
    expect(wall.isReady()).toBe(true);
    wall.hover(feet(50, 9));
    expect(wall.build().points).toEqual([feet(0), feet(20)]);
  });

  it("зупиняється на довжині з правил, а зайвий дотик нічого не додає", () => {
    const wall = draft("wall-of-fire");
    [feet(0), feet(40), feet(40, 40)].forEach((point) => wall.pin(point));
    expect(findWallLengthMm(wall.build())).toBe(toMm(60));
    expect(wall.findLeftMm()).toBe(0);
    wall.pin(feet(0, 40));
    expect(wall.points).toHaveLength(3);
    expect(wall.isReady()).toBe(true);
  });

  it("прибрана точка знову ходить за вказівником", () => {
    const wall = draft("wall-of-fire");
    [feet(0), feet(20), feet(20, 20)].forEach((point) => wall.pin(point));
    wall.unpin();
    expect(wall.isReady()).toBe(false);
    wall.pin(feet(30));
    expect(wall.points).toEqual([feet(0), feet(20), feet(30)]);
  });

  it("стрілки ведуть нову точку від останньої, а в прямої стіни — другий кінець", () => {
    const fire = draft("wall-of-fire");
    [feet(0), feet(20)].forEach((point) => fire.pin(point));
    fire.shift(0, toMm(5), keep);
    fire.pin();
    expect(fire.points).toEqual([feet(0), feet(20), feet(20, 5)]);

    const light = draft("wall-of-light");
    [feet(0), feet(20)].forEach((point) => light.pin(point));
    light.shift(toMm(5), 0, keep);
    light.pin();
    expect(light.points).toEqual([feet(0), feet(25)]);
  });

  it("кільце стає одним дотиком, наступний його переносить, а стрілки зрушують", () => {
    const wall = draft("wall-of-fire");
    wall.pin();
    wall.pickForm("ring");
    expect(wall.isReady()).toBe(true);
    expect(wall.findLeftMm()).toBeNull();
    wall.pin(feet(10));
    expect(wall.build()).toMatchObject({ bend: "ring", origin: feet(10) });
    wall.shift(toMm(5), 0, keep);
    wall.pin();
    expect(wall.build().origin).toEqual(feet(15));
    wall.pickForm(wall.forms[0].key);
    expect(wall.points).toHaveLength(1);
    expect(wall.isReady()).toBe(false);
  });

  it("стіна вогню має гарячий бік: типово від заклинача, за вибором — до нього; кільце — назовні чи всередину", () => {
    const { forms } = findWall("RULES_2014", "wall-of-fire")!;
    const build = (casterZ: number) => {
      const wall = new WallDraft("RULES_2014", "wall-of-fire", forms, feet(0), true, feet(10, casterZ));
      [feet(0), feet(20)].forEach((point) => wall.pin(point));
      return wall;
    };
    for (const casterZ of [-30, 30]) {
      const wall = build(casterZ);
      expect(wall.listSides().map(({ name }) => name)).toEqual(["Від заклинача", "До заклинача"]);
      expect(findWallSide(wall.build(), feet(10, casterZ))).not.toBe(wall.build().side);
      wall.activeSide = "near";
      expect(findWallSide(wall.build(), feet(10, casterZ))).toBe(wall.build().side);
    }
    const ring = build(-30);
    ring.pickForm(forms[1].key);
    ring.pin(feet(0));
    expect(ring.listSides().map(({ name }) => name).sort()).toEqual(["Назовні", "Усередину"].sort());
    expect([draft("wall-of-stone").listSides(), draft("wall-of-stone").build().side]).toEqual([[], undefined]);
  });
});
