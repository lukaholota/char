import type { WorldCommand, WorldReply, WorldSnapshot } from "@/rules/world3d/protocol";
import type { WorldDocument } from "@/rules/world3d/nodes";
import { readWorldSnapshot, sendWorldCommand, WorldRequestError, WORLDS_CLOSED, type WorldRef } from "../../world-client";

type CommandBody<Command> = Command extends WorldCommand ? Omit<Command, "v" | "commandId"> : never;
export type WorldOrder = CommandBody<WorldCommand>;
type Props = { ref: WorldRef; first: WorldSnapshot; onSnapshot(snapshot: WorldSnapshot, document: WorldDocument): void; onTrouble(message: string | null): void; onMoved?(): void; onClosed(message: string): void };

const RETRY_PAUSES_MS = [2000, 4000, 8000, 16_000, 30_000];
/// Сигнал кімнати може загубитися без сліду, тож зрідка звіряємось і без нього.
const CHECK_MS = 45_000;
const BUSY_STATUSES: ReadonlySet<number> = new Set([429, 503]);
const CLOSED_MESSAGES: Record<number, string> = {
  401: "Вхід завершився. Увійдіть знову, щоб повернутися у світ.",
  403: "Майстер змінив сцену або доступ до неї.",
  404: "Майстер змінив сцену або доступ до неї.",
};

/// Єдине джерело стану світу — знімок із сервера. Сигнал кімнати лише каже «перечитай», кілька поспіль зливаються в одне читання.
export class WorldSync {
  snapshot: WorldSnapshot;
  document: WorldDocument;
  private readonly off = new AbortController();
  private reading: AbortController | null = null;
  private isStale = false;
  private failures = 0;
  /// Останній наказ відхилено, бо стіл зайнятий: той самий можна надіслати ще раз.
  isTableBusy = false;
  private refused: { body: string; commandId: string } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly props: Props) {
    if (!props.first.document) throw new Error("first world snapshot has no document");
    this.snapshot = props.first;
    this.document = props.first.document;
    window.addEventListener("online", () => this.restart(), { signal: this.off.signal });
    document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && this.restart(), { signal: this.off.signal });
    this.schedule(CHECK_MS);
  }

  async refresh(): Promise<void> {
    this.isStale = true;
    if (this.reading) return;
    while (this.isStale && !this.off.signal.aborted) {
      this.isStale = false;
      this.reading = new AbortController();
      await this.read(AbortSignal.any([this.off.signal, this.reading.signal]));
    }
    this.reading = null;
  }

  async order(order: WorldOrder, ownId?: string): Promise<WorldReply | null> {
    const body = JSON.stringify(order);
    const commandId = ownId ?? (this.refused?.body === body ? this.refused.commandId : crypto.randomUUID());
    this.refused = null;
    this.isTableBusy = false;
    try {
      const reply = await sendWorldCommand(this.props.ref, { v: 1, commandId, ...order } as WorldCommand);
      this.props.onTrouble(null);
      if (order.kind === "move" && reply.ok) this.props.onMoved?.();
      return reply;
    } catch (error) {
      this.isTableBusy = error instanceof WorldRequestError && BUSY_STATUSES.has(error.status);
      if (this.isTableBusy) this.refused = { body, commandId };
      else this.props.onTrouble("Дію не надіслано: немає звʼязку зі столом");
      return null;
    }
  }

  stop() {
    this.off.abort();
    if (this.timer) clearTimeout(this.timer);
  }

  /// Після сну вкладки чи обриву старий запит може висіти ще довго: не чекаємо його, читаємо наново.
  private restart() {
    this.failures = 0;
    this.reading?.abort();
    void this.refresh();
  }

  private schedule(pauseMs: number) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => (document.visibilityState === "visible" ? void this.refresh() : this.schedule(CHECK_MS)), pauseMs);
  }

  private async read(signal: AbortSignal) {
    try {
      const snapshot = await readWorldSnapshot(this.props.ref, this.snapshot.geometryKey, signal);
      if (signal.aborted) return;
      if (snapshot.document) this.document = snapshot.document;
      this.snapshot = snapshot;
      this.failures = 0;
      this.schedule(CHECK_MS);
      this.props.onTrouble(null);
      this.props.onSnapshot(snapshot, this.document);
    } catch (error) {
      if (signal.aborted) return;
      const closed = error instanceof WorldRequestError ? (error.areWorldsClosed ? WORLDS_CLOSED : CLOSED_MESSAGES[error.status]) : undefined;
      if (closed) {
        this.stop();
        return this.props.onClosed(closed);
      }
      this.props.onTrouble("Звʼязок перервався. Світ оновиться, щойно він повернеться");
      this.schedule(RETRY_PAUSES_MS[Math.min(this.failures, RETRY_PAUSES_MS.length - 1)]);
      this.failures += 1;
    }
  }
}
