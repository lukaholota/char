"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronLeft } from "lucide-react";
import { useModeRouter } from "@/components/no-ai/NoAiModeProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useModalBackButton } from "@/hooks/useModalBackButton";
import { createWorldFromFlatSceneAction, describeFlatSceneAction, openGameSceneAction } from "@/lib/actions/game-sessions";
import { captureGameEvent } from "@/lib/monitoring/game-analytics";
import { cn } from "@/lib/utils";
import { ASPECT, findMapSize, MAP_WIDTH_FEET } from "@/rules/world3d/flat-scene/map-size";
import { PLACE_GROUNDS, PLACE_LIMITS, PLACE_LOOKS, PLACE_MATERIALS } from "@/rules/world3d/flat-scene/places";
import { FLAT_PLACES, type FlatChoice, type FlatPlace } from "@/rules/world3d/flat-scene/scene";
import { MM_PER_FOOT, toMm } from "@/rules/world3d/units";
import type { FlatSceneFacts, FlatSceneWorld } from "@/server/db/game-world-from-scene";
import { SwitchRow } from "./MapToolbar";
import { useBusyAction } from "./use-busy-action";

const PLACE_NAMES: Record<FlatPlace, string> = { dungeon: "Підземелля", cave: "Печера", building: "Будівля", outdoors: "Надворі" };
const MATERIAL_NAMES: Record<(typeof PLACE_MATERIALS)[number], string> = { ashlar: "Тесаний камінь", fieldstone: "Дикий камінь", brick: "Цегла", plaster: "Тиньк", timber: "Брус", rock: "Скеля" };
const GROUND_NAMES: Record<(typeof PLACE_GROUNDS)[number], string> = { cobble: "Бруківка", earth: "Земля", gravel: "Гравій", sand: "Пісок", grass: "Трава", snow: "Сніг", rock: "Скеля" };

type FeetRange = { min: number; max: number };
const toFeetRange = ({ min, max }: FeetRange): FeetRange => ({ min: Math.ceil((min / MM_PER_FOOT) * 2) / 2, max: Math.floor((max / MM_PER_FOOT) * 2) / 2 });
const HEIGHT_FEET = toFeetRange(PLACE_LIMITS.height);
const THICKNESS_FEET = toFeetRange(PLACE_LIMITS.thickness);

type FlatSceneToWorldProps = { sessionId: number; sceneId: number; onBack?: () => void; onDone: () => void; onCreatingChange?: (isCreating: boolean) => void; onSceneOpened?: () => void };
type Facts = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; facts: FlatSceneFacts };

const SLOW_MS = 15_000;

/// Доки сцена створюється, вікно не закрити. Тож «Назад» забирає власний запис історії, і він одразу стає знову, а запис вікна й сторінка лишаються.
function useBackHeld(isHolding: boolean) {
  const [isArmed, setIsArmed] = useState(true);
  useModalBackButton(isHolding && isArmed, () => setIsArmed(false));
  useEffect(() => {
    if (!isArmed) setIsArmed(true);
  }, [isArmed]);
}

function useIsSlow(isRunning: boolean): boolean {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    if (!isRunning) return;
    const timer = setTimeout(() => setIsSlow(true), SLOW_MS);
    return () => {
      clearTimeout(timer);
      setIsSlow(false);
    };
  }, [isRunning]);
  return isSlow;
}

/// Екран змінився — читач з екрана починає з його заголовка.
const focusHeading = (heading: HTMLHeadingElement | null) => heading?.focus();

