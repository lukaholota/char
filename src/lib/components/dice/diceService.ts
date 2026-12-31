// Singleton service for @3d-dice/dice-box
// Manages DiceBox instance and provides roll API

import * as Sentry from "@sentry/nextjs";
import type DiceBox from "@3d-dice/dice-box";
import { rollFallbackDice, type FallbackDie } from "./dice-fallback";
import { findDiceScale } from "./dice-tray-layout";

type RollResult = {
  notation: string;
  total: number;
  rolls: Array<{ sides: number; value: number; rollId?: number | string }>;
};

type RollCallback = (result: RollResult) => void;

/// plain — гравець сам вимкнув анімацію; fallback — 3D не піднялось на пристрої.
export type DiceStatus = "loading" | "ready" | "fallback" | "plain";

// На частині телефонів (Sentry -8/-A, D-005) фізичний воркер dice-box так і не піднімає Ammo:
// `init()` не завершується ніколи, а кнопки кубиків лишаються мертвими. Після цього часу
// кидки йдуть числовим фолбеком — без анімації, але з результатом.
const INIT_TIMEOUT_MS = 12_000;
const FALLBACK_SETTLE_MS = 350;

class DiceService {
  private box: DiceBox | null = null;
  private status: DiceStatus = "loading";
  private startPromise: Promise<void> | null = null;
  private initPromise: Promise<void> | null = null;
  private onRollCompleteCallback: RollCallback | null = null;
  private statusListeners = new Set<() => void>();
  private fallbackTable: FallbackDie[] = [];
  private fallbackNextRollId = 1;
  private isAnimationOff = false;
  private isInFlight = false;
  private isAside = false;

  async init(containerSelector: string, prepareBox: () => void = () => {}): Promise<void> {
    this.initPromise ??= this.waitOrFallBack(this.warmUp(containerSelector, prepareBox));
    return this.initPromise;
  }

  /// Кидка ще ніхто не чекає, тож повільний старт не вимикає 3D-кубики: час рахує `init`.
  warmUp(containerSelector: string, prepareBox: () => void = () => {}): Promise<void> {
    this.startPromise ??= this.createBox(containerSelector, prepareBox).catch((error) => this.enterFallback(error instanceof Error ? error.message : String(error)));
    return this.startPromise;
  }

