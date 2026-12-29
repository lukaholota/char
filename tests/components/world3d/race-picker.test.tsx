// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { RacePicker } from "@/components/games/world3d/workshop/race-picker";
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
  render(<Workshop />);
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