export function FlatSceneToWorld({ sessionId, sceneId, onBack, onDone, onCreatingChange, onSceneOpened }: FlatSceneToWorldProps) {
  const router = useModeRouter();
  const [state, setState] = useState<Facts>({ status: "loading" });
  const [created, setCreated] = useState<FlatSceneWorld | null>(null);
  const requestRef = useRef({ id: "", choice: "" });
  const { isBusy, run } = useBusyAction(() => router.refresh());
  const [isCreating, setIsCreating] = useState(false);
  useBackHeld(isCreating);
  const isSlow = useIsSlow(isCreating);
  useEffect(() => {
    let isStale = false;
    describeFlatSceneAction(sessionId, sceneId)
      .then((result) => !isStale && setState(result.ok ? { status: "ready", facts: result.value } : { status: "error", message: result.error }))
      .catch(() => !isStale && setState({ status: "error", message: "Не вдалося прочитати сцену. Закрийте вікно й спробуйте ще раз" }));
    return () => void (isStale = true);
  }, [sessionId, sceneId]);

  /// Повтор того самого вибору — той самий запит, тож другої сцени не буде; інший вибір — нова сцена.
  const findRequestId = (choice: string) => {
    if (requestRef.current.choice !== choice) requestRef.current = { id: crypto.randomUUID(), choice };
    return requestRef.current.id;
  };
  const create = async (choice: FlatChoice) => {
    setIsCreating(true);
    onCreatingChange?.(true);
    await run(async () => {
      const result = await createWorldFromFlatSceneAction(sessionId, sceneId, { requestId: findRequestId(JSON.stringify(choice)), choice });
      if (!result.ok) return result;
      setCreated(result.value);
      captureGameEvent("game_scene_created", { source: "flat_scene" });
      return result;
    });
    onCreatingChange?.(false);
    setIsCreating(false);
  };
  const openWorld = (worldSceneId: number) =>
    run(() => openGameSceneAction(sessionId, worldSceneId), () => {
      router.refresh();
      onDone();
      onSceneOpened?.();
    });

  if (created && state.status === "ready") return <CreatedWorld {...created} imageUrl={state.facts.imageUrl} isBusy={isBusy} onOpen={() => void openWorld(created.id)} onClose={onDone} />;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1 pr-10">
        {onBack ? (
          <Button type="button" variant="ghost" onClick={onBack} disabled={isBusy} className="-ml-2 h-11 gap-1 px-2 text-slate-300">
            <ChevronLeft className="h-4 w-4" aria-hidden />
            Назад
          </Button>
        ) : null}
        <h3 ref={focusHeading} tabIndex={-1} className="font-rpg-display text-lg text-slate-100 outline-none">3D із цієї сцени</h3>
      </div>
      {state.status === "loading" ? <p role="status" className="text-sm text-slate-400">Читаємо сцену…</p> : null}
      {state.status === "error" ? <p role="alert" className="text-sm text-rose-200">{state.message}</p> : null}
      {state.status === "ready" ? <WorldChoiceForm facts={state.facts} isBusy={isBusy} isSlow={isSlow} onCreate={(choice) => void create(choice)} /> : null}
    </div>
  );
}

const writeFeet = (feet: number) => feet.toLocaleString("uk-UA", { maximumFractionDigits: 1, useGrouping: false });
const pickLook = (place: FlatPlace) => {
  const { height, thickness, material, ground } = PLACE_LOOKS[place];
  return { height: writeFeet(height / MM_PER_FOOT), thickness: writeFeet(thickness / MM_PER_FOOT), material, ground };
};

function readFeet(text: string, { min, max }: FeetRange): number | null {
  const feet = text.trim() ? Number(text.trim().replace(",", ".")) : NaN;
  return feet >= min && feet <= max ? feet : null;
}