  private async waitOrFallBack(start: Promise<void>): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), INIT_TIMEOUT_MS);
    });

    const outcome = await Promise.race([start.then(() => "started" as const), timeout]);
    clearTimeout(timer);
    if (outcome === "timeout") this.enterFallback("dice-box init timed out");
  }

  private async createBox(containerSelector: string, prepareBox: () => void): Promise<void> {
    if (!hasWebGL()) throw new Error("WebGL unavailable");
    // Dynamic import to avoid SSR issues
    const { default: DiceBox } = await import("@3d-dice/dice-box");

    // Кидок удвічі швидший за колишній (gravity 2, сили 6/5, загасання 0.4) при тій самій траєкторії:
    // фізика крокує реальним часом кадру, тож подвоєння темпу — це гравітація ×4 (рушій додає до неї
    // mass/3: (2 + 1/3) × 4 − 1/3 = 9), швидкості ×2, а загасання d′ = 1 − (1 − d)².
    const box = new DiceBox(containerSelector, {
      assetPath: "/assets/dice-box/",
      gravity: 9,
      mass: 1,
      friction: 0.8,
      restitution: 0.5,
      angularDamping: 0.64,
      linearDamping: 0.64,
      spinForce: 12,
      throwForce: 10,
      startingHeight: 8,
      settleTimeout: 5000,
      offscreen: true,
      delay: 10,
      lightIntensity: 1,
      enableShadows: true,
      shadowTransparency: 0.8,
      theme: "default",
      scale: 6,
    });

    await box.init();

    // Пізня ініціалізація після таймауту фолбек не скасовує: стіл з числовими кубиками вже
    // показаний, а перемикання посеред сесії дало б два джерела результатів.
    if (this.status === "fallback") return;

    // `box` стає видимим решті сервісу лише після `init()`: до нього всередині dice-box ще
    // немає світу, і `updateConfig`/`roll` падали з `loadTheme is not a function`
    // (Sentry JAVASCRIPT-NEXTJS-V).
    this.box = box;
    keepClearedDice(box);
    box.onRollComplete = (results: unknown) => this.emitBoxResults(results);
    // Автокидок стартує, щойно статус стане «ready», а resize посеред кидка стирає кубики.
    prepareBox();
    this.setStatus("ready");
    console.log("DiceBox initialized successfully");
  }

  private enterFallback(reason: string) {
    if (this.status !== "loading") return;
    this.setStatus("fallback");
    console.warn(`DiceBox unavailable, rolling without 3D: ${reason}`);
    Sentry.captureMessage("dice-box fallback", { level: "warning", tags: { dice_fallback_reason: reason.slice(0, 80) } });
  }

  private setStatus(status: DiceStatus) {
    this.status = status;
    this.notify();
  }

  private emitBoxResults(results: unknown) {
    if (!this.onRollCompleteCallback || !Array.isArray(results)) return;

    const rolls: RollResult["rolls"] = [];
    for (const group of results) {
      if (group && typeof group === "object" && "rolls" in group) {
        const groupRolls = (group as { rolls: RollResult["rolls"] }).rolls;
        for (const roll of groupRolls) {
          rolls.push({ sides: roll.sides, value: roll.value, rollId: roll.rollId });
        }
      }
    }

    this.emitRolls(rolls);
  }

  private emitRolls(rolls: RollResult["rolls"]) {
    this.isInFlight = false;
    this.onRollCompleteCallback?.({
      notation: "",
      total: rolls.reduce((sum, roll) => sum + roll.value, 0),
      rolls,
    });
  }

  private rollFallback(notations: string[], append: boolean) {
    const fresh = rollFallbackDice(notations, this.fallbackNextRollId);
    this.fallbackNextRollId += fresh.length;
    this.fallbackTable = append ? [...this.fallbackTable, ...fresh] : fresh;
    const snapshot = [...this.fallbackTable];
    setTimeout(() => this.emitRolls(snapshot), FALLBACK_SETTLE_MS);
  }

  async roll(count: number, sides: number, options?: { append?: boolean }): Promise<void> {
    const notation = `${count}d${sides}`;
    this.bringBack();

    if (this.isRolledPlain()) {
      this.rollFallback([notation], Boolean(options?.append));
      return;
    }

    if (!this.box) {
      console.warn("DiceBox not initialized");
      return;
    }

    try {
      // Use newStartPoint: true to get random spawn points along box edges
      if (options?.append) {
        await (this.box as any).add(notation, { newStartPoint: true });
      } else {
        await this.box.roll(notation, { newStartPoint: true });
      }
    } catch (error) {
      console.error("Roll failed:", error);
    }
  }

  async rollMany(notations: string[]): Promise<void> {
    const clean = notations
      .map((n) => String(n || "").trim())
      .filter((n) => /^\d+d\d+$/i.test(n));

    if (!clean.length) return;
    this.bringBack();

    if (this.isRolledPlain()) {
      this.rollFallback(clean, false);
      return;
    }

    if (!this.box) {
      console.warn("DiceBox not initialized");
      return;
    }

    try {
      await this.box.roll(clean as any, { newStartPoint: true });
    } catch (error) {
      console.error("Roll many failed:", error);
    }
  }

  setVisualPreset(preset: "free" | "roll"): void {
    if (!this.box) return;

    const field = document.getElementById("dice-box")?.getBoundingClientRect() ?? null;
    const scale = findDiceScale(preset, { width: window.innerWidth, height: window.innerHeight }, field);

    try {
      (this.box as any).updateConfig?.({ scale });
    } catch (error) {
      console.warn("Failed to update dice visual preset:", error);
    }
  }

  async removeByRollId(rollId: number | string): Promise<void> {
    if (this.isRolledPlain()) {
      this.fallbackTable = this.fallbackTable.filter((die) => die.rollId !== rollId);
      return;
    }

    if (!this.box) return;

    try {
      await (this.box as any).remove([{ rollId }], { hide: false });
    } catch (error) {
      console.error("Remove die failed:", error);
    }
  }

  onRollComplete(callback: RollCallback): void {
    this.onRollCompleteCallback = callback;
  }

  /// Кубики, що вже лягли, поступаються показу на сцені; результат лишається на панелі.
  stepAside(): void {
    if (this.isInFlight || this.isAside) return;
    this.isAside = true;
    this.notify();
  }

  isSteppedAside(): boolean {
    return this.isAside;
  }

  private bringBack(): void {
    this.isInFlight = true;
    if (!this.isAside) return;
    this.isAside = false;
    this.notify();
  }

  private notify(): void {
    for (const listener of this.statusListeners) listener();
  }

  clear(): void {
    this.isInFlight = false;
    this.fallbackTable = [];
    if (this.box) {
      this.box.clear();
    }
  }

  setAnimated(isAnimated: boolean): void {
    if (this.isAnimationOff === !isAnimated) return;
    this.clear();
    this.isAnimationOff = !isAnimated;
    this.notify();
  }

  isInitialized(): boolean {
    return this.isAnimationOff || this.status !== "loading";
  }

  isStarting(): boolean {
    return this.initPromise !== null && this.status === "loading";
  }

  private isRolledPlain(): boolean {
    return this.isAnimationOff || this.status === "fallback";
  }

  isFallback(): boolean {
    return this.status === "fallback";
  }

  getStatus(): DiceStatus {
    return this.isAnimationOff ? "plain" : this.status;
  }

  subscribeStatus(listener: () => void): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }
}

type ClearedDice = Record<string, { groupId: string; collectionId: string }>;
type RollRecords = { rollDiceData: ClearedDice; rollGroupData: object; rollCollectionData: object };
const CLEARED = "cleared";

/// Кубик, що ще котиться, надсилає результат і після `clear()`, а dice-box шукає його у вже порожніх списках і падає
/// (Sentry JAVASCRIPT-NEXTJS-10, D-005). Номери груп `clear()` починає з нуля, тож прибрані кубики йдуть в окрему групу
/// в прототипі: пошук її знаходить, підсумок наступного кидка — ні.
function keepClearedDice(box: DiceBox): void {
  const records = box as unknown as RollRecords;
  const clear = box.clear.bind(box);
  box.clear = () => {
    const cleared: ClearedDice = { ...Object.getPrototypeOf(records.rollDiceData), ...records.rollDiceData };
    const result = clear();
    Object.values(cleared).forEach((die) => Object.assign(die, { groupId: CLEARED, collectionId: CLEARED }));
    records.rollDiceData = Object.create(cleared);
    records.rollGroupData = Object.create({ [CLEARED]: { rolls: cleared } });
    records.rollCollectionData = Object.create({ [CLEARED]: { rolls: [], completedRolls: 0 } });
    return result;
  };
}

function hasWebGL(): boolean {
  try {
    if (!window.WebGLRenderingContext) return false;
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl") || canvas.getContext("experimental-webgl"));
  } catch {
    return false;
  }
}

// Export singleton instance
export const diceService = new DiceService();
