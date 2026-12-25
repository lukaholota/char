"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Dices, LocateFixed, LogOut, Maximize2, Minimize2, PackagePlus, Settings2, Users, Video, Volume2, type LucideIcon } from "lucide-react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { useDiceUIStore } from "@/lib/stores/diceUIStore";
import { cn } from "@/lib/utils";
import { formatFeet } from "@/rules/world3d/units";
import type { GameSessionView } from "@/server/db/game-sessions";
import { AddMapCreaturesDialog } from "../AddMapCreaturesDialog";
import { SwitchRow, ToolPanel, Segmented } from "../MapToolbar";
import { QuickNpcDialog } from "../QuickNpcDialog";
import { readQuickMove, saveQuickMove, saveWorldQuality, type WorldQuality } from "../world-client";
import { listWorldPeople } from "./actors/people";
import { centreInFreeArea } from "./actors/label-walls";
import { LootPlacing } from "./loot/LootPlacing";
import { useRovingFocus } from "./roving-focus";
import { CAMERA_MODES, type CameraMode, type WorldHudStore } from "./session/world-hud-store";
import { toRef } from "./session/world-hands";
import type { WorldSession } from "./session/world-session";
import { SoundPanel } from "./sound/SoundPanel";

type Props = {
  view: GameSessionView; session: WorldSession; hud: WorldHudStore; quality: WorldQuality; onQuality: (quality: WorldQuality) => void;
  isFullscreen: boolean; onFullscreen: (isOpen: boolean) => void; onExit: () => void;
  /// Телефон боком, світ у вікні: заввишки лише чотири кнопки, тож рейка лягає двома рядками самих значків.
  isTight: boolean;
};
type Panel = "camera" | "party" | "settings" | "sound";

const RAIL = "absolute right-2 top-2 flex max-h-[calc(100%-1rem)] w-12 flex-col gap-0.5 rounded-2xl bg-slate-950/85 p-0.5 shadow-xl shadow-black/50 ring-1 ring-white/10 [@container(min-width:40rem)]:w-[4.75rem]";
const RAIL_SCROLL = "flex min-h-0 flex-col gap-0.5 scroll-py-12 overflow-y-auto overscroll-contain [scrollbar-width:none]";
/// Унизу смуга під стрілкою зовсім порожня: значок крізь неї не читається.
const FADES = {
  both: "[mask-image:linear-gradient(to_bottom,transparent,black_2rem,black_calc(100%-3rem),transparent_calc(100%-1.25rem))]",
  up: "[mask-image:linear-gradient(to_bottom,transparent,black_2rem)]",
  down: "[mask-image:linear-gradient(to_bottom,black_calc(100%-3rem),transparent_calc(100%-1.25rem))]",
};
const ICONS_RAIL = "group/rail !w-12";
/// Кнопка з підписом разом із проміжком; решта рейки — висота поверху, риска й поля. Літери більші за звичні вмістяться гірше, тоді рейка гортається.
const LABELLED_BUTTON_PX = 50;
const LABELLED_REST_PX = 50;
const TIGHT_RAIL = "group/rail absolute right-2 top-2 flex flex-col gap-0.5 rounded-2xl bg-slate-950/85 p-0.5 shadow-xl shadow-black/50 ring-1 ring-white/10";
const TIGHT_ROW = "flex items-center justify-end gap-0.5";
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-arcane-300";
const CAMERA_LABELS: Record<CameraMode, [string, string]> = {
  free: ["Вільно", "Камера стоїть там, де ви її лишили"],
  follow: ["Слідувати", "Їде за героєм, доки ви не візьметесь за неї самі"],
  level: ["Закріпити поверх", "Показує лише вибраний рівень"],
  top: ["Огляд зверху", "Як на звичайній мапі"],
  eyes: ["Очима героя", "Те, що видно з його місця"],
};

