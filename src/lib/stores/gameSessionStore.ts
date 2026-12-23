import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { CreatureLabelChoice } from "@/rules/game-map-creatures";
import type { GameRollVisibility, RollMood } from "@/rules/game-roll";
import type { CampaignHouseRules } from "@/rules/house-rules";

export const GAME_SESSION_STORE_KEY = "holota-active-game-session";

type ActiveGameSession = { id: number; name: string };
export type RollPreferences = Pick<CampaignHouseRules, "isAttackTrayShown" | "isDamageAutoRolled" | "isMoveGridOutsideCombat" | "isRollInstant" | "isTrayClosedAfterRoll">;
export type ObjectScatter = { isOn: boolean; sizeSpread: number };
/// isKept — лінійка лишається на мапі, доки не натиснути на вільне місце; isShared — її бачать усі на сцені.
export type RulerPreferences = { isSnapped: boolean; isShared: boolean; isKept: boolean; isHeightCounted?: boolean };
export type PickableRollVisibility = Extract<GameRollVisibility, "PUBLIC" | "GM" | "SECRET">;

type ViewPreferences = Pick<GameSessionState, "portraitScale" | "areDiceAnimated" | "rollMood" | "objectScatter" | "creatureLabels" | "ruler">;

type GameSessionState = {
  active: ActiveGameSession | null;
  visibilityBySession: Record<number, GameRollVisibility>;
  targetCreatureBySession: Record<number, number>;
  /// Майстер цілиться в героя кидками зі статблоку; гравцю це поле ні до чого.
  targetHeroBySession: Record<number, number>;
  isHydrated: boolean;
  /// Відкрита сторінка кімнати: вкладка слухає її, навіть коли кімната в архіві й кидки туди не йдуть.
  viewedRoomId: number | null;
  isSoundOn: boolean;
  /// Власний вибір гравця на цьому пристрої; чого тут немає — береться з правил кампанії.
  rollChoices: Partial<RollPreferences>;
  /// Гучність звуків сцени (ефекти й фон від майстра) на цьому пристрої, 0–100; кидки вимикає isSoundOn окремо.
  sceneVolume: number;
  /// На компʼютері журнал може жити внизу бічної колонки під листом, а не окремою вкладкою.
  isJournalDocked: boolean;
  sidePanelWidth: number;
  dockedJournalHeight: number;
  /// Відсотки від звичайного розміру портретів над мапою.
  portraitScale: number;
  /// Слабкий компʼютер: кидки без 3D, одразу числом.
  areDiceAnimated: boolean;
  rollMood: RollMood | null;
  creatureLabels: CreatureLabelChoice;
  /// Звичайна вставка обʼєктів теж іде з розкидом; sizeSpread — на скільки розмір може відхилитися в обидва боки, частка.
  objectScatter: ObjectScatter;
  ruler: RulerPreferences;
  activate: (session: ActiveGameSession) => void;
  rename: (sessionId: number, name: string) => void;
  deactivate: (sessionId: number) => void;
  setVisibility: (sessionId: number, visibility: PickableRollVisibility) => void;
  setRollTarget: (sessionId: number, creatureId: number | null) => void;
  setHeroTarget: (sessionId: number, persId: number | null) => void;
  viewRoom: (sessionId: number | null) => void;
  toggleSound: () => void;
  setSceneVolume: (volume: number) => void;
  dockJournal: (isDocked: boolean) => void;
  resizeSidePanel: (width: number) => void;
  resizeDockedJournal: (height: number) => void;
  setViewPreferences: (preferences: Partial<ViewPreferences>) => void;
  markHydrated: () => void;
};

export const DEFAULT_SIDE_PANEL_WIDTH = 416;
export const DEFAULT_DOCKED_JOURNAL_HEIGHT = 256;
export const PORTRAIT_SCALE_RANGE = { min: 70, max: 160, step: 10 } as const;
export const SCATTER_SPREAD_RANGE = { min: 0.05, max: 0.5, step: 0.05, initial: 0.3 } as const;

