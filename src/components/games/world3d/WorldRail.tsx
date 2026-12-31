"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { ArrowDown, ArrowUp, ChevronDown, CirclePlus, Clapperboard, Dices, LocateFixed, LogOut, Maximize2, Minimize2, Settings2, Smile, Video, Volume2, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { useStore } from "zustand";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { sendActorEmote } from "@/lib/components/game/live-actor-emotes";
import { useMapTargetingStore } from "@/lib/components/game/map-targeting";
import { useDiceUIStore } from "@/lib/stores/diceUIStore";
import { cn } from "@/lib/utils";
import type { EmoteId } from "@/rules/world3d/emotes";
import { formatFeet } from "@/rules/world3d/units";
import type { GameSessionView } from "@/server/db/game-sessions";
import { ToolPanel } from "../MapToolbar";
import { showRoomTab } from "../room-tabs";
import { useRovingFocus } from "./roving-focus";
import { SettingsPanel, type GraphicsChoice } from "./SettingsPanel";
import { canUseHands, HELPLESS } from "./session/can-lead";
import { CAMERA_MODES, type CameraMode, type WorldHudStore } from "./session/world-hud-store";
import type { WorldSession } from "./session/world-session";
import { SoundPanel } from "./sound/SoundPanel";

type Props = {
  view: GameSessionView; hud: WorldHudStore; choice: GraphicsChoice; onChoice: (choice: GraphicsChoice) => void;
  /// null — світ перебудовують під іншу графіку: рейка й панель лишаються на місці.
  session: WorldSession | null;
  /// Вибрати учасника, підвести до нього камеру й показати картку.
  onPerson: (key: string) => void;
  isFullscreen: boolean; onFullscreen: (isOpen: boolean) => void; onExit: () => void;
  /// Телефон боком: стовпець значків довший за світ, тож їх два поруч, під великим пальцем.
  isTight: boolean;
  isUnderStrip: boolean;
};
type Panel = "camera" | "add" | "scene" | "settings" | "sound";
const AddPanel = dynamic(() => import("./quick/AddPanel").then((module) => module.AddPanel), { ssr: false });
const ScenePanel = dynamic(() => import("./quick/ScenePanel").then((module) => module.ScenePanel), { ssr: false });
const EmoteWheel = dynamic(() => import("./emotes/EmoteWheel").then((module) => module.EmoteWheel), { ssr: false });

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
const TIGHT_RAIL = "group/rail absolute right-2 top-2 grid max-h-[calc(100%-1rem)] grid-flow-row-dense grid-cols-2 gap-0.5 overflow-y-auto overscroll-contain rounded-2xl bg-slate-950/85 p-0.5 shadow-xl shadow-black/50 ring-1 ring-white/10 [scrollbar-width:none]";
/// На телефоні список закриває всю мапу, і місця для учасника не торкнутися.
const HIDDEN_ON_NARROW = "hidden [@container(min-width:40rem)]:block";
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-arcane-300";
const CAMERA_LABELS: Record<CameraMode, [string, string]> = {
  free: ["Вільно", "Камера стоїть там, де ви її лишили"],
  follow: ["Слідувати", "Їде за героєм, доки ви не візьметесь за неї самі"],
  level: ["Закріпити поверх", "Показує лише вибраний рівень"],
  top: ["Огляд зверху", "Як на звичайній мапі"],
  eyes: ["Очима героя", "Те, що видно з його місця"],
};

