"use client";

import { ListPlus } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { ContentImage, useIsArtHidden } from "@/components/no-ai/ContentImage";
import type { HeroRecipe } from "@/rules/world3d/appearance";
import { findHeadBase } from "@/rules/world3d/heroes/head-bases";
import type { HeroOrigin } from "@/rules/world3d/heroes/lineages";
import { findPicture } from "@/rules/world3d/heroes/pictures";
import { findSpecies, type SheetLook } from "@/rules/world3d/heroes/recipe-from-sheet";
import { readSpecies } from "@/rules/world3d/heroes/species";
import { changeSpecies } from "@/rules/world3d/workshop/look-categories";
import { changesLook, dropTwins, findEdition, findPickedOrigin, listFamily, searchRaces, splitLineages, type LineageGroup, type LookEdition, type LookRace, type LookRaces, type RaceHit } from "@/rules/world3d/workshop/pick-race";
import { SearchField } from "../editor/panels/fields";
import { FieldGroup, FoldGroup, OptionGrid } from "./look-fields";
import { cropSheet, PictureCard } from "./picture-grid";

type Props = { look: HeroRecipe; races: LookRaces; sheet: SheetLook; change: (look: HeroRecipe) => void };

const YEARS: Record<LookEdition, string> = { RULES_2014: "2014", RULES_2024: "2024" };
const OTHER: Record<LookEdition, LookEdition> = { RULES_2014: "RULES_2024", RULES_2024: "RULES_2014" };

/// Ті самі раси, підраси й назви, що під час створення персонажа.
export function RacePicker({ look, races, sheet, change }: Props) {
  const picked = useMemo(() => findPickedOrigin(look, sheet, races), [look, sheet, races]);
  const [edition, setEdition] = useState<LookEdition>(() => findEdition(races, picked?.race ?? sheet.race) ?? "RULES_2014");
  const [query, setQuery] = useState("");
  const { rootRef, noteClicked, keepInPlace } = useClickedInPlace(`${edition} ${query}`);
  const pick = (origin: HeroOrigin) => {
    const species = findSpecies(origin.race, origin.lineage);
    if (species) keepInPlace(() => change(changeSpecies(look, species, origin)));
  };
  const shelf = { look, picked, sheet, pick };
  return (
    <div ref={rootRef} onClickCapture={noteClicked} className="space-y-3">
      <SheetNote look={look} races={races} sheet={sheet} />
      <SearchField label="Пошук раси чи підраси" value={query} onChange={setQuery} />
      <OptionGrid label="Редакція правил" value={edition} options={(["RULES_2014", "RULES_2024"] as const).map((value) => ({ value, label: YEARS[value] }))} onChange={setEdition} />
      {query.trim() ? <Found races={races} edition={edition} query={query} {...shelf} /> : (
        <>
          <Shelf title={`PHB ${YEARS[edition]}`} hits={listPlain(races[edition], true)} {...shelf} />
          <Shelf title="Інші джерела" hits={listPlain(races[edition], false)} {...shelf} />
        </>
      )}
    </div>
  );
}

/// Інша раса має іншу висоту списку підрас, а натиснута кнопка мусить лишитися під пальцем чи курсором.
function useClickedInPlace(listKey: string) {
  const rootRef = useRef<HTMLDivElement>(null);
  const clicked = useRef<Element | null>(null);
  const noteClicked = ({ target }: MouseEvent) => void (clicked.current = (target as Element).closest("button"));
  useLayoutEffect(() => void dropSpacers(rootRef.current), [listKey]);
  const keepInPlace = (change: () => void) => {
    const root = rootRef.current, button = clicked.current, panel = root?.closest("#look-panel");
    if (!root || !button || !panel) return change();
    const top = button.getBoundingClientRect().top;
    flushSync(change);
    dropSpacers(root);
    const scroll = panel.scrollTop + button.getBoundingClientRect().top - top;
    const end = root.getBoundingClientRect().bottom - panel.getBoundingClientRect().top + panel.scrollTop + parseFloat(getComputedStyle(panel).paddingBottom || "0");
    /// shortcut: бракує прокрутки — порожнє поле живе до наступного вибору, пошуку чи редакції; прибирати під час гортання, якщо заважатиме.
    root.style.paddingTop = `${Math.max(0, -scroll)}px`;
    root.style.paddingBottom = `${Math.max(0, scroll + panel.clientHeight - end)}px`;
    panel.scrollTop = scroll;
  };
  return { rootRef, noteClicked, keepInPlace };
}

function dropSpacers(root: HTMLElement | null) {
  if (root) root.style.paddingTop = root.style.paddingBottom = "";
}

type ShelfHit = RaceHit & { family?: readonly LookRace[] };

const listPlain = (races: readonly LookRace[], isCore: boolean): ShelfHit[] => dropTwins(races).filter((race) => race.isCore === isCore).map((race) => ({ race, lineage: null, family: listFamily(races, race) }));

