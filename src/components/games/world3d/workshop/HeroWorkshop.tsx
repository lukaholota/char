"use client";

import { Droplet, PersonStanding, RotateCcw, Scissors, Shirt, Smile, Sparkles, Swords, Users, type LucideIcon } from "lucide-react";
import { useSession } from "next-auth/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import type { HeroRecipe } from "@/rules/world3d/appearance";
import { copyCategory, hasCategoryChanged, LOOK_CATEGORIES, listLookCategories, type LookCategory } from "@/rules/world3d/workshop/look-categories";
import type { SheetLook } from "@/rules/world3d/heroes/recipe-from-sheet";
import type { LookRaces } from "@/rules/world3d/workshop/pick-race";
import { suggestStart } from "@/rules/world3d/workshop/roll-look";
import { HeroStudio, STUDIO_SHOTS } from "../hero/hero-studio";
import { LIVING, ModelShelf } from "./import/ModelShelf";
import { FieldGroup } from "./look-fields";
import { LOOK_PANELS } from "./LookPanels";
import { LookStage } from "./LookStage";
import type { LookViewer, LookViews, OpenStudio } from "./look-viewer";
import { canApplyLook, createLookStore, type LookState, type LookStore, type LookSync } from "./look-store";
import type { UserId } from "./look-shelf";
import { ModelAuthors } from "./ModelAuthors";
import { PortraitMaker } from "./PortraitMaker";
import { QuickPanel } from "./QuickPanel";
import { Notice, showProblem, WorkshopFrame, type WorkshopTab } from "./WorkshopFrame";

const ICONS: Record<LookCategory, LucideIcon> = { anatomy: Users, figure: PersonStanding, head: Smile, skin: Droplet, hair: Scissors, wear: Shirt, manner: Swords };
const CLOSE_UPS: ReadonlySet<LookCategory> = new Set(["head", "skin", "hair"]);
const SYNC_TEXTS: Record<LookSync, string> = { saved: "Чернетку збережено", saving: "Зберігаємо…", local: "Збережено на цьому пристрої", conflict: "Є інша версія" };
/// field — нахил і розмір, які герой має на полі.
const VIEWS: LookViews = {
  front: { label: "Спереду", shot: { ...STUDIO_SHOTS.body, yaw: 0.25 } }, profile: { label: "Профіль", shot: { ...STUDIO_SHOTS.body, yaw: Math.PI / 2 } }, back: { label: "Ззаду", shot: { ...STUDIO_SHOTS.body, yaw: Math.PI } },
  face: { label: "Обличчя", shot: { ...STUDIO_SHOTS.portrait, yaw: 0.2 } }, close: { label: "Крупно", shot: STUDIO_SHOTS.torso }, field: { label: "Як на полі", shot: { height: 0.5, yaw: 0.6, pitch: 0.82, distance: 28 } },
};
const openHeroStudio: OpenStudio<HeroRecipe> = (canvas, quality) => new HeroStudio(canvas, "/world3d/figures", quality);

export type HeroWorkshopProps = { persId: number; name: string; onPortraitChange: (portraitKey: string | null) => void };

export function HeroWorkshop(props: HeroWorkshopProps) {
  const userId = useSession().data?.user?.id ?? null;
  return <Workshop key={userId} userId={userId} {...props} />;
}