export const useGameSessionStore = create<GameSessionState>()(
  persist(
    (set) => ({
      active: null,
      visibilityBySession: {},
      targetCreatureBySession: {},
      targetHeroBySession: {},
      isHydrated: false,
      viewedRoomId: null,
      isSoundOn: true,
      rollChoices: {},
      sceneVolume: 70,
      isJournalDocked: false,
      sidePanelWidth: DEFAULT_SIDE_PANEL_WIDTH,
      dockedJournalHeight: DEFAULT_DOCKED_JOURNAL_HEIGHT,
      portraitScale: 100,
      areDiceAnimated: true,
      rollMood: null,
      creatureLabels: "named",
      objectScatter: { isOn: false, sizeSpread: SCATTER_SPREAD_RANGE.initial },
      ruler: { isSnapped: false, isShared: false, isKept: true },
      activate: (session) => set({ active: session }),
      rename: (sessionId, name) => set((state) => (state.active?.id === sessionId && state.active.name !== name ? { active: { id: sessionId, name } } : state)),
      deactivate: (sessionId) => set((state) => (state.active?.id === sessionId ? { active: null } : state)),
      setVisibility: (sessionId, visibility) => set((state) => ({ visibilityBySession: { ...state.visibilityBySession, [sessionId]: visibility } })),
      setRollTarget: (sessionId, creatureId) =>
        set((state) => {
          const { [sessionId]: previous, ...others } = state.targetCreatureBySession;
          if (creatureId === null) return previous === undefined ? state : { targetCreatureBySession: others };
          return previous === creatureId ? state : { targetCreatureBySession: { ...others, [sessionId]: creatureId } };
        }),
      setHeroTarget: (sessionId, persId) =>
        set((state) => {
          const { [sessionId]: previous, ...others } = state.targetHeroBySession;
          if (persId === null) return previous === undefined ? state : { targetHeroBySession: others };
          return previous === persId ? state : { targetHeroBySession: { ...others, [sessionId]: persId } };
        }),
      viewRoom: (sessionId) => set({ viewedRoomId: sessionId }),
      toggleSound: () => set((state) => ({ isSoundOn: !state.isSoundOn })),
      setSceneVolume: (sceneVolume) => set({ sceneVolume: Math.min(100, Math.max(0, Math.round(sceneVolume))) }),
      dockJournal: (isJournalDocked) => set({ isJournalDocked }),
      resizeSidePanel: (sidePanelWidth) => set({ sidePanelWidth }),
      resizeDockedJournal: (dockedJournalHeight) => set({ dockedJournalHeight }),
      setViewPreferences: (preferences) => set(preferences),
      markHydrated: () => set({ isHydrated: true }),
    }),
    {
      name: GAME_SESSION_STORE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ active, visibilityBySession, targetCreatureBySession, targetHeroBySession, isSoundOn, rollChoices, sceneVolume, isJournalDocked, sidePanelWidth, dockedJournalHeight, portraitScale, areDiceAnimated, rollMood, objectScatter, creatureLabels, ruler }) => ({ active, visibilityBySession, targetCreatureBySession, targetHeroBySession, isSoundOn, rollChoices, sceneVolume, isJournalDocked, sidePanelWidth, dockedJournalHeight, portraitScale, areDiceAnimated, rollMood, objectScatter, creatureLabels, ruler }),
      version: 1,
      migrate: moveRollSwitchesIntoChoices,
      onRehydrateStorage: (initial) => () => initial.markHydrated(),
    },
  ),
);

/// До версії 1 «Кидати одразу» й «Закривати лоток» були окремими полями пристрою, без типового значення кампанії.
export function moveRollSwitchesIntoChoices(persisted: unknown): GameSessionState {
  const { isRollInstant, isTrayClosedAfterRoll, ...state } = (persisted ?? {}) as Partial<GameSessionState> & { isRollInstant?: unknown; isTrayClosedAfterRoll?: unknown };
  const rollChoices = { ...state.rollChoices, ...(isRollInstant === false ? { isRollInstant } : {}), ...(isTrayClosedAfterRoll === true ? { isTrayClosedAfterRoll } : {}) };
  return { ...state, rollChoices } as GameSessionState;
}

/// Збережене «Лише мені» більше не обирається; зберігаємо найближче безпечне — «Майстру».
export function selectRollVisibility(state: Pick<GameSessionState, "visibilityBySession">, sessionId: number | undefined): PickableRollVisibility {
  const stored = sessionId === undefined ? undefined : state.visibilityBySession[sessionId];
  if (stored === undefined || stored === "PUBLIC") return "PUBLIC";
  return stored === "SECRET" ? "SECRET" : "GM";
}

export function readRollVisibility(sessionId: number): PickableRollVisibility {
  return selectRollVisibility(useGameSessionStore.getState(), sessionId);
}


/// Інша вкладка змінила кімнату — ця підхоплює, щоб лоток показував ту саму ціль, куди піде кидок.
export function followOtherTabs(): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === GAME_SESSION_STORE_KEY) void useGameSessionStore.persist.rehydrate();
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

export function readRollTargetCreatureId(sessionId: number): number | null {
  return useGameSessionStore.getState().targetCreatureBySession[sessionId] ?? null;
}

export function readHeroTargetPersId(sessionId: number): number | null {
  return useGameSessionStore.getState().targetHeroBySession[sessionId] ?? null;
}