function WorldChoiceForm({ facts, isBusy, isSlow, onCreate }: { facts: FlatSceneFacts; isBusy: boolean; isSlow: boolean; onCreate: (choice: FlatChoice) => void }) {
  const [place, setPlace] = useState(facts.place);
  const [look, setLook] = useState(() => pickLook(facts.place));
  const [width, setWidth] = useState("");
  const [depth, setDepth] = useState("");
  const [hasCeiling, setHasCeiling] = useState(!facts.isDaylit);
  const [hasTorches, setHasTorches] = useState(!facts.isDaylit && !facts.hasLamps);
  const [imageAspect, setImageAspect] = useState<number | null>(null);
  const [isImageBroken, setIsImageBroken] = useState(false);

  const height = readFeet(look.height, HEIGHT_FEET);
  const thickness = readFeet(look.thickness, THICKNESS_FEET);
  const isGridUnfit = facts.gridWidthFeet !== null && imageAspect !== null && !findMapSize(null, facts.gridWidthFeet, imageAspect);
  const needsWidth = facts.gridWidthFeet === null || isGridUnfit;
  const widthFeet = needsWidth ? readFeet(width, MAP_WIDTH_FEET) : facts.gridWidthFeet;
  const depthFeet = readFeet(depth, MAP_WIDTH_FEET);
  const aspect = imageAspect ?? (isImageBroken && widthFeet !== null && depthFeet !== null ? widthFeet / depthFeet : null);
  const size = aspect !== null && widthFeet !== null ? findMapSize(null, widthFeet, aspect) : null;
  const choosePlace = (next: FlatPlace) => {
    setPlace(next);
    setLook(pickLook(next));
  };
  const submit = () => {
    if (aspect === null || height === null || thickness === null || !size) return;
    onCreate({ place, height: toMm(height), thickness: toMm(thickness), material: look.material, ground: look.ground, widthFeet: needsWidth ? widthFeet : null, aspect, shownTo: "seen", hasCeiling, hasTorches });
  };

  return (
    <form onSubmit={(event) => { event.preventDefault(); submit(); }} className="space-y-4">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- пропорцію мапи знає лише сама картинка */}
        <img
          src={facts.imageUrl}
          alt=""
          className="h-20 w-28 shrink-0 rounded-md bg-white/5 object-contain"
          onLoad={({ currentTarget }) => setImageAspect(currentTarget.naturalWidth / currentTarget.naturalHeight)}
          onError={() => setIsImageBroken(true)}
        />
        <p className="min-w-0 text-sm text-slate-300">
          {size ? <span className="block text-slate-100">{describeSize(size)}</span> : null}
          Стіни, двері, вікна, світло й предмети стануть новою 3D-сценою. Ця сцена не зміниться.
        </p>
      </div>
      {isImageBroken ? <p role="alert" className="text-sm text-rose-200">Мапа не завантажилась. Перевірте звʼязок і відкрийте цей екран ще раз або вкажіть розмір мапи самі.</p> : null}
      {needsWidth ? <FeetInput label="Ширина мапи, футів" value={width} range={MAP_WIDTH_FEET} hint={isGridUnfit ? "За сіткою сцени мапа завелика або замала для 3D." : "У сцени немає сітки, за якою це можна порахувати."} onChange={setWidth} /> : null}
      {isImageBroken ? <FeetInput label="Глибина мапи, футів" value={depth} range={MAP_WIDTH_FEET} hint="Від верхнього краю картинки до нижнього." onChange={setDepth} /> : null}
      {widthFeet !== null && aspect !== null && !size ? <p role="alert" className="text-sm text-rose-200">{explainUnfit(widthFeet, aspect)}</p> : null}
      <ChoiceButtons legend="Що це за місце" options={FLAT_PLACES} names={PLACE_NAMES} value={place} onChange={choosePlace} className="grid-cols-2 sm:grid-cols-4" />
      {place === "outdoors" ? null : (
        <div>
          <SwitchRow label="Стеля" isChecked={hasCeiling} onChange={setHasCeiling} />
          <SwitchRow label="Смолоскипи в кімнатах без світла" isChecked={hasTorches} onChange={setHasTorches} />
        </div>
      )}
      <details className="group rounded-xl border border-white/10">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm text-slate-200 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Стіни й земля</span>
            {height === null || thickness === null ? <span className="block text-rose-200">Перевірте висоту й товщину</span> : (
              <span className="block text-slate-300">{`${MATERIAL_NAMES[look.material]}, ${look.height} фт заввишки; під ногами ${GROUND_NAMES[look.ground].toLowerCase()}`}</span>
            )}
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 group-open:rotate-180" aria-hidden />
        </summary>
        <div className="grid gap-3 px-3 pb-3 sm:grid-cols-2">
          <FeetInput label="Висота стін, футів" value={look.height} range={HEIGHT_FEET} onChange={(text) => setLook({ ...look, height: text })} />
          <FeetInput label="Товщина стін, футів" value={look.thickness} range={THICKNESS_FEET} onChange={(text) => setLook({ ...look, thickness: text })} />
          <NamedSelect label="Матеріал стін" options={PLACE_MATERIALS} names={MATERIAL_NAMES} value={look.material} onChange={(material) => setLook({ ...look, material })} />
          <NamedSelect label="Земля" options={PLACE_GROUNDS} names={GROUND_NAMES} value={look.ground} onChange={(ground) => setLook({ ...look, ground })} />
        </div>
      </details>
      <FormFooter>
        <div role="status">
          {isSlow ? <p className="text-sm text-slate-200">Ще створюємо: велика мапа потребує більше часу. Сторінку можна закрити, сцена зʼявиться у списку сцен.</p> : null}
        </div>
        <Button type="submit" disabled={isBusy || !size || height === null || thickness === null} className="h-12 w-full text-base">
          {isBusy ? "Створюємо…" : aspect === null && !isImageBroken ? "Завантажуємо мапу…" : "Створити 3D-сцену"}
        </Button>
      </FormFooter>
    </form>
  );
}