export function WorldRail({ view, session, hud, quality, onQuality, isFullscreen, onFullscreen, onExit, isTight }: Props) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [isShort, setIsShort] = useState(false);
  const cameraMode = useStore(hud, (state) => state.cameraMode);
  const openDice = useDiceUIStore((state) => state.open);
  const toggle = (next: Panel) => setPanel(panel === next ? null : next);
  const goToHero = () => {
    const key = session.hands.findMover()?.key;
    if (key) session.navigator.goToActor(key);
    if (key) centreInFreeArea(session.context);
    session.wake();
  };
  const stepLevel = (direction: 1 | -1) => {
    session.navigator.stepLevel(direction);
    session.wake();
  };
  const rail = useRovingFocus();
  const exit = <RailButton icon={LogOut} label="Вийти" onClick={onExit} />;
  /// Хто закрив панель із клавіатури, повертається до її кнопки, а не на початок сторінки.
  const close = () => {
    const { activeElement } = document;
    if (activeElement?.closest("[data-rail-panel]") && activeElement.matches(":focus-visible")) rail.focusStop();
    setPanel(null);
  };
  return (
    <>
      <div {...rail.props} data-hud role="toolbar" aria-label="Керування світом" aria-orientation={isTight ? "horizontal" : "vertical"} data-icons={isTight || isShort || undefined} className={isTight ? TIGHT_RAIL : cn(RAIL, isShort && ICONS_RAIL)}>
        <RailScroll isTight={isTight} onShort={setIsShort}>
          <div className={isTight ? TIGHT_ROW : "contents"}>
            <RailButton icon={LocateFixed} label="До героя" onClick={goToHero} />
            <RailButton icon={Video} label="Камера" onClick={() => toggle("camera")} isOn={panel === "camera" || cameraMode !== "free"} />
            <RailButton icon={ArrowUp} label="Вище" onClick={() => stepLevel(1)} />
            <LevelMark hud={hud} />
            <RailButton icon={ArrowDown} label="Нижче" onClick={() => stepLevel(-1)} />
          </div>
          {isTight ? null : <span aria-hidden className="mx-2 my-0.5 h-px shrink-0 bg-white/10" />}
          <div className={isTight ? TIGHT_ROW : "contents"}>
            {isFullscreen ? <RailButton icon={Dices} label="Кубики" onClick={openDice} /> : null}
            {view.myRole === "GM" ? <RailButton icon={Users} label="Загін" onClick={() => toggle("party")} isOn={panel === "party"} /> : null}
            <RailButton icon={Settings2} label="Вигляд" onClick={() => toggle("settings")} isOn={panel === "settings"} />
            <RailButton icon={Volume2} label="Звук" onClick={() => toggle("sound")} isOn={panel === "sound"} />
            <RailButton icon={isFullscreen ? Minimize2 : Maximize2} label={isFullscreen ? "Згорнути" : "Весь екран"} onClick={() => onFullscreen(!isFullscreen)} />
            {isTight ? exit : null}
          </div>
        </RailScroll>
        {isTight ? null : exit}
      </div>
      {panel ? (
        <div data-hud data-rail-panel className={cn("absolute right-16 z-10 w-[min(20rem,calc(100%-4.75rem))] overflow-y-auto overscroll-contain rounded-2xl bg-slate-950/90 [@container(min-width:40rem)]:right-[5.75rem]", isShort && "!right-16", isTight && "!right-[15.5rem]", isFullscreen ? "top-[calc(var(--world-strip,0px)+0.5rem)] max-h-[calc(100%-var(--world-strip,0px)-1rem)] [@media(max-height:30rem)]:top-2 [@media(max-height:30rem)]:max-h-[calc(100%-1rem)]" : "top-2 max-h-[calc(100%-1rem)]")}>
          {panel === "camera" ? <CameraPanel session={session} hud={hud} mode={cameraMode} onClose={close} /> : null}
          {panel === "party" ? <PartyPanel view={view} session={session} hud={hud} onClose={close} /> : null}
          {panel === "settings" ? <SettingsPanel quality={quality} onQuality={onQuality} onClose={close} /> : null}
          {panel === "sound" ? <SoundPanel onClose={close} /> : null}
        </div>
      ) : null}
    </>
  );
}

