"use client";

import { listOriginColors } from "@/rules/world3d/heroes/lineages";
import { Bandage, Blend, Crown, Eye, Paintbrush, PenTool, Plus, Trash2, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import type { HeroMarks, HeroRecipe } from "@/rules/world3d/appearance";
import { hasSides, MARK_PATTERNS, MOST_SCARS, SCAR_PLACES, SCAR_SHAPES, type HeroSide, type MarkPattern, type Scar, type ScarPlace, type ScarShape } from "@/rules/world3d/heroes/marks";
import { DRAGON_CRESTS, HORN_SHAPES, readSpecies } from "@/rules/world3d/heroes/species";
import { ACTIVE, SwitchField } from "../editor/panels/fields";
import type { LookPanelProps } from "./LookPanels";
import { FieldGroup, FoldGroup, LookSlider, nameShades, OptionGrid, Swatches } from "./look-fields";
import { PictureGrid } from "./picture-grid";

type FieldProps = Omit<LookPanelProps, "play">;

const PATTERN_NAMES: Record<MarkPattern, string> = { thorns: "Терня", signs: "Знаки", claws: "Кігті", mask: "Маска", chin: "Підборіддя", rays: "Промені", spirals: "Завитки", braid: "Плетиво" };
const SCAR_NAMES: Record<ScarShape, string> = { cut: "Рівний поріз", ragged: "Рваний", burn: "Опік", bite: "Укус" };
const PLACE_NAMES: Record<ScarPlace, string> = { brow: "Брова", cheek: "Щока", lip: "Губа", nose: "Ніс", jaw: "Щелепа", neck: "Шия" };
const SIDE_NAMES: Record<HeroSide, string> = { left: "Лівий бік", right: "Правий бік" };
const listNamed = <Key extends string>(names: Readonly<Record<Key, string>>) => (Object.entries(names) as [Key, string][]).map(([value, label]) => ({ value, label }));

/// Стрічка зразків, яку пише paint_marks.py: спершу узори, тоді шрами.
const SAMPLES = [...MARK_PATTERNS, ...SCAR_SHAPES] as const;
const TATTOO_INKS = nameShades(["#1c2a33", "#17171a", "#2f4a63", "#2e4a3c", "#6b2a26", "#e6dcc8"], "Чорнило");
const PAINTS = nameShades(["#a63a26", "#ddd5c4", "#2f5f86", "#1d1a19", "#c08a34"], "Фарба");

/// Без жодної мітки поля в рецепті немає — герой лишається рівно таким, як був.
function putMarks(look: HeroRecipe, part: Partial<HeroMarks>): HeroRecipe {
  const kept = Object.entries({ ...look.marks, ...part }).filter(([, mark]) => (Array.isArray(mark) ? mark.length : mark));
  return { ...look, marks: kept.length ? (Object.fromEntries(kept) as HeroMarks) : undefined };
}

type SampleProps<Name extends string> = { label: string; value: Name | null; names: Readonly<Record<Name, string>>; none?: string; onChange: (name: Name | null) => void };

function SampleGrid<Name extends (typeof SAMPLES)[number]>({ label, value, names, none, onChange }: SampleProps<Name>) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-4 gap-1.5">
      {none ? <button type="button" role="radio" aria-checked={value === null} onClick={() => onChange(null)} className={cn("grid aspect-square min-h-11 place-items-center rounded-xl text-sm text-slate-300 ring-1 ring-inset ring-white/10 hover:bg-white/10", value === null && ACTIVE)}>{none}</button> : null}
      {listNamed(names).map((sample) => (
        <button key={sample.value} type="button" role="radio" aria-checked={sample.value === value} aria-label={sample.label} title={sample.label} onClick={() => onChange(sample.value)} className={cn("aspect-square min-h-11 rounded-xl p-1 ring-1 ring-inset ring-white/10 hover:bg-white/10", sample.value === value && ACTIVE)}>
          <span aria-hidden className="block h-full w-full rounded-lg" style={{ backgroundImage: "url(/world3d/figures/head/mark-samples.webp)", backgroundSize: `${SAMPLES.length * 100}% 100%`, backgroundPositionX: `${(SAMPLES.indexOf(sample.value) / (SAMPLES.length - 1)) * 100}%` }} />
        </button>
      ))}
    </div>
  );
}