const explainUnfit = (widthFeet: number, aspect: number) =>
  aspect < ASPECT.min || aspect > ASPECT.max
    ? "Один бік мапи понад удесятеро довший за другий: такої сцени 3D не вміщує."
    : `За такої ширини глибина вийде ${Math.round(widthFeet / aspect)} футів, а 3D вміщує від ${MAP_WIDTH_FEET.min} до ${MAP_WIDTH_FEET.max}.`;
const describeSize = ({ width, depth }: { width: number; depth: number }) => `${Math.round(width / MM_PER_FOOT)} × ${Math.round(depth / MM_PER_FOOT)} футів`;

function FeetInput({ label, value, range, hint, onChange }: { label: string; value: string; range: FeetRange; hint?: string; onChange: (text: string) => void }) {
  const isWrong = value.trim() !== "" && readFeet(value, range) === null;
  return (
    <label className="grid content-start gap-1 text-sm text-slate-200">
      {label}
      <Input type="text" inputMode="decimal" autoComplete="off" value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={isWrong} className="h-12 text-base" />
      {isWrong ? <span role="alert" className="text-rose-200">{`Від ${writeFeet(range.min)} до ${writeFeet(range.max)} футів.`}</span> : hint ? <span className="text-slate-300">{hint}</span> : null}
    </label>
  );
}

type NamedChoice<Name extends string> = { options: readonly Name[]; names: Record<Name, string>; value: Name; onChange: (name: Name) => void };

