import { parseExplorationSave } from "@/rules/world3d/sight/exploration";
import { readExploration, saveExploration, WorldRequestError, type WorldRef } from "../../world-client";
import type { SeenMap } from "./seen-map";
import type { SightViewer } from "./viewer";

type Props = { world: WorldRef; viewer: Pick<SightViewer, "key" | "isMasterLooking">; geometry: string; map: Pick<SeenMap, "merge" | "pack">; wake(): void };

const SAVE_GAP_MS = 5000;
const RETRY_MS = 15_000;

/// Розвідане живе на сервері. Браузер тримає лише те, що сервер ще не підтвердив: немає звʼязку або сторінку закрили раніше.
export class SeenKeeper {
  private readonly off = new AbortController();
  private readonly reserveKey: string;
  private isRead = false;
  private hasNews = false;
  private isUnconfirmed = false;
  private isTalking = false;
  private canSave: boolean;
  private isStale = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly props: Props) {
    const { viewer, world } = props;
    this.reserveKey = `world3d:seen:${viewer.key}:${world.sceneId}`;
    this.canSave = !viewer.isMasterLooking;
    if (this.canSave) this.recallReserve();
    window.addEventListener("online", () => this.schedule(0), { signal: this.off.signal });
    document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && this.keepReserve(), { signal: this.off.signal });
    void this.talk();
  }

  noteNews() {
    this.hasNews = true;
    if (!this.timer) this.schedule(SAVE_GAP_MS);
  }

  /// Сервер відкинув записане як пораховане по старому світу; новий знімок — привід спробувати ще.
  resume() {
    if (!this.isStale) return;
    this.isStale = false;
    this.schedule(SAVE_GAP_MS);
  }

  dispose() {
    this.off.abort();
    if (this.timer) clearTimeout(this.timer);
    this.keepReserve();
    void this.talk();
  }

  private schedule(ms: number) {
    if (this.off.signal.aborted) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.talk();
    }, ms);
  }

  private async talk() {
    if (this.isTalking) return;
    this.isTalking = true;
    try {
      if (!this.isRead && !this.off.signal.aborted) await this.read();
      if (this.hasNews && this.canSave && !this.isStale) await this.save();
    } catch (error) {
      this.hasNews ||= this.isUnconfirmed;
      this.keepReserve();
      if (isWorthRetrying(error)) this.schedule(RETRY_MS);
      else [this.isRead, this.canSave] = [true, false];
    } finally {
      this.isTalking = false;
      this.isUnconfirmed = false;
      if (this.hasNews && this.canSave && !this.isStale && !this.timer) this.schedule(SAVE_GAP_MS);
    }
  }

  private async read() {
    const { world, viewer, map, wake } = this.props;
    const { seen } = await readExploration(world, viewer.isMasterLooking ? Number(viewer.key.split(":")[1]) : null, this.off.signal);
    this.isRead = true;
    if (this.off.signal.aborted) return;
    map.merge(seen);
    wake();
  }

  private async save() {
    const { world, geometry, map, wake } = this.props;
    this.hasNews = false;
    this.isUnconfirmed = true;
    const reply = await saveExploration(world, { geometry, seen: map.pack() });
    this.isUnconfirmed = false;
    if (!reply.ok && reply.reason === "stale") {
      this.isStale = this.hasNews = true;
      return;
    }
    if (!reply.ok) this.canSave = false;
    if (!this.hasNews || !this.canSave) writeReserve(this.reserveKey, null);
    if (!reply.ok || !reply.seen || this.off.signal.aborted) return;
    map.merge(reply.seen);
    wake();
  }

  private keepReserve() {
    if (this.canSave && (this.hasNews || this.isUnconfirmed)) writeReserve(this.reserveKey, JSON.stringify({ geometry: this.props.geometry, seen: this.props.map.pack() }));
  }

  private recallReserve() {
    const saved = readReserve(this.reserveKey);
    if (saved?.geometry !== this.props.geometry) return;
    this.props.map.merge(saved.seen);
    this.hasNews = true;
  }
}

export const isWorthRetrying = (error: unknown) => !(error instanceof WorldRequestError) || error.status === 429 || error.status >= 500;

function readReserve(key: string) {
  try {
    return parseExplorationSave(JSON.parse(localStorage.getItem(key) ?? "null"));
  } catch {
    return null;
  }
}

function writeReserve(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /// Сховище повне чи закрите: лишиться те, що вже на сервері.
  }
}