/// «Вийти» стоїть під прокруткою й видне завжди; решта на низькому екрані гортається, а край тане й має стрілку там, де є ще кнопки.
function RailScroll({ isTight, onShort, children }: { isTight: boolean; onShort: (isShort: boolean) => void; children: ReactNode }) {
  const scroll = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState<keyof typeof FADES | null>(null);
  const measure = () => {
    if (!scroll.current) return;
    const { scrollTop, scrollHeight, clientHeight } = scroll.current;
    const [isUp, isDown] = [scrollTop > 1, scrollTop < scrollHeight - clientHeight - 1];
    setFade(isUp && isDown ? "both" : isUp ? "up" : isDown ? "down" : null);
  };
  /// До першого кадру, щоб рейка не звужувалась на очах.
  useLayoutEffect(() => {
    const rail = scroll.current!.closest("[role=toolbar]")!;
    const room = rail.parentElement!;
    const compare = () => onShort(room.clientHeight < rail.querySelectorAll("button").length * LABELLED_BUTTON_PX + LABELLED_REST_PX);
    compare();
    const observer = new ResizeObserver(compare);
    observer.observe(room);
    return () => observer.disconnect();
  }, [onShort]);
  useEffect(() => {
    if (isTight) return;
    const observer = new ResizeObserver(measure);
    for (const part of [scroll.current!, ...scroll.current!.children]) observer.observe(part);
    return () => observer.disconnect();
  }, [isTight]);
  const hasMore = fade === "down" || fade === "both";
  return (
    <div className={isTight ? "contents" : "relative flex min-h-0 flex-col"}>
      <div ref={scroll} onScroll={measure} className={isTight ? "contents" : cn(RAIL_SCROLL, fade && FADES[fade])}>{children}</div>
      {hasMore ? <ChevronDown data-more aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 mx-auto h-5 w-5 text-slate-100" /> : null}
    </div>
  );
}

/// Менше округлюється до нуля, а «−0 фт» спантеличує.
const HALF_FOOT_MM = 152.4;

/// Висота, на яку дивиться камера: без неї «Вище» й «Нижче» натискають наосліп.
function LevelMark({ hud }: { hud: WorldHudStore }) {
  const levelMm = useStore(hud, (state) => state.levelMm);
  const label = `${levelMm < -HALF_FOOT_MM ? "−" : ""}${formatFeet(Math.abs(levelMm))}`;
  return <p title="Висота поверху" className="shrink-0 text-center text-xs tabular-nums leading-5 text-slate-300"><span className="sr-only">Висота поверху: </span>{label}</p>;
}

export function RailButton({ icon: Icon, label, onClick, isOn }: { icon: LucideIcon; label: string; onClick: () => void; isOn?: boolean }) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={isOn} onClick={onClick} className={cn("flex h-11 w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl text-xs text-slate-300 hover:bg-white/10 hover:text-slate-100 [@container(min-width:40rem)]:h-12 [@container(min-width:40rem)]:w-full group-data-[icons]/rail:!h-11 group-data-[icons]/rail:!w-11", FOCUS, isOn && "bg-arcane-300/20 text-arcane-100 ring-1 ring-inset ring-arcane-300/60")}>
      <Icon className="h-5 w-5" aria-hidden />
      <span className="sr-only group-data-[icons]/rail:!hidden [@container(min-width:40rem)]:not-sr-only [@container(min-width:40rem)]:max-w-full [@container(min-width:40rem)]:leading-tight">{label}</span>
    </button>
  );
}

function CameraPanel({ session, hud, mode, onClose }: { session: WorldSession; hud: WorldHudStore; mode: CameraMode; onClose: () => void }) {
  useStore(hud, (state) => state.selectedKey);
  useStore(hud, (state) => state.actors);
  const heroKey = session.hands.findMover()?.key ?? null;
  const choose = (next: CameraMode) => {
    session.navigator.setMode(next, heroKey);
    session.wake();
    onClose();
  };
  const modes = useRovingFocus("[aria-checked=true]");
  const isMissingHero = (option: CameraMode) => !heroKey && (option === "follow" || option === "eyes");
  return (
    <ToolPanel title="Камера" onClose={onClose}>
      <div {...modes.props} role="radiogroup" aria-label="Режим камери" className="space-y-1">
        {CAMERA_MODES.map((option) => (
          <button key={option} type="button" role="radio" aria-checked={mode === option} disabled={isMissingHero(option)} onClick={() => choose(option)} className={cn("block min-h-11 w-full rounded-xl px-3 py-2 text-left disabled:opacity-60", FOCUS, mode === option ? "bg-arcane-300/20 text-arcane-100 ring-1 ring-inset ring-arcane-300/60" : "text-slate-200 hover:bg-white/10")}>
            <span className="block text-sm">{CAMERA_LABELS[option][0]}</span>
            <span className="block text-xs text-slate-400">{isMissingHero(option) ? "Спершу виберіть учасника у світі" : CAMERA_LABELS[option][1]}</span>
          </button>
        ))}
      </div>
    </ToolPanel>
  );
}

