"use client";

import { Ear, PawPrint, Palette, Smile, Wind } from "lucide-react";
import type { HeroRecipe } from "@/rules/world3d/appearance";
import { CAT_BREED_NAMES, CAT_EARS, CAT_FACES, CAT_FLUFFS, CAT_PATTERNS, type CatBreedName } from "@/rules/world3d/heroes/cat-traits";
import { CAT_BREEDS, CAT_MARKINGS, findBreed, wearBreed } from "@/rules/world3d/heroes/cats";
import type { HeroCat } from "@/rules/world3d/parse-appearance";
import type { LookPanelProps } from "./LookPanels";
import { FieldGroup, nameShades, OptionGrid, Swatches } from "./look-fields";
import { PictureGrid } from "./picture-grid";

const PATTERN_NAMES: Record<HeroCat["pattern"], string> = { plain: "Однотонний", striped: "Смугастий", spotted: "Плямистий", point: "Пойнт", tuxedo: "Манишка й шкарпетки", calico: "Триколірний" };
const FLUFF_NAMES: Record<HeroCat["fluff"], string> = { bare: "Без шерсті", smooth: "Гладка", half: "Пухнаста", long: "Дуже пухнаста" };
const FACE_NAMES: Record<HeroCat["face"], string> = { usual: "Звичайна", round: "Кругла", flat: "Пласка", long: "Видовжена" };
const EAR_NAMES: Record<HeroCat["ears"], string> = { usual: "Звичайні", small: "Маленькі", large: "Великі", tufted: "З китицями" };
const MARKING_COLORS = nameShades(CAT_MARKINGS, "Барва візерунка");
const listNamed = <Key extends string>(keys: readonly Key[], names: Readonly<Record<Key, string>>) => keys.map((value) => ({ value, label: names[value] }));

export function CatFields({ look, change, settle }: Omit<LookPanelProps, "play">) {
  const { cat } = look;
  const wear = (name: CatBreedName | "custom" | null) => {
    if (name !== "custom") change(name ? wearBreed(look, name) : { ...look, cat: undefined });
  };
  const reshape = (part: Partial<HeroRecipe["cat"]>, tag?: string) => cat && change({ ...look, cat: { ...cat, ...part } }, tag);
  return (
    <>
      <FieldGroup title="Порода" icon={PawPrint}>
        <PictureGrid<CatBreedName | "custom" | null> set="cats" look={look} label="Порода" value={cat ? (findBreed(look) ?? "custom") : null} options={[{ value: null, label: "Типова табаксі" }, ...CAT_BREED_NAMES.map((value) => ({ value, label: CAT_BREEDS[value].name }))]} onChange={wear} />
      </FieldGroup>
      {cat ? (
        <>
          <FieldGroup title="Окрас" icon={Palette}><OptionGrid label="Окрас" value={cat.pattern} options={listNamed(CAT_PATTERNS, PATTERN_NAMES)} onChange={(pattern) => reshape({ pattern })} /></FieldGroup>
          {cat.pattern === "plain" || cat.pattern === "tuxedo" ? null : <FieldGroup title="Колір візерунка" icon={Palette}><Swatches label="Колір візерунка" value={cat.color} colors={MARKING_COLORS} onChange={(color) => reshape({ color }, "catColor")} onSettle={settle} /></FieldGroup>}
          <FieldGroup title="Пухнастість" icon={Wind}><OptionGrid label="Пухнастість" value={cat.fluff} options={listNamed(CAT_FLUFFS, FLUFF_NAMES)} onChange={(fluff) => reshape({ fluff })} /></FieldGroup>
          <FieldGroup title="Форма морди" icon={Smile}><OptionGrid label="Форма морди" value={cat.face} options={listNamed(CAT_FACES, FACE_NAMES)} onChange={(face) => reshape({ face })} /></FieldGroup>
          <FieldGroup title="Вуха" icon={Ear}><OptionGrid label="Вуха" value={cat.ears} options={listNamed(CAT_EARS, EAR_NAMES)} onChange={(ears) => reshape({ ears })} /></FieldGroup>
        </>
      ) : null}
    </>
  );
}