function ChoiceButtons<Name extends string>({ legend, options, names, value, onChange, className }: NamedChoice<Name> & { legend: string; className: string }) {
  return (
    <fieldset>
      <legend className="pb-2 text-sm font-semibold text-slate-200">{legend}</legend>
      <div className={cn("grid gap-2", className)}>
        {options.map((option) => (
          <Button key={option} type="button" variant="outline" aria-pressed={option === value} onClick={() => onChange(option)} className={cn("h-12 px-2 text-base", option === value && "border-amber-300 bg-amber-300/10")}>
            {names[option]}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

function NamedSelect<Name extends string>({ label, options, names, value, onChange }: NamedChoice<Name> & { label: string }) {
  return (
    <div className="grid content-start gap-1 text-sm text-slate-200">
      <span aria-hidden>{label}</span>
      <Select value={value} onValueChange={(next) => onChange(next as Name)}>
        <SelectTrigger aria-label={label} className="h-12 text-base">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => <SelectItem key={option} value={option}>{names[option]}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

/// Вміст вікна прокручується, а головна дія завжди на видноті. Відʼємні відступи накривають поля самого вікна.
const FormFooter = ({ children }: { children: ReactNode }) => <div className="sticky -bottom-6 z-10 -mx-6 -mb-6 space-y-2 border-t border-white/10 bg-slate-950 px-6 py-3">{children}</div>;

function SummaryList({ title, rows }: { title: string; rows: string[] }) {
  const headingId = useId();
  if (!rows.length) return null;
  return (
    <section aria-labelledby={headingId} className="space-y-2 rounded-lg border border-arcane-300/40 bg-arcane-500/10 p-3">
      <h4 id={headingId} className="text-sm font-semibold text-slate-200">{title}</h4>
      <ul className="list-disc space-y-1 pl-5 text-sm text-slate-200">
        {rows.map((text) => <li key={text}>{text}</li>)}
      </ul>
    </section>
  );
}

/// Номер двору видно одразу на мапі: у редакторі згори всі стелі однакові.
function CeilingMap({ imageUrl, ceilings }: { imageUrl: string } & Pick<FlatSceneWorld, "ceilings">) {
  const [isBroken, setIsBroken] = useState(false);
  if (isBroken) return null;
  return (
    <figure className="space-y-1">
      <div className="relative mx-auto w-fit max-w-full">
        {/* eslint-disable-next-line @next/next/no-img-element -- та сама картинка, яку вже завантажила форма */}
        <img src={imageUrl} alt="Мапа з номерами кімнат" onError={() => setIsBroken(true)} className="block max-h-[50dvh] max-w-full rounded-md" />
        {ceilings.map(({ x, y }, index) => (
          <span key={index} aria-hidden style={{ left: `${x * 100}%`, top: `${y * 100}%` }} className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-slate-950/85 px-1.5 text-xs font-semibold tabular-nums text-slate-50 ring-1 ring-white/50">{index + 1}</span>
        ))}
      </div>
      <figcaption className="text-sm text-slate-300">Номери ті самі, що в назвах стель.</figcaption>
    </figure>
  );
}

/// Порожній рядок — на мапі нічого не стояло.
function describeThings({ models, volumes, flats }: FlatSceneWorld["things"]): string {
  const kinds = ([[models, "моделями"], [volumes, "обʼємними картинками"], [flats, "пласкими картинками"]] as const).filter(([count]) => count);
  return kinds.length ? `Перенесено предметів: ${models + volumes + flats}. Стали ${kinds.map(([count, name]) => `${name} — ${count}`).join(", ")}.` : "";
}

function CreatedWorld({ ceilings, things, todos, leftovers, imageUrl, isBusy, onOpen, onClose }: Omit<FlatSceneWorld, "id"> & { imageUrl: string; isBusy: boolean; onOpen: () => void; onClose: () => void }) {
  const movedThings = describeThings(things);
  return (
    <div className="space-y-4">
      <div role="status" className="space-y-1">
        <h3 ref={focusHeading} tabIndex={-1} className="font-rpg-display text-lg text-slate-100 outline-none">3D-сцену створено</h3>
        <p className="text-sm text-slate-300">Гравці її ще не бачать: покажете, коли буде готова.</p>
        {movedThings ? <p className="text-sm text-slate-300">{movedThings}</p> : null}
        {ceilings.length ? <p className="text-sm text-slate-300">{`Стеля над ${ceilings.length} ${ceilings.length % 10 === 1 && ceilings.length % 100 !== 11 ? "кімнатою" : "кімнатами"}. Де насправді двір, запамʼятайте номер і приберіть її в редакторі: у списку сцени це «Стеля: кімната …».`}</p> : null}
      </div>
      {ceilings.length > 1 ? <CeilingMap imageUrl={imageUrl} ceilings={ceilings} /> : null}
      <SummaryList title="Варто доробити в редакторі" rows={todos} />
      <SummaryList title="Не перейшло в 3D" rows={leftovers} />
      <FormFooter>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button type="button" onClick={onOpen} disabled={isBusy} className="h-12 text-base">{isBusy ? "Відкриваємо…" : "Відкрити 3D"}</Button>
          <Button type="button" variant="ghost" onClick={onClose} disabled={isBusy} className="h-12 text-base text-slate-300">Пізніше</Button>
        </div>
      </FormFooter>
    </div>
  );
}