export function WorldRail({ view, session, hud, choice, onChoice, onPerson, isFullscreen, onFullscreen, onExit, isTight, isUnderStrip }: Props) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const isWide = useMediaQuery("lg");
  const [isShort, setIsShort] = useState(false);
  /// Хто покаже емоцію: вибір фігури під відкритим колом уже нічого не міняє.
  const [emoterKey, setEmoterKey] = useState<string | null>(null);
  const cameraMode = useStore(hud, (state) => state.cameraMode);
  const isPlacing = useStore(hud, (state) => state.placingKey !== null);
  const openDice = useDiceUIStore((state) => state.open);
  const isTargeting = useMapTargetingStore((state) => state.targeting !== null);
  const hasZone = useStore(hud, (state) => state.aim !== null);
  const isAiming = isTargeting || hasZone;
  /// Відкрита панель лежить поверх поля: дотик по цілі влучав би в її кнопки.
  useEffect(() => { if (isAiming) setPanel(null); }, [isAiming]);
  const panelRef = useRef<HTMLDivElement>(null);
  /// Панель, що ховалася на час «у руці» (телефон), після вдалого кидка не вертається: вона накрила б того, хто щойно став.
  useEffect(() => hud.subscribe((now, before) => {
    if (before.placingKey && !now.placingKey && now.isPlacingDropped && panelRef.current?.offsetParent === null) setPanel(null);
  }), [hud]);
  const isDirecting = view.myRole === "GM" && !view.isArchived;
  const toggle = (next: Panel) => setPanel(panel === next ? null : next);
  const goToHero = () => {
    if (!session) return;
    const key = session.hands.findFocusKey();
    if (!key) return void toast.info("На цій сцені ще немає героїв");
    session.navigator.goToActor(key);
    session.wake();
  };
  const stepLevel = (direction: 1 | -1) => {
    session?.navigator.stepLevel(direction);
    session?.wake();
  };
  /// На вузькому екрані панель накривала б того, до кого щойно приїхала камера.
  const showPerson = (key: string) => {
    if (!isWide) setPanel(null);
    onPerson(key);
  };
  const openEmotes = () => {
    const mover = session?.hands.findMover();
    if (!session) return;
    if (!mover) return void toast.info("Спершу виберіть, хто покаже емоцію");
    if (mover.person.isDown || !canUseHands(mover)) return void toast.info(HELPLESS);
    setPanel(null);
    setEmoterKey(mover.key);
  };
  const showEmote = async (key: string, emote: EmoteId) => {
    if (!(await sendActorEmote(view.id, key, emote))) toast.error("Не вдалося показати емоцію. Спробуйте ще раз");
  };
  const rail = useRovingFocus();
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
          <RailButton icon={LocateFixed} label="До героя" onClick={goToHero} />
          <RailButton icon={Video} label="Камера" onClick={() => toggle("camera")} isOn={panel === "camera" || cameraMode !== "free"} />
          <RailButton icon={ArrowUp} label="Вище" onClick={() => stepLevel(1)} />
          <LevelMark hud={hud} />
          <RailButton icon={ArrowDown} label="Нижче" onClick={() => stepLevel(-1)} />
          {isTight ? null : <span aria-hidden className="mx-2 my-0.5 h-px shrink-0 bg-white/10" />}
          {view.isArchived ? null : <RailButton icon={Smile} label="Емоції" onClick={openEmotes} />}
          {isFullscreen || isTight ? <RailButton icon={Dices} label="Кубики" onClick={openDice} /> : null}
          {isDirecting ? <RailButton icon={CirclePlus} label="Додати" onClick={() => toggle("add")} isOn={panel === "add"} /> : null}
          {isDirecting ? <RailButton icon={Clapperboard} label="Сцена" onClick={() => toggle("scene")} isOn={panel === "scene"} /> : null}
          <RailButton icon={Settings2} label="Вигляд" onClick={() => toggle("settings")} isOn={panel === "settings"} />
          <RailButton icon={Volume2} label="Звук" onClick={() => toggle("sound")} isOn={panel === "sound"} />
          <RailButton icon={isFullscreen ? Minimize2 : Maximize2} label={isFullscreen ? "Згорнути" : "Весь екран"} onClick={() => onFullscreen(!isFullscreen)} />
        </RailScroll>
        <RailButton icon={LogOut} label="Вийти" onClick={onExit} />
      </div>
      {emoterKey ? <EmoteWheel onPick={(emote) => void showEmote(emoterKey, emote)} onClose={() => setEmoterKey(null)} /> : null}
      {panel ? (
        <div ref={panelRef} data-hud data-rail-panel className={cn("absolute right-16 z-10 w-[min(20rem,calc(100%-4.75rem))] overflow-y-auto overscroll-contain rounded-2xl bg-slate-950/90 [@container(min-width:40rem)]:right-[5.75rem]", isShort && "!right-16", isTight && "!right-[7.25rem]", panel === "add" && isPlacing && HIDDEN_ON_NARROW, isUnderStrip ? "top-[calc(var(--world-strip,0px)+0.5rem)] max-h-[calc(100%-var(--world-strip,0px)-1rem)] [@media(max-height:30rem)]:top-2 [@media(max-height:30rem)]:max-h-[calc(100%-1rem)]" : "top-2 max-h-[calc(100%-1rem)]")}>
          {session && panel === "camera" ? <CameraPanel session={session} hud={hud} mode={cameraMode} onClose={close} /> : null}
          {session && panel === "add" ? <AddPanel view={view} session={session} hud={hud} onPerson={showPerson} onHero={() => { setPanel(null); onFullscreen(false); showRoomTab("room"); }} onClose={close} /> : null}
          {session && panel === "scene" ? <ScenePanel session={session} hud={hud} onClose={close} /> : null}
          {panel === "settings" ? <SettingsPanel choice={choice} onChoice={onChoice} session={session} onClose={close} /> : null}
          {panel === "sound" ? <SoundPanel view={view} onClose={close} /> : null}
          <CoveredNotice hud={hud} />
        </div>
      ) : null}
    </>
  );
}

/// На телефоні відкрита панель закриває картку з причиною відмови; картка й далі озвучує її сама.
function CoveredNotice({ hud }: { hud: WorldHudStore }) {
  const notice = useStore(hud, (state) => state.problem ?? state.trouble);
  return notice ? <p aria-hidden data-covered-notice className="sticky bottom-0 bg-slate-950 px-3 py-2 text-sm text-rose-200 ring-1 ring-rose-300/30 [@container(min-width:40rem)]:hidden">{notice}</p> : null;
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
  const sign = levelMm > HALF_FOOT_MM ? "+" : levelMm < -HALF_FOOT_MM ? "−" : "";
  return <p title="Висота камери над нульовим рівнем" className="col-span-2 shrink-0 text-center text-xs tabular-nums leading-5 text-slate-300"><span className="sr-only">Висота камери: </span>{sign}{formatFeet(Math.abs(levelMm))}</p>;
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