export function MarkFields({ look, change, settle }: FieldProps) {
  const { tattoo, paint, freckles = 0, moles = 0 } = look.marks ?? {};
  const mark = (part: Partial<HeroMarks>, tag?: string) => change(putMarks(look, part), tag);
  return (
    <>
      <LookSlider label="Веснянки" value={freckles} onChange={(share) => mark({ freckles: share }, "freckles")} onSettle={settle} />
      <LookSlider label="Родимки" value={moles} onChange={(share) => mark({ moles: share }, "moles")} onSettle={settle} />
      <ScarFields scars={look.marks?.scars ?? []} onChange={(scars, tag) => mark({ scars }, tag)} settle={settle} />
      <InkFields title="Татуювання" icon={PenTool} ink={tattoo} colors={TATTOO_INKS} onChange={(ink, tag) => mark({ tattoo: ink }, tag && `tattoo:${tag}`)} settle={settle} />
      <InkFields title="Бойова фарба" icon={Paintbrush} ink={paint} colors={PAINTS} onChange={(ink, tag) => mark({ paint: ink }, tag && `paint:${tag}`)} settle={settle} />
    </>
  );
}

type ScarProps = { scars: readonly Scar[]; onChange: (scars: Scar[], tag?: string) => void; settle: () => void };

function ScarFields({ scars, onChange, settle }: ScarProps) {
  const [picked, setPicked] = useState(0);
  const at = Math.min(picked, scars.length - 1), scar = scars.at(at);
  const reshape = (part: Partial<Scar>, tag?: string) => onChange(scars.map((each, index) => (index === at ? { ...each, ...part } : each)), tag);
  const add = () => {
    const place = SCAR_PLACES.find((name) => !scars.some((each) => each.place === name)) ?? "cheek";
    onChange([...scars, { shape: "cut", place, side: "left", strength: 0.7 }]);
    setPicked(scars.length);
  };
  return (
    <FoldGroup title="Шрами" icon={Bandage} value={scars.map(({ place }) => PLACE_NAMES[place]).join(", ") || "Немає"}>
      <div className="flex flex-wrap gap-1">
        {scars.length ? (
          <div role="radiogroup" aria-label="Котрий шрам" className="flex flex-wrap gap-1">
            {scars.map(({ place, side }, index) => <button key={index} type="button" role="radio" aria-checked={index === at} onClick={() => setPicked(index)} className={cn("h-11 rounded-xl px-3 text-sm text-slate-300 hover:bg-white/10", index === at && ACTIVE)}>{PLACE_NAMES[place]}<span className="sr-only">, {SIDE_NAMES[side].toLowerCase()}</span></button>)}
          </div>
        ) : null}
        {scars.length < MOST_SCARS ? <button type="button" onClick={add} className="flex h-11 items-center gap-2 rounded-xl px-3 text-sm text-slate-200 ring-1 ring-inset ring-white/10 hover:bg-white/10"><Plus className="h-4 w-4" aria-hidden />Додати шрам</button> : null}
      </div>
      {scar ? (
        <div className="space-y-2 pt-1">
          <SampleGrid label="Форма шраму" value={scar.shape} names={SCAR_NAMES} onChange={(shape) => shape && reshape({ shape })} />
          <OptionGrid label="Місце шраму" value={scar.place} options={listNamed(PLACE_NAMES)} onChange={(place) => reshape({ place })} />
          <OptionGrid label="Бік шраму" value={scar.side} options={listNamed(SIDE_NAMES)} onChange={(side) => reshape({ side })} />
          <LookSlider label="Помітність шраму" value={scar.strength} min={0.1} onChange={(strength) => reshape({ strength }, `scar:${at}`)} onSettle={settle} />
          <button type="button" onClick={() => onChange(scars.filter((_, index) => index !== at))} className="flex h-11 items-center gap-2 rounded-xl px-3 text-sm text-rose-200 ring-1 ring-inset ring-white/10 hover:bg-white/10"><Trash2 className="h-4 w-4" aria-hidden />Прибрати шрам</button>
        </div>
      ) : null}
    </FoldGroup>
  );
}

type Ink = NonNullable<HeroMarks["tattoo"]>;
type InkProps = { title: string; icon: LucideIcon; ink?: Ink; colors: ReturnType<typeof nameShades>; onChange: (ink: Ink | undefined, tag?: string) => void; settle: () => void };

