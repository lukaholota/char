"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { fitsHelm, NATURAL_DYES, type HeroDye, type HeroRecipe } from "@/rules/world3d/appearance";
import { HERO_ITEMS, type HeroItem, type HeroPose } from "@/rules/world3d/heroes/items";
import { FACE_SLIDERS, listSpecies, readSpecies, type FaceSlider } from "@/rules/world3d/heroes/species";
import { BEARDS, HAIRSTYLES, HERO_ITEM_NAMES, OUTFITS, readPart, WARDROBE, WEAR_SLOTS, type Beard, type Hairstyle, type Outfit, type WearPart, type WearSlot } from "@/rules/world3d/heroes/wardrobe";
import { changeSpecies, EAR_SLIDERS, FABRICS, FACE_GROUPS, listWornDyes, type LookCategory } from "@/rules/world3d/workshop/look-categories";
import { SwitchRow } from "../../MapToolbar";
import { ACTIVE } from "../editor/panels/fields";
import type { ActName } from "../motion/hero-motion";
import { FieldGroup, LookSlider, nameShades, OptionGrid, Swatches } from "./look-fields";

export type LookPanelProps = { look: HeroRecipe; change: (look: HeroRecipe, tag?: string) => void; settle: () => void; play: (act: ActName) => void };

export const LOOK_PANELS: Record<LookCategory, (props: LookPanelProps) => ReactNode> = { anatomy: AnatomyPanel, figure: FigurePanel, head: HeadPanel, skin: SkinPanel, hair: HairPanel, wear: WearPanel, manner: MannerPanel };

const FEATURE_NAMES: Record<string, string> = { "orc-tusks": "ікла", "tiefling-horns": "роги", "tiefling-tail": "хвіст", "dragon-head": "драконяча голова", "dragon-hands": "кігті", "dragon-tail": "хвіст" };

function AnatomyPanel({ look, change, settle }: LookPanelProps) {
  const { features } = readSpecies(look.body.species);
  const extras = [...new Set(features.map((feature) => FEATURE_NAMES[feature]).filter(Boolean))].join(", ");
  return (
    <>
      <FieldGroup title="Раса" note={extras ? `Разом із нею: ${extras}.` : "Кольори й форми, які ви підібрали самі, лишаться."}>
        <OptionGrid label="Раса" value={look.body.species} options={listSpecies().map((species) => ({ value: species, label: readSpecies(species).name }))} onChange={(species) => change(changeSpecies(look, species))} />
      </FieldGroup>
      <FieldGroup title="Вуха">
        {features.includes("dragon-head") ? <p className="text-sm text-slate-400">У драконячої голови вух немає.</p> : <FaceSliders names={EAR_SLIDERS} look={look} change={change} settle={settle} />}
      </FieldGroup>
    </>
  );
}

function FigurePanel({ look, change, settle }: LookPanelProps) {
  const { body } = look;
  const shape = (part: Partial<HeroRecipe["body"]>, tag: string) => change({ ...look, body: { ...body, ...part } }, tag);
  const slide = (name: "muscle" | "weight" | "proportions") => ({ value: body.build[name], onChange: (value: number) => shape({ build: { ...body.build, [name]: value } }, name), onSettle: settle });
  return (
    <>
      <LookSlider label="Зріст" value={body.heightCm} text={`${body.heightCm} см`} min={90} max={230} step={1} onChange={(heightCm) => shape({ heightCm }, "height")} onSettle={settle} />
      <LookSlider label="Будова" value={body.femininity} ends={["Чоловіча", "Жіноча"]} onChange={(femininity) => shape({ femininity }, "femininity")} onSettle={settle} />
      <LookSlider label="Мʼязи" {...slide("muscle")} />
      <LookSlider label="Вага" {...slide("weight")} />
      <LookSlider label="Стрункість постави" {...slide("proportions")} />
    </>
  );
}

function HeadPanel({ look, change, settle }: LookPanelProps) {
  if (!readSpecies(look.body.species).hasHair) return <p className="text-sm text-slate-300">Драконяча голова поки одна для всіх: її змінюють колір луски й очей у «Поверхні».</p>;
  return FACE_GROUPS.map(({ title, sliders }) => (
    <FieldGroup key={title} title={title}><FaceSliders names={sliders} look={look} change={change} settle={settle} /></FieldGroup>
  ));
}

function FaceSliders({ names, look, change, settle }: Omit<LookPanelProps, "play"> & { names: readonly FaceSlider[] }) {
  const { face } = readSpecies(look.body.species);
  return names.map((name) => <LookSlider key={name} label={FACE_SLIDERS[name]} value={look.morphs[name] ?? face[name] ?? 0} onChange={(value) => change({ ...look, morphs: { ...look.morphs, [name]: value } }, name)} onSettle={settle} />);
}

