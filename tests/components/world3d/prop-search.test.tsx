// @vitest-environment jsdom
import { expect, it } from "vitest";
import { findProps } from "@/components/games/world3d/editor/panels/PropLibrary";
import { PROP_CATEGORIES, WORLD_PROPS, type PropCategory, type PropModel } from "@/rules/world3d/props";

const MODELS = Object.keys(WORLD_PROPS) as PropModel[];

it("кожен предмет знаходиться за українською й за оригінальною назвою, хоч би яким був регістр", () => {
  const lost = MODELS.filter((model) => {
    const { name } = WORLD_PROPS[model];
    return [name, name.toLocaleUpperCase("uk"), name.toLocaleLowerCase("uk"), model, model.toUpperCase(), model.toLowerCase()].some((wanted) => !findProps(wanted).includes(model));
  });
  expect(lost).toEqual([]);
});

it.each(Object.keys(PROP_CATEGORIES) as PropCategory[])("розділ «%s» працює як тег: знаходить усі свої предмети з помилкою регістру", (category) => {
  const own = MODELS.filter((model) => WORLD_PROPS[model].category === category);
  expect(own.length).toBeGreaterThan(0);
  expect(findProps(PROP_CATEGORIES[category].toLocaleUpperCase("uk"))).toEqual(expect.arrayContaining(own));
});

it("скриня стоїть і в «Речах», і в підземеллі: знаходиться за обома розділами", () => {
  for (const category of ["storage", "dungeon"] as const) expect(findProps(PROP_CATEGORIES[category])).toEqual(expect.arrayContaining(["chest", "ironChest", "stoneChest", "strongbox", "treasureChest"]));
});

it("слова звужують пошук у будь-якому порядку й мовою упереміш, а чужого слова не знаходить", () => {
  expect(findProps("сТіЛ пИсЬмОвИй")).toEqual(["desk"]);
  expect(findProps("  МЕБЛІ   Desk ")).toEqual(["desk"]);
  expect(findProps("дракон-холодильник")).toEqual([]);
});