function InkFields({ title, icon, ink, colors, onChange, settle }: InkProps) {
  const pick = (pattern: MarkPattern | null) => onChange(pattern ? { side: "both", color: colors[0].color, strength: 0.8, ...ink, pattern } : undefined);
  return (
    <FoldGroup title={title} icon={icon} value={ink ? PATTERN_NAMES[ink.pattern] : "Немає"}>
      <SampleGrid label={title} value={ink?.pattern ?? null} names={PATTERN_NAMES} none="Немає" onChange={pick} />
      {ink ? (
        <div className="space-y-2 pt-1">
          {ink.pattern === "spirals" ? <p className="text-xs text-slate-400">Завитки лежать на тімʼї й потилиці: під волоссям їх не видно.</p> : null}
          <Swatches label={`${title}: колір`} value={ink.color} colors={colors} onChange={(color) => onChange({ ...ink, color }, "color")} onSettle={settle} />
          {hasSides(ink.pattern) ? <OptionGrid label={`${title}: бік`} value={ink.side} options={[{ value: "both", label: "Обидва боки" }, ...listNamed(SIDE_NAMES)]} onChange={(side) => onChange({ ...ink, side })} /> : null}
          <LookSlider label={`${title}: сила`} value={ink.strength} min={0.1} onChange={(strength) => onChange({ ...ink, strength }, "strength")} onSettle={settle} />
        </div>
      ) : null}
    </FoldGroup>
  );
}

type OtherEye = NonNullable<HeroRecipe["otherEye"]>;
const EYE_OPTIONS = [{ value: null, label: "Таке саме" }, { value: "living", label: "Іншого кольору" }, { value: "clouded", label: "Більмо" }, { value: "artificial", label: "Штучне" }] as const;
const EYE_SIDES = [{ value: "left", label: "Ліве" }, { value: "right", label: "Праве" }] as const;

export function OtherEyeFields({ look, change, settle }: FieldProps) {
  const { otherEye: eye, body } = look, eyes = listOriginColors(look, "eyes");
  const start = (kind: OtherEye["kind"]) => (kind === "artificial" ? "#d8a04a" : kind === "clouded" ? body.eyes : (eyes.find((color) => color !== body.eyes) ?? eyes[0]));
  const put = (part: Partial<OtherEye>, tag?: string) => eye && change({ ...look, otherEye: { ...eye, ...part } }, tag);
  return (
    <FoldGroup title="Друге око" icon={Eye} value={EYE_OPTIONS.find(({ value }) => value === (eye?.kind ?? null))?.label}>
      <OptionGrid<OtherEye["kind"] | null> label="Друге око" value={eye?.kind ?? null} options={EYE_OPTIONS} onChange={(kind) => change({ ...look, otherEye: kind ? { side: eye?.side ?? "left", kind, color: start(kind) } : undefined })} />
      {eye ? (
        <div className="space-y-2 pt-1">
          <OptionGrid label="Котре око" value={eye.side} options={EYE_SIDES} onChange={(side) => put({ side })} />
          {eye.kind === "clouded" ? null : <Swatches label="Колір другого ока" value={eye.color} colors={nameShades([...new Set([...eyes, "#d8a04a", "#5fb7c9"])], "Колір ока")} onChange={(color) => put({ color }, "otherEye")} onSettle={settle} />}
        </div>
      ) : null}
    </FoldGroup>
  );
}

const NO_GREY = { hair: 0, temples: 0, beard: 0 };
const ACCENT_NAMES = { tips: "Кінчики", streak: "Пасмо" } as const;
const ACCENT_COLORS = nameShades(["#d8d2c6", "#b98a4a", "#8c2f24", "#2d4f6b", "#5a3a6e"], "Другий колір");

