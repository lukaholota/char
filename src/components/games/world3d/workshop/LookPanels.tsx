"use client";

import { Axe, BowArrow, Brain, Brush, Cat, Columns2, Crosshair, Drama, Ear, Eye, Footprints, Guitar, Hammer, Hand, HardHat, Hourglass, Layers, Meh, Music, Palette, PersonStanding, Ruler, Scissors, Shield, Shirt, Slice, Smile, Sword, Swords, Users, Wand, WandSparkles, Wind, type LucideIcon } from "lucide-react";
import { useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { fitsBoots, fitsHelm, isClashing, listFaceShares, HEIGHT_RANGE_CM, NATURAL_DYES, type HeroDye, type HeroRecipe } from "@/rules/world3d/appearance";
import { HERO_ITEMS, type HeroItem, type HeroPose } from "@/rules/world3d/heroes/items";
import { CAT_COATS, CAT_EYES, isCat } from "@/rules/world3d/heroes/cats";
import { findFace, findHeadBase, findOwnHead, listFaceNames, FACE_PAIRS, moveSlider, readHeadName, readRange, readSliderValue, type HeadBase } from "@/rules/world3d/heroes/head-bases";
import { PLAIN_BUILD, findExtremes } from "@/rules/world3d/hero-build";
import { listOriginColors } from "@/rules/world3d/heroes/lineages";
import { findPicture } from "@/rules/world3d/heroes/pictures";
import type { SheetLook } from "@/rules/world3d/heroes/recipe-from-sheet";
import { BUILD_RANGES, FACE_RANGES, FACE_SLIDERS, findBackCover, growsHair, hasSteedBody, readSpecies, type FaceSlider as FaceSliderName, type HeroSpecies } from "@/rules/world3d/heroes/species";
import { BEARDS, HAIRSTYLES, HERO_ITEM_NAMES, OUTFITS, readPart, WARDROBE, WEAR_SLOTS, type Beard, type Hairstyle, type Outfit, type WearPart, type WearSlot } from "@/rules/world3d/heroes/wardrobe";
import { EMOTES, type EmoteId } from "@/rules/world3d/emotes";
import { FABRICS, FACE_GROUPS, listWornDyes, readAgeYears, setAge, type LookCategory } from "@/rules/world3d/workshop/look-categories";
import type { LookRaces } from "@/rules/world3d/workshop/pick-race";
import { SwitchRow } from "../../MapToolbar";
import { EmoteFigure } from "../emotes/EmoteFigure";
import { ACTIVE } from "../editor/panels/fields";
import type { ActName } from "../motion/hero-motion";
import { CatFields } from "./cat-fields";
import { FieldGroup, FoldGroup, LookSlider, nameShades, OptionGrid, Sections, Swatches } from "./look-fields";
import { CrestFields, HairAgeFields, HornFields, MarkFields, OtherEyeFields } from "./mark-fields";
import { PictureCards, PictureGrid } from "./picture-grid";
import { RacePicker } from "./race-picker";

export type LookPanelProps = { look: HeroRecipe; change: (look: HeroRecipe, tag?: string) => void; settle: () => void; play: (act: ActName) => void };
type TabProps = LookPanelProps & { races: LookRaces; sheet: SheetLook };

export const LOOK_PANELS: Record<LookCategory, (props: TabProps) => ReactNode> = { anatomy: AnatomyPanel, figure: FigurePanel, head: HeadPanel, skin: SkinPanel, hair: HairPanel, wear: WearPanel, manner: MannerPanel };

function AnatomyPanel({ look, races, sheet, change, settle }: TabProps) {
  const { species } = look.body;
  const ownHead = findOwnHead(species), { hasHair, features } = readSpecies(species);
  const hasCrest = features.includes("dragon-head");
  const picker = <RacePicker look={look} races={races} sheet={sheet} change={change} />;
  const hasHead = isCat(species) || !!ownHead || hasHair || hasCrest;
  const head = (
    <>
      {isCat(species) ? <CatFields look={look} change={change} settle={settle} /> : null}
      {ownHead ? <HeadBaseFields look={look} bases={[ownHead, "human"]} change={change} /> : null}
      {hasHair ? <HornFields look={look} change={change} settle={settle} /> : null}
      {hasCrest ? <CrestFields look={look} change={change} /> : null}
    </>
  );
  const headSection = isCat(species) ? { label: "Порода й морда", icon: Cat } : { label: hasHair || hasCrest ? "Голова й роги" : "Будова голови", icon: Brain };
  return <Sections label="Частини раси" sections={[{ value: "race", label: "Раса", icon: Users, content: picker }, ...(hasHead ? [{ value: "head", ...headSection, content: head }] : [])]} />;
}

function HeadBaseFields({ look, bases, change }: Pick<LookPanelProps, "look" | "change"> & { bases: readonly HeadBase[] }) {
  return (
    <FieldGroup title="Будова голови">
      <PictureCards label="Будова голови" value={findHeadBase(look)} onChange={(head) => change({ ...look, head })} options={bases.map((base) => ({ value: base, label: readHeadName(base), picture: findPicture("face", findFace({ ...look, head: base }), { species: look.body.species, femininity: look.body.femininity, head: base }) }))} />
    </FieldGroup>
  );
}

function FigurePanel({ look, change, settle }: LookPanelProps) {
  const { body } = look;
  const { hasHair } = readSpecies(body.species);
  /// Луска й давніше збережене гладке обличчя молодше не стають: нижче повзунок був би мертвий.
  const youngest = hasHair ? 0 : 0.5;
  const age = Math.max(youngest, body.build.age);
  const shape = (part: Partial<HeroRecipe["body"]>, tag: string) => change({ ...look, body: { ...body, ...part } }, tag);
  const slide = (name: "muscle" | "weight" | "proportions" | "bust") => ({ range: BUILD_RANGES[name], usual: PLAIN_BUILD[name], value: body.build[name] ?? PLAIN_BUILD[name], onChange: (value: number) => shape({ build: { ...body.build, [name]: value } }, name), onSettle: settle });
  const usualHeight = readSpecies(body.species).heightCm.usual;
  return (
    <>
      <LookSlider label="Будова" value={body.femininity} ends={["Чоловіча", "Жіноча"]} onChange={(femininity) => shape({ femininity }, "femininity")} onSettle={settle} />
      <SpanSlider label="Зріст" value={body.heightCm} usual={usualHeight} range={[HEIGHT_RANGE_CM.low, HEIGHT_RANGE_CM.high]} text={`${body.heightCm} см`} onChange={(heightCm) => shape({ heightCm: Math.round(heightCm) }, "height")} onSettle={settle} />
      <LookSlider label="Вік" value={age} text={`на вигляд ${readAgeYears(age)}`} min={youngest} ends={["Юність", "Старість"]} onChange={(next) => change(setAge(look, next), "age")} onSettle={settle} />
      {hasHair ? <SpanSlider label="Зморшки" value={Math.max(0, listFaceShares(look).old ?? 0) + (look.morphs.old === undefined && (look.styling || look.aging) ? findExtremes(body.build).ancient : 0)} usual={1} range={FACE_RANGES.old} onChange={(old) => change({ ...look, morphs: { ...look.morphs, old } }, "old")} onSettle={settle} /> : null}
      <SpanSlider label="Мʼязи" {...slide("muscle")} />
      <SpanSlider label="Вага" {...slide("weight")} />
      <SpanSlider label="Стрункість постави" {...slide("proportions")} />
      {body.femininity > 0 ? <SpanSlider label="Груди" {...slide("bust")} /> : null}
      <LookSlider label="Сідниці" value={body.build.butt ?? PLAIN_BUILD.butt} onChange={(butt) => shape({ build: { ...body.build, butt } }, "butt")} onSettle={settle} />
    </>
  );
}

function HeadPanel({ look, change, settle }: LookPanelProps) {
  const { body } = look;
  const { hasHair, features } = readSpecies(body.species), eyes = look.cat && isCat(body.species) ? CAT_EYES : listOriginColors(look, "eyes");
  const eyeColor = <FieldGroup title="Колір очей" icon={Eye}><Swatches label="Колір очей" value={body.eyes} colors={nameShades(eyes, "Колір очей")} onChange={(color) => change({ ...look, body: { ...body, eyes: color } }, "eyes")} onSettle={settle} /></FieldGroup>;
  if (!hasHair) return <>{eyeColor}<p className="text-sm text-slate-400">{isCat(body.species) ? "Морду й вуха вибирають у «Расі → Порода й морда», колір шерсті — у «Шкірі»." : features.includes("dragon-head") ? "Роги й гребінь вибирають у «Расі → Голова й роги», колір луски — у «Шкірі»." : "Голова цієї раси поки одна для всіх. Її колір — у «Шкірі»."}</p></>;
  const faces = <PictureGrid set="face" look={look} label="Обличчя" value={findFace(look)} options={Object.entries(listFaceNames(findHeadBase(look))).map(([value, label]) => ({ value, label }))} onChange={(face) => change({ ...look, face })} />;
  const eyeFields = (
    <>
      {eyeColor}
      <div><OtherEyeFields look={look} change={change} settle={settle} /></div>
    </>
  );
  const shape = <div>{FACE_GROUPS.map(({ title, sliders }) => <FoldGroup key={title} title={title} icon={FACE_ICONS[title]}><FaceSliders names={sliders} look={look} change={change} settle={settle} /></FoldGroup>)}</div>;
  return <Sections label="Частини обличчя" sections={[{ value: "face", label: "Обличчя", icon: Smile, content: faces }, { value: "eyes", label: "Очі", icon: Eye, content: eyeFields }, { value: "shape", label: "Риси", icon: Ruler, content: shape }]} />;
}

const FACE_ICONS: Readonly<Record<string, LucideIcon>> = { "Щелепа й вилиці": Meh, "Ніс": Slice, "Очі й брови": Eye, "Рот": Smile, "Вуха": Ear };

function FaceSliders({ names, look, change, settle }: Omit<LookPanelProps, "play"> & { names: readonly FaceSliderName[] }) {
  const head = findHeadBase(look);
  return names.map((name) => <FaceSlider key={`${head}-${name}`} label={FACE_PAIRS[name]?.label ?? FACE_SLIDERS[name]} ends={FACE_PAIRS[name]?.ends} usual={0} range={readRange(head, name)} value={readSliderValue(look, name)} onChange={(value) => change({ ...look, morphs: moveSlider(look.morphs, name, value) }, name)} onSettle={settle} />);
}

/// Збережене понад межу голови лишається досяжним: шкала розтягується до нього й не стискається під пальцем.
function FaceSlider({ range: [min, limit], value, ...rest }: ComponentProps<typeof SpanSlider>) {
  const [widest] = useState(Math.max(limit, value));
  return <SpanSlider {...rest} value={value} range={[min, Math.max(widest, value)]} />;
}

/// Відсотки — місце на шкалі: звичайне завжди посередині, а 0% і 100% — гротескні крайнощі, хоч які далекі вони від середини.
function SpanSlider({ range: [min, max], usual, value, text, onChange, ...rest }: Pick<ComponentProps<typeof LookSlider>, "label" | "value" | "text" | "ends" | "onChange" | "onSettle"> & { range: readonly [number, number]; usual: number }) {
  const at = value < usual ? 0.5 * ((value - min) / (usual - min)) : 0.5 + 0.5 * ((value - usual) / (max - usual || 1));
  const readValue = (place: number) => (place < 0.5 ? min + (usual - min) * place * 2 : usual + (max - usual) * (place - 0.5) * 2);
  return <LookSlider {...rest} value={at} step={0.005} text={text ?? `${Math.round(at * 100)}%`} onChange={(place) => onChange(readValue(place))} />;
}

function SkinPanel({ look, change, settle }: LookPanelProps) {
  const { body } = look;
  const { hasHair, pelt } = readSpecies(body.species), skins = look.cat && isCat(body.species) ? CAT_COATS : listOriginColors(look, "skins");
  const title = hasHair ? "Колір шкіри" : !pelt ? "Колір луски" : pelt.feathers ? "Колір пірʼя" : "Колір шерсті";
  return (
    <>
      <FieldGroup title={title} icon={Palette}><Swatches label={title} value={body.skin} colors={nameShades(skins, "Відтінок")} onChange={(skin) => change({ ...look, body: { ...body, skin } }, "skin")} onSettle={settle} /></FieldGroup>
      {hasHair ? <MarkFields look={look} change={change} settle={settle} /> : null}
    </>
  );
}

const listOptions = <Key extends string>(names: Readonly<Record<Key, string>>, none: string) => [{ value: null, label: none }, ...(Object.entries(names) as [Key, string][]).map(([value, label]) => ({ value, label }))];

function HairPanel({ look, change, settle }: LookPanelProps) {
  const { parts, body } = look;
  const hairs = listOriginColors(look, "hairs");
  if (!growsHair(body.species)) return <p className="text-sm text-slate-300">Ця раса не має зачіски. Вибрана раніше збережеться, якщо зміните расу.</p>;
  const isCovered = look.helmetVisible && parts.helm && fitsHelm(look) && readPart(parts.helm).closesHair;
  const hairColor = <FieldGroup title="Колір волосся" icon={Palette}><Swatches label="Колір волосся" value={body.hair} colors={nameShades(hairs, "Колір волосся")} onChange={(hair) => change({ ...look, body: { ...body, hair } }, "hair")} onSettle={settle} /></FieldGroup>;
  const style = (
    <>
      {hairColor}
      <FieldGroup title="Зачіска" icon={Scissors} note={isCovered ? "Зараз її ховає шолом." : null}><PictureGrid<Hairstyle | null> set="hair" look={look} label="Зачіска" value={parts.hair} options={listOptions(HAIRSTYLES, "Без волосся")} onChange={(hair) => change({ ...look, parts: { ...parts, hair } })} /></FieldGroup>
    </>
  );
  const beard = (
    <>
      <PictureGrid<Beard | null> set="beard" look={look} label="Борода й вуса" value={parts.beard} options={listOptions(BEARDS, "Немає")} onChange={(next) => change({ ...look, parts: { ...parts, beard: next } })} />
      {parts.beard ? null : <LookSlider label="Щетина" value={body.stubble} onChange={(stubble) => change({ ...look, body: { ...body, stubble } }, "stubble")} onSettle={settle} />}
    </>
  );
  const age = <HairAgeFields look={look} change={change} settle={settle} />;
  return <Sections label="Частини волосся" sections={[{ value: "style", label: "Зачіска", icon: Scissors, content: style }, { value: "beard", label: "Борода", icon: Brush, content: beard }, { value: "age", label: "Сивина", icon: Hourglass, content: age }]} />;
}

const SLOT_NAMES: Record<WearSlot, string> = { torso: "Верх", legs: "Ноги", feet: "Взуття", arms: "Руки", shoulders: "Плечі", cloak: "Плащ", helm: "Головний убір" };
const SLOT_ICONS: Record<WearSlot, LucideIcon> = { torso: Shirt, legs: Columns2, feet: Footprints, arms: Hand, shoulders: Shield, cloak: Wind, helm: HardHat };
const REQUIRED = new Set<WearSlot>(["torso", "legs", "feet"]);
const listSlotParts = (wanted: WearSlot) => (Object.keys(WARDROBE) as WearPart[]).filter((part) => readPart(part).slot === wanted);

function WearPanel({ look, change, settle }: LookPanelProps) {
  const { parts } = look;
  const outfit = (Object.keys(OUTFITS) as Outfit[]).find((name) => WEAR_SLOTS.every((slot) => OUTFITS[name].parts[slot] === parts[slot])) ?? null;
  const wear = (slot: WearSlot, part: WearPart | null) => change({ ...look, parts: { ...parts, [slot]: part }, ...(slot === "helm" ? { helmetVisible: true } : {}) });
  const outfits = <PictureGrid<Outfit | null> set="outfit" look={look} label="Комплект" value={outfit} options={(Object.keys(OUTFITS) as Outfit[]).map((name) => ({ value: name, label: OUTFITS[name].name }))} onChange={(name) => name && change({ ...look, parts: { ...parts, ...OUTFITS[name].parts } })} />;
  const pieces = (
    <>
      <div>
        {WEAR_SLOTS.map((slot) => {
          const worn = parts[slot], note = explainHidden(look, slot);
          return (
            <FoldGroup key={slot} title={SLOT_NAMES[slot]} icon={SLOT_ICONS[slot]} value={worn ? readPart(worn).name : "Немає"}>
              <OptionGrid<WearPart | null> label={SLOT_NAMES[slot]} value={parts[slot]} options={[...(REQUIRED.has(slot) ? [] : [{ value: null, label: "Немає" }]), ...listSlotParts(slot).map((part) => ({ value: part, label: readPart(part).name }))]} onChange={(part) => wear(slot, part)} />
              {note ? <p className="text-sm text-slate-400">{note}</p> : null}
            </FoldGroup>
          );
        })}
      </div>
      {parts.helm ? <SwitchRow label="Показувати головний убір" isChecked={look.helmetVisible} onChange={(helmetVisible) => change({ ...look, helmetVisible })} /> : null}
    </>
  );
  const colors = <DyeFields look={look} change={change} settle={settle} />;
  return <Sections label="Частини одягу" sections={[{ value: "outfit", label: "Комплект", icon: Shirt, content: outfits }, { value: "pieces", label: "Речі", icon: Layers, content: pieces }, { value: "colors", label: "Кольори", icon: Palette, content: colors }]} />;
}

function nameBackCover(species: HeroSpecies): string | null {
  const cover = findBackCover(species);
  return cover && (cover.endsWith("-shell") ? "заважає панцир" : "заважають крила");
}

function explainHidden(look: HeroRecipe, slot: WearSlot): string | null {
  const { parts, body } = look;
  const torso = parts.torso ? readPart(parts.torso) : null;
  if (isClashing(parts, slot)) return "Цього не видно: не сідає разом із вибраним верхом.";
  if (slot === "legs" && hasSteedBody(body.species)) return "Штанів не видно: нижче пояса в кентавра кінське тіло.";
  if (slot === "legs" && torso?.closesLegs) return "Під мантією цього не видно.";
  if (slot === "helm" && !fitsHelm(look)) return "Убору не видно: він не налазить через роги, голову чи інші риси цієї раси.";
  if (slot === "helm" && parts.helm === "circlet" && parts.hair === "bangs") return "Обруч ховається під чубчиком: виберіть іншу зачіску.";
  if (slot === "feet" && !fitsBoots(body.species)) return "Взуття не видно: на ступні цієї раси воно не налазить.";
  if (slot !== "cloak" || !parts.cloak) return null;
  if (hasSteedBody(body.species)) return "Плаща не видно: заважає кінська спина.";
  const cover = nameBackCover(body.species);
  if (cover) return `Плаща не видно: ${cover}.`;
  if (!torso?.takesCloak) return "Плаща не видно: цей верх скроєно без нього.";
  return parts.shoulders && !isClashing(parts, "shoulders") ? "Плаща не видно: заважають наплічники." : null;
}

const DYE_NAMES: Record<HeroDye, string> = { jacket: "Верх", lining: "Підкладка", cloak: "Плащ", leather: "Шкіра", trim: "Облямівка", shirt: "Сорочка", cloth: "Сукно", metal: "Метал", fur: "Хутро", satin: "Атлас" };

function DyeFields({ look, change, settle }: Omit<LookPanelProps, "play">) {
  const dyes = listWornDyes(look);
  const [picked, setPicked] = useState<HeroDye>("jacket");
  const dye = dyes.includes(picked) ? picked : dyes[0];
  if (!dye) return <p className="text-sm text-slate-400">Цей одяг не фарбується.</p>;
  const clear = () => change({ ...look, dyes: Object.fromEntries(Object.entries(look.dyes).filter(([name]) => name !== dye)) });
  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label="Що фарбуємо" className="flex flex-wrap gap-1">
        {dyes.map((name) => (
          <button key={name} type="button" role="radio" aria-checked={name === dye} onClick={() => setPicked(name)} className={cn("flex h-11 items-center gap-2 rounded-xl px-2.5 text-sm text-slate-300 hover:bg-white/10", name === dye && ACTIVE)}>
            <span aria-hidden className="h-4 w-4 rounded ring-1 ring-inset ring-white/20" style={{ backgroundColor: look.dyes[name] ?? NATURAL_DYES[name] }} />{DYE_NAMES[name]}
          </button>
        ))}
      </div>
      <Swatches label={`Колір: ${DYE_NAMES[dye]}`} value={look.dyes[dye] ?? null} colors={FABRICS} onChange={(color) => change({ ...look, dyes: { ...look.dyes, [dye]: color } }, `dye:${dye}`)} onSettle={settle} onClear={clear} />
    </div>
  );
}

