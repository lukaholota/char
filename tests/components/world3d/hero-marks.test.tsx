// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { findCardRoots } from "@/components/games/world3d/hero/card-hair";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { LOOK_PANELS } from "@/components/games/world3d/workshop/LookPanels";
import { DEFAULT_APPEARANCE, type HeroRecipe } from "@/rules/world3d/appearance";
import { parseHeroAppearance } from "@/rules/world3d/parse-appearance";

afterEach(cleanup);

function openPanel(category: keyof typeof LOOK_PANELS, start: Partial<HeroRecipe> = {}) {
  const seen: HeroRecipe[] = [{ ...DEFAULT_APPEARANCE, ...start }];
  const Panel = LOOK_PANELS[category];
  function Workshop() {
    const [look, setLook] = useState(seen[0]);
    return <Panel look={look} races={{ RULES_2014: [], RULES_2024: [] }} sheet={{ seed: 1, race: "HUMAN_2014", className: "FIGHTER_2014" }} change={(next) => { seen.push(next); setLook(next); }} settle={() => undefined} play={() => undefined} />;
  }
  render(<Workshop />);
  return () => seen.at(-1) ?? seen[0];
}
const pick = (group: string, name: string) => {
  const options = screen.getByRole("radiogroup", { name: group }).querySelectorAll<HTMLElement>("[role=radio]");
  const option = [...options].find((each) => (each.getAttribute("aria-label") ?? each.textContent) === name);
  if (!option) throw new Error(`Немає «${name}» у «${group}»`);
  fireEvent.click(option);
};
const openSection = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const slide = (name: string, value: string) => fireEvent.change(screen.getByRole("slider", { name }), { target: { value } });

describe("майстерня міток", () => {
  it("шрам додають, переносять і прибирають, а без міток рецепт такий, як був", () => {
    const read = openPanel("skin");
    press("Додати шрам");
    pick("Форма шраму", "Рваний");
    pick("Місце шраму", "Щелепа");
    pick("Бік шраму", "Правий бік");
    expect(read().marks).toEqual({ scars: [{ shape: "ragged", place: "jaw", side: "right", strength: 0.7 }] });
    press("Додати шрам");
    press("Додати шрам");
    expect(screen.queryByRole("button", { name: "Додати шрам" })).toBeNull();
    for (let left = 3; left > 0; left -= 1) press("Прибрати шрам");
    expect(JSON.stringify(read())).toBe(JSON.stringify(DEFAULT_APPEARANCE));
  });

  it("узор беруть зі зразка; бік питають лише там, де він є", () => {
    const read = openPanel("skin");
    pick("Татуювання", "Терня");
    pick("Татуювання: бік", "Лівий бік");
    pick("Татуювання", "Маска");
    expect(screen.queryByRole("radiogroup", { name: "Татуювання: бік" })).toBeNull();
    slide("Веснянки", "0.5");
    expect(read().marks).toMatchObject({ tattoo: { pattern: "mask" }, freckles: 0.5 });
    pick("Татуювання", "Немає");
    slide("Веснянки", "0");
    expect(read().marks).toBeUndefined();
  });

  it("око, сивина, другий колір і роги дають чинний рецепт", () => {
    const readFace = openPanel("head");
    openSection("Очі");
    pick("Друге око", "Штучне");
    cleanup();
    const readHair = openPanel("hair", { ...readFace(), parts: { ...DEFAULT_APPEARANCE.parts, beard: "full" } });
    openSection("Сивина");
    slide("Сивина", "0.6");
    expect(readHair().greying).toEqual({ hair: 0.6, temples: 0.6, beard: 0.6 });
    fireEvent.click(screen.getByRole("switch", { name: "Скроні й борода окремо" }));
    slide("Сивина", "0");
    slide("Сиві скроні", "0.8");
    slide("Сивина в бороді", "0.4");
    pick("Другий колір", "Пасмо");
    pick("Де пасмо", "Правий бік");
    cleanup();
    const readHorns = openPanel("anatomy", readHair());
    openSection("Голова й роги");
    pick("Роги", "Баранячі");
    pick("Зламаний ріг", "Лівий зламаний");
    const made = readHorns();
    expect(parseHeroAppearance(JSON.parse(JSON.stringify(made)))).toEqual(JSON.parse(JSON.stringify(made)));
    expect(made).toMatchObject({ otherEye: { kind: "artificial", side: "left" }, greying: { hair: 0, temples: 0.8, beard: 0.4 }, hairAccent: { where: "streak", side: "right" }, horns: { shape: "ram", broken: "left" } });
  });
});

describe("вигляд героя", () => {
  it("без міток пасма, око й шкіра лишаються з тими самими програмами", () => {
    const { skin, eyes, strands } = buildLookFromRecipe(DEFAULT_APPEARANCE);
    expect(skin.marks ?? eyes.other).toBeUndefined();
    for (const strand of Object.values(strands)) expect(strand.dyes ?? strand.gaps).toBeUndefined();
  });

  it("без шраму шкіра й пасма такі, як були; на рубці не росте ні брова, ні борода", () => {
    const bearded: HeroRecipe = { ...DEFAULT_APPEARANCE, parts: { ...DEFAULT_APPEARANCE.parts, beard: "full" } };
    const plain = buildLookFromRecipe(bearded), scarred = buildLookFromRecipe({ ...bearded, marks: { scars: [{ shape: "cut", place: "brow", side: "left", strength: 1 }] } });
    expect(plain.skin.marks).toBeUndefined();
    for (const strand of Object.values(plain.strands)) expect(strand.gaps).toBeUndefined();
    expect(Object.entries(scarred.strands).filter(([, { gaps }]) => gaps?.length).map(([name]) => name).sort()).toEqual(["beard-full", "brows"]);
  });

  it("кожна картка зачіски фарбується від власного кореня", () => {
    const corner = (x: number, along: number) => ({ spot: [x, 1 - along, 0, 0], uv: [0, along] });
    const corners = [corner(0, 0), corner(2, 0), corner(5, 1), corner(5, 2), corner(10, 0), corner(12, 0), corner(20, 1)];
    const roots = findCardRoots(Float32Array.from(corners.flatMap(({ spot }) => spot)), corners.flatMap(({ uv }) => uv));
    expect([...roots].filter((_, at) => at % 3 === 0)).toEqual([1, 1, 1, 1, 11, 11, 11]);
    expect(() => findCardRoots(new Float32Array(4), [0, 1])).toThrow();
  });

  it("сиві скроні не чіпають бороди, а колір рогів — свій", () => {
    const look = buildLookFromRecipe({ ...DEFAULT_APPEARANCE, parts: { ...DEFAULT_APPEARANCE.parts, beard: "full" }, greying: { hair: 0, temples: 1, beard: 0 }, horns: { shape: "ram", color: "#1f1a19" } });
    expect(look.strands["hair-mane"].dyes).toMatchObject({ share: 0, temples: 1 });
    expect(look.strands["beard-full"].dyes).toBeUndefined();
    expect(look.dyes.horn).toBe("#1f1a19");
  });
});
