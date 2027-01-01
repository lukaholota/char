// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/rules/world3d/heroes/head-bases.json", () => ({ default: {
  orc: { name: "Орк", species: { halfOrc: 0.8 }, faces: { tusker: "Іклань", brute: "Громило" }, people: { man: "tusker", woman: "brute" }, maps: [], hasExpressions: false, shares: {}, limits: { jaw_wide: 0.4 } },
} }));

import { LOOK_PANELS } from "@/components/games/world3d/workshop/LookPanels";
import { DEFAULT_APPEARANCE, type HeroRecipe } from "@/rules/world3d/appearance";
import { CAT_BREEDS, CAT_COATS, CAT_EYES, findBreed, wearBreed } from "@/rules/world3d/heroes/cats";
import { readSpecies } from "@/rules/world3d/heroes/species";
import { parseHeroAppearance } from "@/rules/world3d/parse-appearance";
import { rollLook } from "@/rules/world3d/workshop/roll-look";
import type { LookCategory } from "@/rules/world3d/workshop/look-categories";

afterEach(cleanup);

function openPanel(start: Partial<HeroRecipe>, species: HeroRecipe["body"]["species"], category: LookCategory = "head") {
  const seen: HeroRecipe[] = [];
  const Panel = LOOK_PANELS[category];
  function Workshop() {
    const [look, setLook] = useState<HeroRecipe>({ ...DEFAULT_APPEARANCE, ...start, body: { ...DEFAULT_APPEARANCE.body, species } });
    return <Panel look={look} races={{ RULES_2014: [], RULES_2024: [] }} sheet={{ seed: 1, race: "HUMAN_2014", className: "FIGHTER_2014" }} change={(next) => { seen.push(next); setLook(next); }} settle={() => undefined} play={() => undefined} />;
  }
  render(<Workshop />);
  return seen;
}
const listFaces = () => within(screen.getByRole("radiogroup", { name: "Обличчя" })).getAllByRole("radio").map((face) => face.textContent);
const openSection = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
const findJaw = () => screen.getByRole("slider", { name: "Щелепа" });

it("людську будову голови гравець обирає сам, поруч із расою", () => {
  const seen = openPanel({}, "halfOrc", "anatomy");
  openSection("Голова й роги");
  expect(screen.getByRole("radio", { name: "Орк" }).getAttribute("aria-checked")).toBe("true");
  fireEvent.click(screen.getByRole("radio", { name: "Людська" }));
  expect(seen.at(-1)?.head).toBe("human");
  cleanup();
  openPanel({ head: "human" }, "halfOrc");
  expect(listFaces()).toHaveLength(10);
});

it("герой має обличчя голови свого виду", () => {
  const seen = openPanel({}, "halfOrc");
  expect(listFaces()).toEqual(["Іклань", "Громило"]);
  expect(screen.getByRole("radio", { name: "Іклань" }).getAttribute("aria-checked")).toBe("true");
  fireEvent.click(screen.getByRole("radio", { name: "Громило" }));
  expect(seen.at(-1)?.face).toBe("brute");
});

it("виду без власної голови вибору голови не показує", () => {
  openPanel({}, "elf", "anatomy");
  expect(screen.queryByRole("radiogroup", { name: "Будова голови" })).toBeNull();
  cleanup();
  openPanel({}, "elf");
  expect(screen.getByRole("radio", { name: "Витончене" }).getAttribute("aria-checked")).toBe("true");
});

it("повзунок зупиняється на межі голови, а сильніше збережене не обрізає", () => {
  const born = openPanel({ morphs: {} }, "halfOrc");
  openSection("Риси");
  const slideJaw = (place: string) => fireEvent.change(findJaw(), { target: { value: place } });
  slideJaw("1");
  expect(born.at(-1)?.morphs.jaw_wide).toBeCloseTo(0.4);
  cleanup();
  const seen = openPanel({ morphs: { jaw_wide: 0.9 } }, "halfOrc");
  openSection("Риси");
  expect(findJaw().getAttribute("value")).toBe("1");
  expect(seen).toHaveLength(0);
  slideJaw("0.75");
  expect(seen.at(-1)?.morphs.jaw_wide).toBeCloseTo(0.45);
  slideJaw("1");
  expect(seen.at(-1)?.morphs.jaw_wide).toBeCloseTo(0.9);
});

it("вік рухає зморшки, а людське обличчя молодшає до 18 років", () => {
  const seen = openPanel({ face: "plain" }, "human", "figure");
  const slide = (name: string, value: string) => fireEvent.change(screen.getByRole("slider", { name }), { target: { value } });
  const readWrinkles = () => screen.getByRole<HTMLInputElement>("slider", { name: "Зморшки" }).value;
  slide("Зморшки", "0.7");
  slide("Вік", "0.8");
  /// Вік 0,8 — це 0,6 зморшок і ще 0,36 давнини; середина шкали — 1, кінець — 2.
  expect(Number(readWrinkles())).toBeCloseTo(0.96 / 2, 2);
  expect(seen.at(-1)?.body.build.age).toBe(0.8);
  expect(seen.at(-1)?.aging).toBe(2);
  const readYoungest = () => screen.getByRole("slider", { name: "Вік" }).getAttribute("min");
  expect(readYoungest()).toBe("0");
  cleanup();
  openPanel({}, "dragonborn", "figure");
  expect(readYoungest()).toBe("0.5");
  cleanup();
  openPanel({ face: "warrior" }, "human", "figure");
  expect(readYoungest()).toBe("0");
  cleanup();
  openPanel({ face: "plain", styling: 2 }, "human", "figure");
  expect(readYoungest()).toBe("0");
});