function SkinPanel({ look, change, settle }: LookPanelProps) {
  const { body } = look;
  const { skins, eyes, hasHair } = readSpecies(body.species);
  const paint = (part: Partial<HeroRecipe["body"]>, tag: string) => change({ ...look, body: { ...body, ...part } }, tag);
  return (
    <>
      <FieldGroup title={hasHair ? "Шкіра" : "Луска"}><Swatches label={hasHair ? "Шкіра" : "Луска"} value={body.skin} colors={nameShades(skins, "Відтінок")} onChange={(skin) => paint({ skin }, "skin")} onSettle={settle} /></FieldGroup>
      <FieldGroup title="Очі"><Swatches label="Очі" value={body.eyes} colors={nameShades(eyes, "Колір очей")} onChange={(color) => paint({ eyes: color }, "eyes")} onSettle={settle} /></FieldGroup>
      <LookSlider label="Вік" value={body.build.age} ends={["Юність", "Старість"]} onChange={(age) => paint({ build: { ...body.build, age } }, "age")} onSettle={settle} />
      {hasHair ? <LookSlider label="Зморшки" value={look.morphs.old ?? 0} onChange={(old) => change({ ...look, morphs: { ...look.morphs, old } }, "old")} onSettle={settle} /> : null}
      {hasHair && !look.parts.beard ? <LookSlider label="Щетина" value={body.stubble} onChange={(stubble) => paint({ stubble }, "stubble")} onSettle={settle} /> : null}
    </>
  );
}

const listOptions = <Key extends string>(names: Readonly<Record<Key, string>>, none: string) => [{ value: null, label: none }, ...(Object.entries(names) as [Key, string][]).map(([value, label]) => ({ value, label }))];

function HairPanel({ look, change, settle }: LookPanelProps) {
  const { parts, body } = look;
  const { hasHair, hairs } = readSpecies(body.species);
  if (!hasHair) return <p className="text-sm text-slate-300">Драконороджені не мають волосся. Зачіска збережеться, якщо зміните расу.</p>;
  const isCovered = look.helmetVisible && parts.helm && fitsHelm(body.species) && readPart(parts.helm).closesHair;
  return (
    <>
      <FieldGroup title="Зачіска" note={isCovered ? "Зараз її ховає шолом." : null}><OptionGrid<Hairstyle | null> label="Зачіска" value={parts.hair} options={listOptions(HAIRSTYLES, "Без волосся")} onChange={(hair) => change({ ...look, parts: { ...parts, hair } })} /></FieldGroup>
      <FieldGroup title="Колір"><Swatches label="Колір волосся" value={body.hair} colors={nameShades(hairs, "Колір волосся")} onChange={(hair) => change({ ...look, body: { ...body, hair } }, "hair")} onSettle={settle} /></FieldGroup>
      <FieldGroup title="Борода й вуса"><OptionGrid<Beard | null> label="Борода й вуса" value={parts.beard} options={listOptions(BEARDS, "Немає")} onChange={(beard) => change({ ...look, parts: { ...parts, beard } })} /></FieldGroup>
    </>
  );
}

const SLOT_NAMES: Record<WearSlot, string> = { torso: "Верх", legs: "Ноги", feet: "Взуття", arms: "Руки", shoulders: "Плечі", cloak: "Плащ", helm: "Голова" };
const REQUIRED = new Set<WearSlot>(["torso", "legs", "feet"]);
const listSlotParts = (wanted: WearSlot) => (Object.keys(WARDROBE) as WearPart[]).filter((part) => readPart(part).slot === wanted);

function WearPanel({ look, change, settle }: LookPanelProps) {
  const { parts } = look;
  const outfit = (Object.keys(OUTFITS) as Outfit[]).find((name) => WEAR_SLOTS.every((slot) => OUTFITS[name].parts[slot] === parts[slot])) ?? null;
  const wear = (slot: WearSlot, part: WearPart | null) => change({ ...look, parts: { ...parts, [slot]: part }, ...(slot === "helm" ? { helmetVisible: true } : {}) });
  return (
    <>
      <FieldGroup title="Комплект">
        <OptionGrid<Outfit | null> label="Комплект" value={outfit} options={(Object.keys(OUTFITS) as Outfit[]).map((name) => ({ value: name, label: OUTFITS[name].name }))} onChange={(name) => name && change({ ...look, parts: { ...parts, ...OUTFITS[name].parts } })} />
      </FieldGroup>
      <DyeFields look={look} change={change} settle={settle} />
      {WEAR_SLOTS.map((slot) => (
        <FieldGroup key={slot} title={SLOT_NAMES[slot]} note={explainHidden(look, slot)}>
          <OptionGrid<WearPart | null> label={SLOT_NAMES[slot]} value={parts[slot]} options={[...(REQUIRED.has(slot) ? [] : [{ value: null, label: "Немає" }]), ...listSlotParts(slot).map((part) => ({ value: part, label: readPart(part).name }))]} onChange={(part) => wear(slot, part)} />
        </FieldGroup>
      ))}
      {parts.helm ? <SwitchRow label="Показувати головний убір" isChecked={look.helmetVisible} onChange={(helmetVisible) => change({ ...look, helmetVisible })} /> : null}
    </>
  );
}

