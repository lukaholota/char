"use client";

import { Clock, Star } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { isPropModel, PROP_CATEGORIES, WORLD_PROPS, type PropModel } from "@/rules/world3d/props";
import { drawPropPicture } from "../prop-picture";
import { ACTIVE, IconButton, SearchField } from "./fields";
import { useEditor } from "./use-editor";

const MODELS = Object.keys(WORLD_PROPS) as PropModel[];
const RECENT_LIMIT = 12;
/// На телефоні полиця гортається вбік двома рядами: масштаб і колір лишаються поруч, а не під півсотнею предметів.
const SHELF = "-mx-3 grid auto-cols-[5rem] grid-flow-col grid-rows-2 gap-1 overflow-x-auto overscroll-x-contain px-3 [@container(min-width:40rem)]:mx-0 [@container(min-width:40rem)]:grid-flow-row [@container(min-width:40rem)]:grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] [@container(min-width:40rem)]:grid-rows-none [@container(min-width:40rem)]:overflow-visible [@container(min-width:40rem)]:px-0";
type Shelf = "all" | "favourite" | "recent" | keyof typeof PROP_CATEGORIES;

function readModels(key: string): PropModel[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(saved) ? saved.filter((model): model is PropModel => typeof model === "string" && isPropModel(model)) : [];
  } catch {
    return [];
  }
}
function saveModels(key: string, models: readonly PropModel[]) {
  try {
    localStorage.setItem(key, JSON.stringify(models));
  } catch {
    /// Без сховища список живе до закриття вкладки.
  }
}

/// Назву шукають українською чи англійською: «стіл» і «table» ведуть до одного.
export function findProps(wanted: string, models: readonly PropModel[] = MODELS): PropModel[] {
  const words = wanted.toLocaleLowerCase("uk").split(/\s+/).filter(Boolean);
  return models.filter((model) => {
    const spec = WORLD_PROPS[model];
    const text = `${spec.name} ${model} ${PROP_CATEGORIES[spec.category]} ${spec.alsoIn ? PROP_CATEGORIES[spec.alsoIn] : ""}`.toLocaleLowerCase("uk");
    return words.every((word) => text.includes(word));
  });
}

export function PropLibrary({ chosen, onChoose, models = MODELS }: { chosen: readonly PropModel[]; onChoose: (model: PropModel) => void; models?: readonly PropModel[] }) {
  const { myUserId } = useEditor().session.context.readView();
  const recentKey = `world3d:recent-props:${myUserId}`, favouriteKey = `world3d:favourite-props:${myUserId}`;
  const [wanted, setWanted] = useState("");
  const [shelf, setShelf] = useState<Shelf>("all");
  const [favourites, setFavourites] = useState(() => readModels(favouriteKey));
  const [recent, setRecent] = useState(() => readModels(recentKey));
  const isWhole = models === MODELS;
  const shown = useMemo(() => {
    const found = findProps(wanted, models);
    if (wanted || shelf === "all" || !isWhole) return found;
    if (shelf === "favourite" || shelf === "recent") return (shelf === "favourite" ? favourites : recent).filter((model) => models.includes(model));
    return found.filter((model) => WORLD_PROPS[model].category === shelf || WORLD_PROPS[model].alsoIn === shelf);
  }, [wanted, shelf, models, isWhole, favourites, recent]);
  const choose = (model: PropModel) => {
    const next = [model, ...recent.filter((known) => known !== model)].slice(0, RECENT_LIMIT);
    setRecent(next);
    saveModels(recentKey, next);
    onChoose(model);
  };
  const favourite = chosen.length === 1 ? chosen[0] : null;
  const toggleFavourite = (model: PropModel) => {
    const next = favourites.includes(model) ? favourites.filter((known) => known !== model) : [...favourites, model];
    setFavourites(next);
    saveModels(favouriteKey, next);
  };
  return (
    <div className="space-y-2">
      <SearchField label="Знайти предмет" value={wanted} onChange={setWanted} />
      {isWhole && !wanted ? (
        <div role="radiogroup" aria-label="Полиця" className="-mx-3 flex gap-1 overflow-x-auto px-3 [scrollbar-width:none]">
          <IconButton icon={Star} label="Улюблені" isOn={shelf === "favourite"} onClick={() => setShelf(shelf === "favourite" ? "all" : "favourite")} />
          <IconButton icon={Clock} label="Нещодавні" isOn={shelf === "recent"} onClick={() => setShelf(shelf === "recent" ? "all" : "recent")} />
          {([["all", "Усі"], ...Object.entries(PROP_CATEGORIES)] as [Shelf, string][]).map(([id, name]) => (
            <button key={id} type="button" role="radio" aria-checked={shelf === id} onClick={() => setShelf(id)} className={cn("h-11 shrink-0 rounded-xl px-3 text-sm text-slate-300 hover:bg-white/10", shelf === id && ACTIVE)}>{name}</button>
          ))}
        </div>
      ) : null}
      {shown.length ? (
        <ul className={SHELF}>
          {shown.map((model) => <li key={model}><PropButton model={model} isChosen={chosen.includes(model)} onChoose={choose} /></li>)}
        </ul>
      ) : <p className="py-2 text-sm text-slate-400">{shelf === "favourite" ? "Виберіть предмет і натисніть «До улюблених»." : shelf === "recent" ? "Тут зʼявляться предмети, які ви ставили." : "Нічого не знайдено. Спробуйте інше слово."}</p>}
      {favourite && isWhole ? (
        <button type="button" onClick={() => toggleFavourite(favourite)} className="flex min-h-11 w-full items-center gap-2 rounded-xl px-1 text-left text-sm text-slate-300 hover:text-white">
          <Star className={cn("h-4 w-4 shrink-0", favourites.includes(favourite) && "fill-current text-gold-200")} aria-hidden />
          <span className="min-w-0 truncate">{favourites.includes(favourite) ? "Прибрати з улюблених" : "До улюблених"}: {WORLD_PROPS[favourite].name}</span>
        </button>
      ) : null}
    </div>
  );
}

function PropButton({ model, isChosen, onChoose }: { model: PropModel; isChosen: boolean; onChoose: (model: PropModel) => void }) {
  return (
    <button type="button" aria-pressed={isChosen} onClick={() => onChoose(model)} title={WORLD_PROPS[model].name} className={cn("flex w-full flex-col items-center rounded-xl p-1 text-xs text-slate-300 hover:bg-white/10", isChosen && ACTIVE)}>
      <PropPicture model={model} />
      <span className="line-clamp-2 min-h-8 w-full text-center leading-4 [overflow-wrap:anywhere]">{WORLD_PROPS[model].name}</span>
    </button>
  );
}

/// Малюнок рахується лише для того, що справді видно: півсотні моделей одразу зупинили б вкладку.
function PropPicture({ model }: { model: PropModel }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [picture, setPicture] = useState<string | null>(null);
  useEffect(() => {
    let isWanted = true;
    const draw = () => void drawPropPicture(model).then((url) => isWanted && setPicture(url), () => undefined);
    const watcher = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      watcher.disconnect();
      draw();
    });
    watcher.observe(ref.current!);
    return () => {
      isWanted = false;
      watcher.disconnect();
    };
  }, [model]);
  return (
    <span ref={ref} aria-hidden className="block h-14 w-14">
      {/* eslint-disable-next-line @next/next/no-img-element -- data: URL, оптимізувати нічого */}
      {picture ? <img src={picture} alt="" width={56} height={56} draggable={false} className="h-full w-full object-contain" /> : null}
    </span>
  );
}