function PartyPanel({ view, session, hud, onClose }: { view: GameSessionView; session: WorldSession; hud: WorldHudStore; onClose: () => void }) {
  const actors = useStore(hud, (state) => state.actors);
  const placingKey = useStore(hud, (state) => state.placingKey);
  const placed = new Set(actors.map(({ key }) => key));
  const people = [...listWorldPeople(view).values()];
  const waiting = people.filter(({ key }) => !placed.has(key));
  const [isPlacingLoot, setPlacingLoot] = useState(false);
  if (isPlacingLoot) return <LootPlacing view={view} session={session} hud={hud} onClose={() => setPlacingLoot(false)} />;
  return (
    <ToolPanel title="Загін та істоти" onClose={onClose}>
      {waiting.length ? <Button type="button" variant="outline" className="h-11 w-full" onClick={() => void session.hands.send({ kind: "enter" })}>Увести героїв від входу</Button> : null}
      {view.myRole === "GM" && !view.isArchived ? <div className="flex flex-wrap gap-2"><AddMapCreaturesDialog sessionId={view.id} /><QuickNpcDialog sessionId={view.id} /><Button type="button" variant="outline" className="h-11 gap-2" onClick={() => setPlacingLoot(true)}><PackagePlus className="h-4 w-4" aria-hidden />Покласти здобич</Button></div> : null}
      <ul className="space-y-1">
        {people.map((person) => (
          <li key={person.key} className="flex min-h-11 items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 truncate text-slate-200">{person.name}</span>
            {placed.has(person.key) ? <PanelAction label={`Прибрати «${person.name}» зі світу`} onClick={() => void session.hands.send({ kind: "remove", actor: toRef(person.key) })}>Прибрати</PanelAction> : null}
            <PanelAction label={`Поставити «${person.name}»`} isOn={placingKey === person.key} onClick={() => session.hands.startPlacing(placingKey === person.key ? null : person.key)}>{placed.has(person.key) ? "Переставити" : "Поставити"}</PanelAction>
          </li>
        ))}
      </ul>
      {people.length ? null : <p className="text-sm text-slate-400">У кімнаті ще нікого немає.</p>}
    </ToolPanel>
  );
}

function PanelAction({ label, isOn, onClick, children }: { label: string; isOn?: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-label={label} aria-pressed={isOn} onClick={onClick} className={cn("h-11 shrink-0 rounded-xl px-2 text-sm text-slate-300 hover:bg-white/10 hover:text-white", FOCUS, isOn && "bg-arcane-300/20 text-arcane-100 ring-1 ring-inset ring-arcane-300/60")}>{children}</button>;
}

const QUALITIES: { value: WorldQuality; label: string }[] = [{ value: "auto", label: "Авто" }, { value: "economy", label: "Економний" }, { value: "light", label: "Збалансований" }, { value: "high", label: "Високий" }];
const KEYS: [string, string][] = [["Дотик", "вибрати чи показати шлях; ще раз — іти"], ["Shift і дотик до землі, або Пробіл", "закріпити точку й вести шлях далі"], ["Backspace", "прибрати останню точку"], ["Shift і дотик до фігурки", "взяти до загону чи зняти"], ["Права кнопка або довгий дотик", "усе, що під курсором"], ["Затиснута права, Q та E", "повернути камеру"], ["Колесо, + та −", "ближче й далі"], ["Alt і колесо", "наступний варіант під курсором"], ["W A S D", "пересунути погляд"], ["PageUp, PageDown", "поверх вище й нижче; з показаним шляхом літуна — його висота"], ["H, F, T", "до героя, слідувати, зверху"], ["Стрілки, Enter", "ціль на 5 футів, підтвердити"], ["Tab, Shift і Tab", "під час прицілювання: наступна чи попередня ціль"]];

function SettingsPanel({ quality, onQuality, onClose }: { quality: WorldQuality; onQuality: (quality: WorldQuality) => void; onClose: () => void }) {
  const [isQuick, setIsQuick] = useState(readQuickMove);
  const changeQuality = (next: WorldQuality) => {
    saveWorldQuality(next);
    onQuality(next);
  };
  const changeQuick = (next: boolean) => {
    saveQuickMove(next);
    setIsQuick(next);
  };
  return (
    <ToolPanel title="Вигляд і керування" onClose={onClose}>
      <div className="space-y-1">
        <p className="text-sm text-slate-300">Якість картинки</p>
        <Segmented label="Якість картинки" value={quality} options={QUALITIES} onChange={changeQuality} isTwoRows />
      </div>
      <SwitchRow label="Іти з одного дотику поза боєм" isChecked={isQuick} onChange={changeQuick} />
      <dl className="space-y-2 text-sm">
        {KEYS.map(([keys, action]) => (
          <div key={keys}>
            <dt className="text-slate-200">{keys}</dt>
            <dd className="text-slate-400">{action}</dd>
          </div>
        ))}
      </dl>
    </ToolPanel>
  );
}