function explainHidden({ parts, body }: HeroRecipe, slot: WearSlot): string | null {
  const torso = parts.torso ? readPart(parts.torso) : null;
  if (slot === "legs" && torso?.closesLegs) return "Під мантією цього не видно.";
  if (slot === "helm" && !fitsHelm(body.species)) return "На роги й драконячу голову убори не налазять.";
  if (slot !== "cloak" || !parts.cloak) return null;
  if (!torso?.takesCloak) return "Плаща не видно: цей верх скроєно без нього.";
  return parts.shoulders ? "Плаща не видно: заважають наплічники." : null;
}

const DYE_NAMES: Record<HeroDye, string> = { jacket: "Верх", lining: "Підкладка", cloak: "Плащ", leather: "Шкіра", trim: "Облямівка", shirt: "Сорочка", cloth: "Сукно", metal: "Метал", fur: "Хутро" };

function DyeFields({ look, change, settle }: Omit<LookPanelProps, "play">) {
  const dyes = listWornDyes(look);
  const [picked, setPicked] = useState<HeroDye>("jacket");
  const dye = dyes.includes(picked) ? picked : dyes[0];
  if (!dye) return null;
  const clear = () => change({ ...look, dyes: Object.fromEntries(Object.entries(look.dyes).filter(([name]) => name !== dye)) });
  return (
    <FieldGroup title="Кольори">
      <div role="radiogroup" aria-label="Що фарбуємо" className="flex flex-wrap gap-1">
        {dyes.map((name) => (
          <button key={name} type="button" role="radio" aria-checked={name === dye} onClick={() => setPicked(name)} className={cn("flex h-11 items-center gap-2 rounded-xl px-2.5 text-sm text-slate-300 hover:bg-white/10", name === dye && ACTIVE)}>
            <span aria-hidden className="h-4 w-4 rounded ring-1 ring-inset ring-white/20" style={{ backgroundColor: look.dyes[name] ?? NATURAL_DYES[name] }} />{DYE_NAMES[name]}
          </button>
        ))}
      </div>
      <Swatches label={`Колір: ${DYE_NAMES[dye]}`} value={look.dyes[dye] ?? null} colors={FABRICS} onChange={(color) => change({ ...look, dyes: { ...look.dyes, [dye]: color } }, `dye:${dye}`)} onSettle={settle} onClear={clear} />
    </FieldGroup>
  );
}

const POSES: readonly { value: HeroPose; label: string }[] = [{ value: "rest", label: "Спокійна" }, { value: "armed", label: "Напоготові" }, { value: "play", label: "Грає на лютні" }];
const ONLY_OFF_HAND = new Set<HeroItem>(["shield", "lute"]);
const listItems = (items: readonly HeroItem[]) => [{ value: null, label: "Нічого" }, ...items.map((value) => ({ value, label: HERO_ITEM_NAMES[value] }))];

const ACT_NAMES = { slash: "Удар", cast: "Закляття", cheer: "Радість", nod: "Кивок" } as const satisfies Partial<Record<ActName, string>>;

function MannerPanel({ look, change, play }: LookPanelProps) {
  const { slots, pose } = look;
  /// Без лютні грати ні на чому, тож постава повертається до спокійної.
  const carry = (main: HeroItem | null, off: HeroItem | null) => change({ ...look, slots: { main, off }, pose: pose === "play" && off !== "lute" ? "rest" : pose });
  const stand = (next: HeroPose) => change({ ...look, pose: next, slots: next === "play" ? { ...slots, off: "lute" } : slots });
  return (
    <>
      <FieldGroup title="Постава"><OptionGrid label="Постава" value={pose} options={POSES} onChange={stand} /></FieldGroup>
      <FieldGroup title="Подивитися в русі">
        <div className="flex flex-wrap gap-1">
          {Object.entries(ACT_NAMES).map(([act, label]) => <button key={act} type="button" onClick={() => play(act as ActName)} className="h-11 rounded-xl px-3 text-sm text-slate-200 ring-1 ring-inset ring-white/10 hover:bg-white/10">{label}</button>)}
        </div>
      </FieldGroup>
      <FieldGroup title="Права рука"><OptionGrid<HeroItem | null> label="Права рука" value={slots.main} options={listItems(HERO_ITEMS.filter((item) => !ONLY_OFF_HAND.has(item)))} onChange={(main) => carry(main, slots.off === main ? null : slots.off)} /></FieldGroup>
      <FieldGroup title="Ліва рука або спина"><OptionGrid<HeroItem | null> label="Ліва рука або спина" value={slots.off} options={listItems(HERO_ITEMS.filter((item) => item !== slots.main))} onChange={(off) => carry(slots.main, off)} /></FieldGroup>
    </>
  );
}