function SheetNote({ look, races, sheet }: Omit<Props, "change">) {
  const edition = findEdition(races, sheet.race);
  const race = edition && races[edition].find(({ code }) => code === sheet.race);
  if (!race || findSpecies(race.code, sheet.lineage)) return null;
  return <p className="text-sm text-slate-300">В аркуші раса «{race.name}». 3D-тіла для неї ще немає, тож зараз показано тіло «{readSpecies(look.body.species).name}».</p>;
}

type ShelfProps = Pick<Props, "look" | "sheet"> & { picked: HeroOrigin | null; pick: (origin: HeroOrigin) => void };

function Found({ races, edition, query, ...shelf }: ShelfProps & { races: LookRaces; edition: LookEdition; query: string }) {
  const here = searchRaces(races[edition], query);
  if (here.length > 0) return <Shelf title="Знайдено" hits={here} {...shelf} />;
  const elsewhere = searchRaces(races[OTHER[edition]], query);
  if (elsewhere.length > 0) return <Shelf title={`Знайдено лише в ${YEARS[OTHER[edition]]}`} hits={elsewhere} {...shelf} />;
  return <p role="status" className="text-sm text-slate-400">Нічого не знайдено.</p>;
}

function Shelf({ title, hits, look, picked, sheet, pick }: ShelfProps & { title: string; hits: readonly ShelfHit[] }) {
  if (hits.length === 0) return null;
  return (
    <FieldGroup title={title}>
      <div role="radiogroup" aria-label={title} className="grid grid-flow-dense grid-cols-3 gap-1.5">
        {hits.map(({ race, lineage, family = [race] }) => {
          const isPicked = family.some(({ code }) => code === picked?.race) && (!lineage || picked?.lineage === lineage.code);
          const fromSheet = family.find(({ code }) => code === sheet.race);
          const origin = lineage ? { race: race.code, lineage: lineage.code } : { race: (fromSheet ?? race).code, lineage: fromSheet ? sheet.lineage ?? null : null };
          return [
            <RaceCard key={`${race.code} ${lineage?.code ?? ""}`} race={race} label={lineage?.name ?? race.name} code={lineage?.code ?? (isPicked ? picked?.lineage : null) ?? null} look={look} isPicked={isPicked} onPick={() => !isPicked && pick(origin)} />,
            isPicked && picked && !lineage && family.some(({ lineages }) => lineages.length > 0) ? <LineageFields key={`${race.code} lineages`} family={family} picked={picked} sheet={sheet} pick={pick} /> : null,
          ];
        })}
      </div>
    </FieldGroup>
  );
}

function RaceCard({ race, label, code, look, isPicked, onPick }: { race: LookRace; label: string; code: string | null; look: HeroRecipe; isPicked: boolean; onPick: () => void }) {
  const species = findSpecies(race.code, code);
  const picture = species && findPicture(look.body.femininity > 0.5 ? "species-woman" : "species-man", species, { species, femininity: look.body.femininity, head: findHeadBase(look) });
  const isArtHidden = useIsArtHidden(race.picture);
  return (
    <PictureCard label={label} note={species ? null : "3D-тіла ще немає"} isPicked={isPicked} isDisabled={!species} onPick={onPick} style={picture ? cropSheet(picture) : undefined}>
      {!picture && race.picture && !isArtHidden ? <ContentImage src={race.picture} alt="" width={160} height={160} className="h-full w-full object-cover object-top" /> : null}
    </PictureCard>
  );
}

function LineageFields({ family, picked, sheet, pick }: Pick<ShelfProps, "sheet" | "pick"> & { family: readonly LookRace[]; picked: HeroOrigin }) {
  const { shown, folded } = splitLineages(family, { race: sheet.race, lineage: sheet.lineage ?? null });
  const lineage = picked.lineage ?? null;
  const foldedPick = folded.find(({ race }) => race.code === picked.race)?.lineages.find(({ code }) => code === lineage)?.name;
  const show = ({ race, group, lineages, canSkip }: LineageGroup) => (
    <FieldGroup key={`${race.code} ${group}`} title={`${race.name}: ${group.toLowerCase()}`}>
      <OptionGrid<string | null>
        label={group} value={race.code === picked.race ? lineage : ""}
        options={[...(canSkip ? [{ value: null, label: "Стандарт" }] : []), ...lineages.map(({ code, name, color }) => ({ value: code, label: name, color }))]}
        onChange={(code) => pick({ race: race.code, lineage: code })}
      />
    </FieldGroup>
  );
  return (
    <div className="col-span-full space-y-3 py-1.5">
      {shown.map(show)}
      {folded.length > 0 ? <FoldGroup title="Детальніше" icon={ListPlus} value={foldedPick}>{folded.map(show)}</FoldGroup> : null}
      {lineage && !changesLook(picked) ? <p className="text-sm text-slate-400">Цей вибір 3D-вигляду не змінює.</p> : null}
    </div>
  );
}
