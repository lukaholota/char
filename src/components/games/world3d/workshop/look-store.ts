import { createStore, type StoreApi } from "zustand/vanilla";
import { DEFAULT_APPEARANCE, type HeroRecipe } from "@/rules/world3d/appearance";
import { isSameLook } from "@/rules/world3d/workshop/look-categories";
import { endStroke, recordLook, redoLook, startHistory, undoLook, type LookHistory } from "@/rules/world3d/workshop/look-history";
import type { LookRaces } from "@/rules/world3d/workshop/pick-race";
import { suggestStart } from "@/rules/world3d/workshop/roll-look";
import type { CharacterLook } from "@/server/db/character-appearance";
import { changeLook, LibraryRefusal, readCharacterLook } from "../assets/library-client";
import { keepUnsavedLook, readUnsavedLook, removeUnsavedLook, type UserId } from "./look-shelf";

/// saved — чернетка на сервері; local — лише на цьому пристрої, спробуємо ще; conflict — вигляд змінили в іншій вкладці.
export type LookSync = "saved" | "saving" | "local" | "conflict";
export type LookState = {
  stage: "loading" | "failed" | "ready";
  failure: string | null;
  server: CharacterLook | null;
  /// Раси зі створення персонажа: приходять раз, разом із першою відповіддю.
  races: LookRaces | null;
  /// З чим порівнюємо «до» і куди скидаємо категорії: застосований вигляд або перша пропозиція.
  base: HeroRecipe;
  history: LookHistory<HeroRecipe>;
  sync: LookSync;
  isApplying: boolean;
};
export type LookStore = StoreApi<LookState> & {
  load: () => Promise<void>;
  change: (now: HeroRecipe, tag?: string) => void;
  endStroke: () => void;
  undo: () => void;
  redo: () => void;
  save: () => Promise<boolean>;
  /// null — застосовано; інакше причина для людини.
  apply: () => Promise<string | null>;
  takeOther: () => Promise<void>;
  keepMine: () => Promise<void>;
  /// Власна модель людини замість героя з майстерні; null повертає героя.
  wearModel: (assetId: number | null) => Promise<string | null>;
  dispose: () => void;
};

const SAVE_PAUSE_MS = 900;
const FAILED = "Не вдалося завантажити вигляд. Спробуйте ще раз.";
const readReason = (error: unknown) => (error instanceof LibraryRefusal ? error.message : FAILED);