const pick = (group: string, name: string) => fireEvent.click(within(screen.getByRole("radiogroup", { name: group })).getByRole("radio", { name }));
const listPicked = (group: string) => within(screen.getByRole("radiogroup", { name: group })).queryAllByRole("radio", { checked: true }).map((option) => option.textContent);

it("табаксі вибирає породу, а далі міняє кожну рису окремо", () => {
  const seen = openPanel({}, "tabaxi", "anatomy");
  openSection("Порода й морда");
  expect(listPicked("Порода")).toEqual(["Типова табаксі"]);
  expect(screen.queryByRole("radiogroup", { name: "Окрас" })).toBeNull();
  pick("Порода", "Мейн-кун");
  const bred = seen.at(-1)!;
  expect(bred.cat).toEqual(CAT_BREEDS.maineCoon.cat);
  expect(screen.getByRole("group", { name: "Колір візерунка" })).toBeTruthy();
  pick("Окрас", "Манишка й шкарпетки");
  expect(seen.at(-1)).toEqual({ ...bred, cat: { ...bred.cat, pattern: "tuxedo" } });
  expect(screen.queryByRole("group", { name: "Колір візерунка" })).toBeNull();
  expect(listPicked("Порода")).toEqual([]);
  pick("Порода", "Типова табаксі");
  expect(seen.at(-1)).toEqual({ ...bred, cat: undefined });
  expect(screen.queryByRole("radiogroup", { name: "Вуха" })).toBeNull();
});

it("кішка має котячі барви шерсті й очей", () => {
  const bred = wearBreed(DEFAULT_APPEARANCE, "siamese");
  const seen = openPanel({ cat: bred.cat }, "tabaxi", "skin");
  fireEvent.click(within(screen.getByRole("group", { name: "Колір шерсті" })).getAllByRole("button")[0]);
  expect(seen.at(-1)?.body.skin).toBe(CAT_COATS[0]);
  cleanup();
  openPanel({ cat: bred.cat }, "tabaxi");
  const eyes = within(screen.getByRole("group", { name: "Колір очей" }));
  const others = within(eyes.getByRole("group", { name: "Колір очей: інші кольори" })).getAllByRole("button");
  expect(eyes.getAllByRole("button")).toHaveLength(CAT_EYES.length + others.length);
});

it("іншій расі порід не показує, навіть якщо кішка лишилася в рецепті", () => {
  openPanel({ cat: CAT_BREEDS.persian.cat }, "human", "anatomy");
  expect(screen.queryByRole("radiogroup", { name: "Порода" })).toBeNull();
});

it("кубики роблять кожного другого табаксі кішкою, однаково для того самого seed", () => {
  const tabaxi: HeroRecipe = { ...DEFAULT_APPEARANCE, body: { ...DEFAULT_APPEARANCE.body, species: "tabaxi" } };
  const rolls = Array.from({ length: 200 }, (_, seed) => rollLook(tabaxi, new Set(), seed));
  const cats = rolls.filter(({ cat }) => cat);
  expect(cats.length).toBeGreaterThan(70);
  expect(cats.length).toBeLessThan(130);
  expect(cats.some((look) => findBreed(look) === null)).toBe(true);
  rolls.forEach((look) => expect(parseHeroAppearance(look)).toEqual(look));
  expect(rollLook(tabaxi, new Set(), 7)).toEqual(rollLook(tabaxi, new Set(), 7));
  const kept = rollLook(wearBreed(tabaxi, "sphynx"), new Set(["anatomy"]), 3);
  expect(kept.cat).toEqual(CAT_BREEDS.sphynx.cat);
  expect(CAT_COATS).toContain(kept.body.skin);
  expect(rollLook(tabaxi, new Set(["anatomy"]), 3).cat).toBeUndefined();
  expect(rollLook(DEFAULT_APPEARANCE, new Set(), 3).cat).toBeUndefined();
});

it.each([["tabaxi", "Колір шерсті"], ["dragonborn", "Колір луски"], ["human", "Колір шкіри"]] as const)("поверхня тіла зветься тим, чим укритий герой: %s", (species, name) => {
  const seen = openPanel({}, species, "skin");
  const colours = within(screen.getByRole("group", { name })).getAllByRole("button");
  fireEvent.click(colours[1]);
  expect(seen.at(-1)?.body.skin).toBe(readSpecies(species).skins[1]);
});

it.each([["aarakocra", "заважають крила", 1], ["tortle", "заважає панцир", 1], ["human", "заважа", 0]] as const)("майстерня пояснює, що сховали крила й панцир: %s", (species, reason, count) => {
  openPanel({ parts: { ...DEFAULT_APPEARANCE.parts, shoulders: null, cloak: "bard-cloak" } }, species, "wear");
  openSection("Речі");
  expect(screen.queryAllByText(new RegExp(`^Плаща не видно: ${reason}`))).toHaveLength(count);
  cleanup();
  openPanel({}, species, "manner");
  openSection("У руках");
  expect(screen.queryAllByText(new RegExp(`^На спині немає місця: ${reason}`))).toHaveLength(count);
});
