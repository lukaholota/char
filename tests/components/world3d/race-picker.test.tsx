// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { RacePicker } from "@/components/games/world3d/workshop/race-picker";
import { LOOK_PANELS } from "@/components/games/world3d/workshop/LookPanels";
import { findLookRaces } from "@/lib/content/look-races";
import type { HeroRecipe } from "@/rules/world3d/appearance";
import { suggestHeroRecipe, type SheetLook } from "@/rules/world3d/heroes/recipe-from-sheet";
import { readSpecies } from "@/rules/world3d/heroes/species";

/// Тіла вже мають усі раси, тож расу без тіла вдає плазмоїд.
vi.mock("@/rules/world3d/heroes/recipe-from-sheet", async (load) => {
  const real = await load<typeof import("@/rules/world3d/heroes/recipe-from-sheet")>();
  return { ...real, findSpecies: (race: string, lineage?: string | null) => (race === "PLASMOID_SPELLJAMMER" ? null : real.findSpecies(race, lineage)) };
});
afterEach(cleanup);

const ELF: SheetLook = { seed: 11, race: "ELF_2014", className: "WIZARD_2014" };

function openPicker(sheet: SheetLook = ELF, start: HeroRecipe = suggestHeroRecipe(sheet) ?? suggestHeroRecipe(ELF)!) {
  const seen: HeroRecipe[] = [start];
  function Workshop() {
    const [look, setLook] = useState(start);
    return <RacePicker look={look} races={findLookRaces()} sheet={sheet} change={(next) => { seen.push(next); setLook(next); }} />;
  }
  render(<div id="look-panel"><Workshop /></div>);
  return () => seen.at(-1)!;
}
const searchFor = (query: string) => fireEvent.change(screen.getByRole("searchbox"), { target: { value: query } });
const listFound = () => within(screen.getByRole("radiogroup", { name: /^Знайдено/ })).getAllByRole<HTMLButtonElement>("radio");

it("пошук «дроу» веде прямо на дроу й фарбує героя як дроу", () => {
  const readLook = openPicker();
  searchFor("дроу");
  expect(listFound().map((card) => card.textContent)).toEqual(["Темний ельф (Дроу)"]);
  fireEvent.click(listFound()[0]);
  expect(readLook()).toMatchObject({ body: { species: "drow" }, origin: { race: "ELF_2014", lineage: "ELF_DARK_DROW_2014" } });
  expect(readSpecies("drow").skins).toContain(readLook().body.skin);
  searchFor("");
  expect(screen.getByRole("radio", { name: "Темний ельф (Дроу)" }).getAttribute("aria-checked")).toBe("true");
});

it("раса без 3D-тіла видна з позначкою, але вигляду не міняє", () => {
  const readLook = openPicker(), before = readLook();
  searchFor("плазмоїд");
  expect(listFound()[0].textContent).toContain("3D-тіла ще немає");
  fireEvent.click(listFound()[0]);
  expect(readLook()).toBe(before);
});

it("герой раси без тіла бачить пояснення, чиє тіло показано", () => {
  openPicker({ ...ELF, race: "PLASMOID_SPELLJAMMER" }, suggestHeroRecipe(ELF)!);
  expect(screen.getByText(/В аркуші раса «Плазмоїд»/).textContent).toContain("«Ельф»");
});

it("невдалий пошук каже про це, а раса іншої редакції знаходиться", () => {
  openPicker();
  searchFor("ъъъ");
  expect(screen.getByRole("status").textContent).toBe("Нічого не знайдено.");
  fireEvent.click(screen.getByRole("radio", { name: "2024" }));
  searchFor("плазмоїд");
  expect(screen.getByText("Знайдено лише в 2014")).toBeTruthy();
});

it("дракононароджений з аркуша лишається собою після кліку по спільній картці", () => {
  const sheet: SheetLook = { seed: 11, race: "DRAGONBORN_2014", className: "WIZARD_2014" };
  const readLook = openPicker(sheet);
  expect(screen.queryByRole("radio", { name: /Дракононароджений \(/ })).toBeNull();
  const before = readLook();
  fireEvent.click(screen.getByRole("radio", { name: "Дракононароджений" }));
  expect(readLook()).toBe(before);
});

it.each([[500, 200, "0px"], [100, 0, "200px"]])("список над натиснутою расою коротшає на 300 px: прокрутка %i стає %i, а раса лишається під курсором", (from, to, blank) => {
  openPicker();
  const panel = document.getElementById("look-panel")!, card = screen.getByRole("radio", { name: "Людина" });
  let scrolled = from;
  Object.defineProperty(panel, "scrollTop", { get: () => scrolled, set: (top: number) => void (scrolled = Math.max(0, top)) });
  vi.spyOn(card, "getBoundingClientRect").mockReturnValueOnce({ top: 400 } as DOMRect).mockReturnValue({ top: 100 } as DOMRect);
  fireEvent.click(card);
  const list = panel.firstElementChild as HTMLElement;
  expect(panel.scrollTop).toBe(to);
  expect(list.style.paddingTop).toBe(blank);
  searchFor("дроу");
  expect(list.style.paddingTop).toBe("");
});

it("раса без вкладки голови не перезбирає список рас", () => {
  const sheet = ELF;
  function Panel() {
    const [look, setLook] = useState(() => suggestHeroRecipe(sheet)!);
    return <LOOK_PANELS.anatomy look={look} races={findLookRaces()} sheet={sheet} change={setLook} settle={() => {}} play={() => {}} />;
  }
  render(<Panel />);
  const search = screen.getByRole("searchbox");
  for (const name of ["Ведмебай", "Людина"]) {
    fireEvent.click(screen.getByRole("radio", { name }));
    expect(screen.getByRole("searchbox")).toBe(search);
  }
  expect(screen.getByRole("radio", { name: "Людина" }).getAttribute("aria-checked")).toBe("true");
});