export function createLookStore(userId: UserId, persId: number): LookStore {
  const store = createStore<LookState>(() => ({ stage: "loading", failure: null, server: null, races: null, base: DEFAULT_APPEARANCE, history: startHistory(DEFAULT_APPEARANCE), sync: "saved", isApplying: false }));
  const { getState, setState } = store;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let isDisposed = false;
  let queue: Promise<unknown> = Promise.resolve();
  /// Запити йдуть по одному: кожен звіряється з ревізією, яку повернув попередній.
  const enqueue = <Value,>(work: () => Promise<Value>): Promise<Value> => {
    const next = queue.then(work);
    queue = next.catch(() => {});
    return next;
  };

  const open = ({ races, ...server }: Awaited<ReturnType<typeof readCharacterLook>>) => {
    const unsaved = readUnsavedLook(userId, persId);
    const started = unsaved?.look ?? server.draft, suggested = suggestStart(server.sheet, persId);
    const base = server.look ?? (started ? { ...suggested, styling: started.styling } : suggested);
    /// Фігурка нічого не показує в майстерні, тож робота починається з 3D-моделі; на поле вона піде лише після «Застосувати».
    const now = started ?? { ...base, model: "bard" as const };
    const isBehind = unsaved !== null && unsaved.draftRevision !== server.draftRevision;
    setState({ stage: "ready", failure: null, server, races, base, history: startHistory(now), sync: !unsaved ? "saved" : isBehind ? "conflict" : "local" });
    if (unsaved && !isBehind) planSave(0);
  };

  const planSave = (pause = SAVE_PAUSE_MS) => {
    if (timer) clearTimeout(timer);
    timer = isDisposed ? null : setTimeout(() => void save(), pause);
  };

  const save = () => enqueue(async () => {
    const { server, history, sync } = getState();
    if (!server || sync === "conflict") return false;
    if (sync === "saved") return true;
    setState({ sync: "saving" });
    try {
      const reply = await changeLook(persId, { change: "draft", draftRevision: server.draftRevision, look: history.now });
      const isCurrent = getState().history.now === history.now;
      setState({ server: reply, sync: isCurrent ? "saved" : "local" });
      if (isCurrent) removeUnsavedLook(userId, persId);
      else keepUnsavedLook(userId, persId, getState().history.now, reply.draftRevision);
      if (!isCurrent) planSave();
      return isCurrent;
    } catch (error) {
      setState({ sync: error instanceof LibraryRefusal && error.error === "conflict" ? "conflict" : "local", failure: readReason(error) });
      return false;
    }
  });

  const move = (history: LookHistory<HeroRecipe>) => {
    if (history.now === getState().history.now) return setState({ history });
    setState({ history, sync: getState().sync === "conflict" ? "conflict" : "local" });
    keepUnsavedLook(userId, persId, history.now, getState().server?.draftRevision ?? 1);
    planSave();
  };

  const load = async () => {
    setState({ stage: "loading", failure: null });
    await readCharacterLook(persId).then(open, (error: unknown) => setState({ stage: "failed", failure: readReason(error) }));
  };

  const apply = async () => {
    setState({ isApplying: true });
    try {
      if (getState().sync === "saved" && !getState().server?.draft) setState({ sync: "local" });
      if (timer) clearTimeout(timer);
      for (let attempt = 0; attempt < 3 && !(await save()); attempt += 1) if (getState().sync === "conflict" || attempt === 2) return getState().failure ?? FAILED;
      return await enqueue(async () => {
        const { server } = getState();
        if (!server) return FAILED;
        const reply = await changeLook(persId, { change: "apply", revision: server.revision, draftRevision: server.draftRevision });
        setState({ server: reply, base: reply.look ?? getState().base });
        return null;
      });
    } catch (error) {
      if (error instanceof LibraryRefusal && error.error === "conflict") setState({ sync: "conflict" });
      return readReason(error);
    } finally {
      setState({ isApplying: false });
    }
  };

  const retryOnline = () => getState().sync === "local" && planSave(0);
  window.addEventListener("online", retryOnline);

  return Object.assign(store, {
    load, save, apply,
    change: (now: HeroRecipe, tag?: string) => move(recordLook(getState().history, now, tag ?? null)),
    endStroke: () => setState({ history: endStroke(getState().history) }),
    undo: () => move(undoLook(getState().history)),
    redo: () => move(redoLook(getState().history)),
    takeOther: async () => {
      removeUnsavedLook(userId, persId);
      await load();
    },
    keepMine: async () => {
      try {
        const { races, ...server } = await readCharacterLook(persId);
        setState({ server, races, base: server.look ?? getState().base, sync: "local", failure: null });
        await save();
      } catch (error) {
        setState({ failure: readReason(error) });
      }
    },
    wearModel: (assetId: number | null) => enqueue(async () => {
      const { server } = getState();
      if (!server) return FAILED;
      return changeLook(persId, { change: "model", revision: server.revision, assetId }).then((reply) => (setState({ server: reply }), null), readReason);
    }),
    dispose: () => {
      if (timer) void save();
      if (timer) clearTimeout(timer);
      isDisposed = true;
      window.removeEventListener("online", retryOnline);
    },
  });
}

export const canApplyLook = ({ stage, server, history }: LookState) => stage === "ready" && (!server?.look || !isSameLook(server.look, history.now));