function Workshop({ userId, persId, name, onPortraitChange }: HeroWorkshopProps & { userId: UserId }) {
  const store = useLookStore(userId, persId);
  const state = useStore(store);
  const [isBefore, setIsBefore] = useState(false);
  const [focus, setFocus] = useState("front");
  const [viewer, setViewer] = useState<LookViewer<HeroRecipe> | null>(null);
  const [portrait, setPortrait] = useState<File | null>(null);
  const { history, base, stage, server, races } = state;
  const { now } = history;
  const change = useCallback((...edit: Parameters<LookStore["change"]>) => (setIsBefore(false), store.change(...edit)), [store]);
  const shoot = async () => {
    const shot = await viewer?.takePortrait();
    if (shot) setPortrait(new File([shot], "hero.webp", { type: shot.type }));
    else showProblem("Герой ще не готовий. Дочекайтеся, доки він зʼявиться, і повторіть.");
  };
  const buildTab = (category: LookCategory, sheet: SheetLook, races: LookRaces): WorkshopTab => {
    const Panel = LOOK_PANELS[category];
    return { name: LOOK_CATEGORIES[category], icon: ICONS[category], onOpen: () => setFocus(CLOSE_UPS.has(category) ? "face" : "front"), ...(hasCategoryChanged(now, base, category) ? { reset: () => store.change(copyCategory(now, base, category)) } : {}), panel: <Panel look={now} races={races} sheet={sheet} change={change} settle={store.endStroke} play={(act) => viewer?.play(act)} /> };
  };
  const listTabs = (sheet: SheetLook, races: LookRaces): WorkshopTab[] => [
    ...listLookCategories().map((category) => buildTab(category, sheet, races)),
    {
      name: "Образи", icon: Sparkles, onOpen: () => setFocus("front"),
      panel: (
        <>
          <QuickPanel userId={userId} persId={persId} look={now} suggested={suggestStart(sheet, persId)} change={change} onPortrait={shoot} />
          <FieldGroup title="Власна модель"><ModelShelf use={{ label: "Показувати на полі", purposes: LIVING, run: (model) => wearModel(store, model.assetId) }} usedId={server?.model?.assetId ?? null} /></FieldGroup>
          <ModelAuthors />
        </>
      ),
    },
  ];
  return (
    <>
      <WorkshopFrame
        key={stage} title={name} status={describeState(state)} canUndo={history.past.length > 0} canRedo={history.future.length > 0} undo={store.undo} redo={store.redo}
        apply={{ label: state.isApplying ? "Застосовуємо…" : "Застосувати", isDisabled: !canApplyLook(state) || state.isApplying || state.sync === "conflict", run: () => applyLook(store) }}
        notice={stage === "ready" ? <Notices state={state} store={store} /> : null}
        stage={stage === "ready" ? <LookStage look={isBefore ? base : now} name={name} views={VIEWS} focus={focus} startLight="day" openStudio={openHeroStudio} isBefore={isBefore} onBefore={setIsBefore} onViewer={setViewer} /> : <LoadScreen state={state} onRetry={store.load} />}
        tabs={stage === "ready" && server && races ? listTabs(server.sheet, races) : []}
      />
      <PortraitMaker persId={persId} file={portrait} onClose={() => setPortrait(null)} onPortraitChange={onPortraitChange} />
    </>
  );
}

function describeState({ stage, sync, server }: LookState): string {
  if (stage !== "ready") return "";
  if (server?.model) return sync === "saved" ? "На полі ваша модель" : `На полі ваша модель. ${SYNC_TEXTS[sync]}`;
  if (server?.draft || sync !== "saved") return SYNC_TEXTS[sync];
  return server?.look ? "На полі саме такий вигляд" : "Ще не застосовано";
}

async function wearModel(store: LookStore, assetId: number | null) {
  const problem = await store.wearModel(assetId);
  if (problem) showProblem(problem);
}

async function applyLook(store: LookStore) {
  const problem = await store.apply();
  if (problem) showProblem(problem);
}

function useLookStore(userId: UserId, persId: number) {
  const [store, setStore] = useState(() => createLookStore(userId, persId));
  const isFirst = useRef(true);
  useEffect(() => {
    const live = isFirst.current ? store : createLookStore(userId, persId);
    isFirst.current = false;
    setStore(live);
    void live.load();
    return () => live.dispose();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- сховище живе стільки, скільки відкрито майстерню
  }, [userId, persId]);
  return store;
}

function Notices({ state, store }: { state: LookState; store: LookStore }) {
  if (state.sync === "conflict") return (
    <Notice text="Вигляд змінили в іншій вкладці чи на іншому пристрої. Який лишаємо?">
      <Button type="button" variant="outline" onClick={store.takeOther} className="h-11">Взяти звідти</Button>
      <Button type="button" variant="outline" onClick={store.keepMine} className="h-11">Лишити цей</Button>
    </Notice>
  );
  if (state.server?.model) return (
    <Notice text="На полі зараз ваша власна модель. Вигляд із майстерні побачать, коли її приберете."><Button type="button" variant="outline" onClick={() => void wearModel(store, null)} className="h-11">Прибрати модель</Button></Notice>
  );
  return null;
}

function LoadScreen({ state, onRetry }: { state: LookState; onRetry: () => void }) {
  return (
    <div className="grid min-h-0 flex-1 place-items-center p-4 text-center text-sm">
      {state.stage === "failed" ? <div role="alert" className="max-w-xs space-y-3 text-slate-200"><p>{state.failure}</p><Button type="button" onClick={onRetry} className="h-11 gap-2"><RotateCcw className="h-4 w-4" aria-hidden />Спробувати ще раз</Button></div> : <p role="status" className="text-slate-300">Відкриваємо вигляд героя…</p>}
    </div>
  );
}