export function HairAgeFields({ look, change, settle }: FieldProps) {
  const { greying = NO_GREY, hairAccent: accent, parts } = look;
  const [isSplit, setSplit] = useState(false), isApart = isSplit || greying.temples !== greying.hair || greying.beard !== greying.hair;
  const turnGrey = (part: Partial<typeof NO_GREY>, tag: string) => {
    const next = { ...greying, ...part };
    change({ ...look, greying: next.hair || next.temples || next.beard ? next : undefined }, tag);
  };
  const separate = (isWanted: boolean) => {
    setSplit(isWanted);
    if (!isWanted) turnGrey({ temples: greying.hair, beard: greying.hair }, "grey");
  };
  return (
    <>
      <LookSlider label="Сивина" value={greying.hair} onChange={(hair) => turnGrey(isApart ? { hair } : { hair, temples: hair, beard: hair }, "grey")} onSettle={settle} />
      {greying.hair > 0 || isApart ? <SwitchField label="Скроні й борода окремо" isChecked={isApart} onChange={separate} /> : null}
      {isApart && parts.hair ? <LookSlider label="Сиві скроні" value={greying.temples} onChange={(temples) => turnGrey({ temples }, "greyTemples")} onSettle={settle} /> : null}
      {isApart && parts.beard ? <LookSlider label="Сивина в бороді" value={greying.beard} onChange={(beard) => turnGrey({ beard }, "greyBeard")} onSettle={settle} /> : null}
      {parts.hair ? (
        <FoldGroup title="Другий колір" icon={Blend} value={accent ? ACCENT_NAMES[accent.where] : "Немає"}>
          <OptionGrid<keyof typeof ACCENT_NAMES | null> label="Другий колір" value={accent?.where ?? null} options={[{ value: null, label: "Немає" }, ...listNamed(ACCENT_NAMES)]} onChange={(where) => change({ ...look, hairAccent: where ? { side: "left", color: ACCENT_COLORS[0].color, ...accent, where } : undefined })} />
          {accent ? <Swatches label="Другий колір волосся" value={accent.color} colors={ACCENT_COLORS} onChange={(color) => change({ ...look, hairAccent: { ...accent, color } }, "accent")} onSettle={settle} /> : null}
          {accent?.where === "streak" ? <OptionGrid label="Де пасмо" value={accent.side} options={listNamed(SIDE_NAMES)} onChange={(side) => change({ ...look, hairAccent: { ...accent, side } })} /> : null}
        </FoldGroup>
      ) : null}
    </>
  );
}

type HornShape = (typeof HORN_SHAPES)[number];
const HORN_NAMES: Record<HornShape, string> = { curled: "Закручені", ram: "Баранячі", spear: "Прямі", bull: "Бичачі", short: "Короткі" };
const HORN_COLORS = nameShades(["#d9caa8", "#8a7558", "#4a3b30", "#1f1a19", "#7d2f27"], "Колір рогів");

type DragonCrest = (typeof DRAGON_CRESTS)[number];
const CREST_NAMES: Record<DragonCrest, string> = { swept: "Роги назад", ram: "Баранячі роги", blades: "Роги-клинки", frill: "Віяла з шипами", mane: "Грива", plates: "Щитки без рогів" };

export function CrestFields({ look, change }: Pick<FieldProps, "look" | "change">) {
  return (
    <FieldGroup title="Роги й гребінь" icon={Crown}>
      <OptionGrid<DragonCrest> label="Роги й гребінь" value={look.crest ?? "swept"} options={listNamed(CREST_NAMES)} onChange={(crest) => change({ ...look, crest })} />
    </FieldGroup>
  );
}

export function HornFields({ look, change, settle }: FieldProps) {
  const { horns } = look, { features } = readSpecies(look.body.species);
  return (
    <FieldGroup title="Роги" icon={Crown} note={horns && look.parts.helm ? "На роги головні убори не налазять." : null}>
      <PictureGrid<HornShape | null> set="horns" look={look} label="Роги" value={horns?.shape ?? null} options={[{ value: null, label: features.includes("tiefling-horns") ? "Звичайні" : "Немає" }, ...listNamed(HORN_NAMES)]} onChange={(shape) => change({ ...look, horns: shape ? { ...horns, shape } : undefined })} />
      {horns ? (
        <div className="space-y-2 pt-1">
          <Swatches label="Колір рогів" value={horns.color ?? null} colors={HORN_COLORS} onChange={(color) => change({ ...look, horns: { ...horns, color } }, "horns")} onSettle={settle} onClear={() => change({ ...look, horns: { ...horns, color: undefined } })} />
          <OptionGrid<HeroSide | null> label="Зламаний ріг" value={horns.broken ?? null} options={[{ value: null, label: "Обидва цілі" }, { value: "left", label: "Лівий зламаний" }, { value: "right", label: "Правий зламаний" }]} onChange={(broken) => change({ ...look, horns: { ...horns, broken: broken ?? undefined } })} />
        </div>
      ) : null}
    </FieldGroup>
  );
}