const POSES: readonly { value: HeroPose; label: string; icon: LucideIcon }[] = [{ value: "rest", label: "Спокійна", icon: PersonStanding }, { value: "armed", label: "Напоготові", icon: Swords }, { value: "play", label: "Грає на лютні", icon: Music }];
const ONLY_OFF_HAND = new Set<HeroItem>(["shield", "lute"]);
const ITEM_ICONS: Partial<Record<HeroItem, LucideIcon>> = { rapier: Sword, sword: Sword, dagger: Slice, axe: Axe, hammer: Hammer, mace: Hammer, greatsword: Sword, staff: Wand, bow: BowArrow, crossbow: Crosshair, shield: Shield, lute: Guitar };
const listItems = (items: readonly HeroItem[]) => [{ value: null, label: "Нічого" }, ...items.map((value) => ({ value, label: HERO_ITEM_NAMES[value], icon: ITEM_ICONS[value] }))];

const SHOWN_ACTS: readonly { act: ActName; name: string; emote?: EmoteId; icon?: LucideIcon }[] = [{ act: "slash", name: "Удар", icon: Swords }, { act: "cast", name: "Закляття", icon: WandSparkles }, ...EMOTES.map(({ id, name }) => ({ act: id, name, emote: id }))];

function MannerPanel({ look, change, play }: LookPanelProps) {
  const { slots, pose } = look;
  /// Без лютні грати ні на чому, тож постава повертається до спокійної.
  const carry = (main: HeroItem | null, off: HeroItem | null) => change({ ...look, slots: { main, off }, pose: pose === "play" && off !== "lute" ? "rest" : pose });
  const stand = (next: HeroPose) => change({ ...look, pose: next, slots: next === "play" ? { ...slots, off: "lute" } : slots });
  const stance = <OptionGrid label="Постава" value={pose} options={POSES} onChange={stand} />;
  const acts = (
    <FieldGroup title="Подивитися в русі">
      <div className="grid grid-cols-4 gap-1.5">
        {SHOWN_ACTS.map(({ act, name, emote, icon: Icon }) => (
          <button key={act} type="button" onClick={() => play(act)} className="flex min-w-0 flex-col items-center gap-1 rounded-xl p-1 text-xs text-slate-200 ring-1 ring-inset ring-white/10 hover:bg-white/10">
            <span aria-hidden className="grid h-12 w-12 place-items-center">{emote ? <EmoteFigure id={emote} /> : Icon ? <Icon className="h-7 w-7" /> : null}</span>
            {name}
          </button>
        ))}
      </div>
    </FieldGroup>
  );
  const hands = (
    <>
      <FieldGroup title="Права рука" icon={Hand} note={nameBackCover(look.body.species) && `На спині немає місця: ${nameBackCover(look.body.species)}. Велику зброю, щит і лютню видно лише в руках.`}><OptionGrid<HeroItem | null> label="Права рука" value={slots.main} options={listItems(HERO_ITEMS.filter((item) => !ONLY_OFF_HAND.has(item)))} onChange={(main) => carry(main, slots.off === main ? null : slots.off)} /></FieldGroup>
      <FieldGroup title="Ліва рука або спина" icon={Shield}><OptionGrid<HeroItem | null> label="Ліва рука або спина" value={slots.off} options={listItems(HERO_ITEMS.filter((item) => item !== slots.main))} onChange={(off) => carry(slots.main, off)} /></FieldGroup>
    </>
  );
  return <Sections label="Частини пози" sections={[{ value: "stance", label: "Постава", icon: PersonStanding, content: stance }, { value: "acts", label: "Емоції", icon: Drama, content: acts }, { value: "hands", label: "У руках", icon: Sword, content: hands }]} />;
}
