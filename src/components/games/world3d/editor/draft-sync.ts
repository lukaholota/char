import { captureGameEvent } from "@/lib/monitoring/game-analytics";
import type { WorldDocument, WorldNode, WorldSettings } from "@/rules/world3d/nodes";
import { DRAFT_EDITS_LIMIT, type PublishReply, type WorldDraft } from "@/rules/world3d/protocol";
import { isSameValue } from "@/rules/world3d/edit/document";
import { acceptSaved, buildDraftBase, claimSent, listDraftEdits, mergeRemoteDraft, resolveConflict, type ConflictChoice, type DraftBase, type NodeConflict } from "@/rules/world3d/edit/draft-edits";
import { mergeSettings } from "@/rules/world3d/edit/draft-settings";
import type { WorldSaveReply } from "@/rules/world3d/edit/saves";
import { WorldRequestError, type WorldRef } from "../../world-client";
import { createSave, publishDraft, readDraft, restoreSave, restoreVersion, saveDraft, type StoredWorld } from "./draft-client";
import { dropCopy, TabCopy, type DraftCopy, type SentDraft } from "./draft-copies";

export type SaveState = "saved" | "waiting" | "saving" | "failed" | "closed";
export type DraftStatus = {
  save: SaveState; saveTrouble: string | null; conflicts: NodeConflict[]; settingsConflict: WorldSettings | null;
  draftRevision: number; publishedRevision: number; versions: WorldDraft["versions"];
};
type Props = {
  userId: number; world: WorldRef; first: WorldDraft;
  readDocument(): WorldDocument;
  /// stepLabel — зміну має бути видно в історії скасувань, бо її попросив сам майстер.
  takeMerged(document: WorldDocument, changed: readonly string[], stepLabel?: string): void;
  onStatus(status: Partial<DraftStatus>): void;
};
export type PublishResult = PublishReply | { ok: false; reason: "conflict" | "offline"; problems: [] };

const SAVE_PAUSE_MS = 1200;
/// Поки майстер не спиняється, правки все одно їдуть на сервер не рідше.
const SAVE_LIMIT_MS = 5000;
const RETRY_PAUSE_MS = 5000;
const PULL_PAUSE_MS = 3000;
const UNSETTLED_REVISION = -1;
/// Що сталося, а далі — де тепер правки: у сховищі браузера чи, коли воно повне, лише у вкладці.
type Trouble = { cause: string; kept?: string; lost?: string };
const FULL = "Сховище браузера повне, тож правки є лише в цій вкладці: не закривайте її.";
const CLOSED: Trouble = { cause: "Чернетка більше не доступна: змінилися права або сцену прибрали.", kept: "Ваші останні правки лишилися в цьому браузері.", lost: "Сховище браузера повне, тож останні правки видно лише в цій вкладці." };
const OFFLINE: Trouble = { cause: "Немає звʼязку.", kept: "Правки лежать у браузері, зберемо їх, щойно мережа повернеться.", lost: `${FULL} Зберемо їх, щойно мережа повернеться.` };
const SILENT = "Сервер не відповів. Спробуйте ще раз.";

/// Одна черга на збереження, читання й публікацію: запити цієї вкладки ніколи не змагаються між собою.
export class DraftSync {
  private base: DraftBase;
  private baseSettings: WorldSettings;
  private settingsRevision: number | undefined;
  private draftRevision: number;
  private conflicts: NodeConflict[] = [];
  private settingsConflict: WorldSettings | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private saving = 0;
  private waitingSince: number | null = null;
  /// Запит пішов, а відповіді нема: що тепер на сервері — невідомо.
  private isUncertain = false;
  /// Перший і останній із таких запитів: котрийсь із них і міг записатися.
  private sent: SentDraft[] = [];
  /// false — сховище браузера повне: поза цією вкладкою правок нема ніде.
  isKept = true;
  private pulling = 0;
  private isClosed = false;
  private isStopped = false;
  private readonly copy: TabCopy;

  constructor(private readonly props: Props) {
    const { first } = props;
    this.copy = new TabCopy(props.userId, props.world.sceneId);
    this.base = buildDraftBase(first.nodes);
    this.baseSettings = first.settings;
    this.settingsRevision = first.settingsRevision;
    this.draftRevision = first.draftRevision;
    addEventListener("beforeunload", this.guard);
    addEventListener("online", this.retry);
    document.addEventListener("visibilitychange", this.saveWhenHidden);
  }

  /// Правка вже на екрані: спершу копія в браузері, а запит — коли майстер перевів подих.
  touch() {
    if (this.isClosed) return;
    this.keepCopy();
    this.props.onStatus({ save: this.hasUnsaved() ? "waiting" : "saved", saveTrouble: null });
    clearTimeout(this.saving);
    const now = performance.now();
    this.waitingSince ??= now;
    this.saving = window.setTimeout(() => void this.flush(), Math.max(0, Math.min(SAVE_PAUSE_MS, this.waitingSince + SAVE_LIMIT_MS - now)));
  }

  flush = (): Promise<boolean> => {
    clearTimeout(this.saving);
    this.waitingSince = null;
    return this.enqueue(() => this.save());
  };

  /// Сигнал приходить і на власне збереження, тож читаємо чернетку не частіше, ніж раз на кілька секунд.
  noticeRemote() {
    if (this.pulling || this.isClosed) return;
    this.pulling = window.setTimeout(() => {
      this.pulling = 0;
      void this.enqueue(() => this.pull()).catch(() => undefined);
    }, PULL_PAUSE_MS);
  }

  resolve(id: string, choice: ConflictChoice, newId: string) {
    const conflict = this.conflicts.find((entry) => entry.id === id);
    if (!conflict) return;
    const { settings, nodes } = this.props.readDocument();
    const mine = nodes.find((node) => node.id === id) ?? null;
    this.conflicts = this.conflicts.filter((entry) => entry !== conflict);
    this.props.onStatus({ conflicts: this.conflicts });
    this.props.takeMerged({ settings, nodes: resolveConflict(nodes, { ...conflict, mine }, choice, newId) }, [id]);
    this.touch();
  }

  resolveSettings(choice: "mine" | "theirs") {
    const theirs = this.settingsConflict;
    if (!theirs) return;
    this.settingsConflict = null;
    this.props.onStatus({ settingsConflict: null });
    if (choice === "theirs") this.props.takeMerged({ ...this.props.readDocument(), settings: theirs }, []);
    this.touch();
  }

  async publish(isMovingActors = false): Promise<PublishResult> {
    if (!(await this.flush())) return { ok: false, reason: this.hasConflicts() ? "conflict" : "offline", problems: [] };
    return this.enqueue(async () => {
      const reply = await publishDraft(this.props.world, this.draftRevision, isMovingActors);
      if (reply.ok) captureGameEvent("game_world_published", {});
      if (reply.ok || reply.reason === "stale") await this.pull();
      return reply;
    }).catch(() => ({ ok: false, reason: "offline", problems: [] }) as const);
  }

  /// null — повернуто; рядок пояснює, чому ні. label — назва кроку в історії скасувань.
  async restore({ kind, id }: StoredWorld, label: string): Promise<string | null> {
    if (!(await this.flush())) return this.explainUnsaved("тож версію не чіпаємо");
    return this.enqueue(async () => {
      const reply = await (kind === "save" ? restoreSave : restoreVersion)(this.props.world, this.draftRevision, id);
      if (!reply.ok && reply.reason !== "conflict") return reply.message;
      await this.pull(reply.ok ? label : undefined);
      return reply.ok ? null : "Чернетка щойно змінилася. Перегляньте її й спробуйте ще раз.";
    }).catch(() => SILENT);
  }

  /// У збереження йде рівно те, що на екрані: спершу доїжджають незбережені правки.
  async keepVersion(label: string): Promise<WorldSaveReply | { ok: false; message: string }> {
    if (!(await this.flush())) return { ok: false, message: this.explainUnsaved("тож версію не створено") };
    return this.enqueue(async () => {
      const reply = await createSave(this.props.world, this.draftRevision, label);
      if (!reply.ok && reply.reason === "conflict") await this.pull();
      return reply;
    }).catch(() => ({ ok: false, message: SILENT }));
  }

  private explainUnsaved = (outcome: string) => (this.hasConflicts() ? "Спершу розвʼяжіть розбіжності чернетки." : `Не вдалося зберегти поточні правки, ${outcome}.`);

  /// Правки вкладок, яких уже нема: аварія, закритий браузер, зникла мережа. Копії живих сусідніх вкладок не чіпаємо.
  async recover(): Promise<{ returned: number; broken: number }> {
    const abandoned = await this.copy.listAbandoned();
    const returned = abandoned.reduce((sum, copy) => sum + this.adoptCopy(copy), 0);
    if (returned) {
      this.props.onStatus({ conflicts: this.conflicts, settingsConflict: this.settingsConflict });
      this.touch();
    }
    if (!returned || this.keepCopy()) for (const { key } of abandoned) dropCopy(key);
    return { returned, broken: abandoned.reduce((sum, { broken }) => sum + broken, 0) };
  }

  private adoptCopy({ edits, settings: kept, sent }: DraftCopy): number {
    const { settings, nodes } = this.props.readDocument();
    const known = new Map(nodes.map((node) => [node.id, node]));
    const lost = edits.filter(({ nodeId, doc }) => !isSameValue(known.get(nodeId) ?? null, doc));
    const isOwn = (nodeId: string, saved: WorldNode | null) => sent.some((batch) => batch.edits.some((edit) => edit.nodeId === nodeId && isSameValue(edit.doc, saved)));
    for (const { nodeId, baseRevision, doc } of lost) {
      const base = this.base.get(nodeId);
      const theirs = known.get(nodeId) ?? null;
      const isFresh = (base?.revision ?? null) === baseRevision || (baseRevision !== UNSETTLED_REVISION && isOwn(nodeId, base?.doc ?? null));
      if (!isFresh || !isSameValue(base?.doc ?? null, theirs)) this.conflicts = [...this.conflicts.filter(({ id }) => id !== nodeId), { id: nodeId, mine: doc, theirs }];
      if (doc) known.set(nodeId, doc);
      else known.delete(nodeId);
    }
    const merged = kept ? this.mergeTheirSettings(sent.some((batch) => isSameValue(batch.settings, settings)) ? settings : kept.base, kept.mine, settings, kept.theirs) : settings;
    const isSettingsLost = !isSameValue(merged, settings);
    if (lost.length || isSettingsLost) this.props.takeMerged({ settings: merged, nodes: [...known.values()] }, lost.map(({ nodeId }) => nodeId), "Повернення незбереженого");
    return lost.length + (isSettingsLost ? 1 : 0);
  }

  stop() {
    this.isStopped = true;
    clearTimeout(this.pulling);
    if (this.hasUnsaved()) void this.flush().catch(() => undefined);
    clearTimeout(this.saving);
    removeEventListener("beforeunload", this.guard);
    removeEventListener("online", this.retry);
    document.removeEventListener("visibilitychange", this.saveWhenHidden);
    void this.queue.then(this.copy.close);
  }

  hasUnsaved = () => this.isUncertain || this.listEdits().length > 0 || this.isSettingsChanged() || this.hasConflicts();
  private hasConflicts = () => this.conflicts.length > 0 || this.settingsConflict !== null;
  private listEdits = (waiting: readonly NodeConflict[] = []) => listDraftEdits(this.base, this.props.readDocument().nodes, new Set(waiting.map(({ id }) => id)));
  private isSettingsChanged = () => !isSameValue(this.props.readDocument().settings, this.baseSettings);

  private enqueue<Result>(task: () => Promise<Result>): Promise<Result> {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /// true — на сервері рівно те, що на екрані.
  private async save(): Promise<boolean> {
    try {
      while (!this.isClosed) {
        const edits = this.listEdits(this.conflicts).slice(0, DRAFT_EDITS_LIMIT);
        const settings = this.isSettingsChanged() && !this.settingsConflict ? this.props.readDocument().settings : undefined;
        if (!edits.length && !settings) {
          if (!this.isUncertain || this.isStopped) break;
          await this.pull();
          continue;
        }
        this.props.onStatus({ save: "saving" });
        this.isUncertain = true;
        this.sent = [...this.sent.slice(0, 1), { edits, settings: settings ?? null }];
        this.keepCopy();
        const reply = await saveDraft(this.props.world, { edits, ...(settings && { settings, settingsRevision: this.settingsRevision }) });
        this.isUncertain = false;
        if (!reply.ok) {
          if (reply.reason !== "conflict") return this.fail(reply.reason === "forbidden" ? CLOSED : { cause: reply.message }, reply.reason === "forbidden");
          /// Закритий редактор чернетку вже не читає: конфлікт чекатиме в копії браузера, а не в колі запитів.
          if (this.isStopped) return this.fail({ cause: "Обʼєкт тим часом змінили в іншій вкладці або інший майстер." });
          await this.pull();
          continue;
        }
        this.sent = [];
        this.base = acceptSaved(this.base, edits, reply.draftRevision);
        this.draftRevision = reply.draftRevision;
        if (settings) this.baseSettings = settings;
        this.settingsRevision = reply.settingsRevision ?? this.settingsRevision;
        this.props.onStatus({ draftRevision: this.draftRevision });
      }
    } catch (error) {
      const status = error instanceof WorldRequestError ? error.status : 0;
      if (status === 403 || status === 404) return this.fail(CLOSED, true);
      const isRefused = status === 400 || status === 413;
      if (isRefused) this.isUncertain = false;
      if (!this.isStopped && !isRefused) this.saving = window.setTimeout(this.retry, RETRY_PAUSE_MS);
      return this.fail(isRefused ? { cause: "Сервер не прийняв правку. Скасуйте останню дію — попередні збережено." } : OFFLINE);
    }
    if (this.hasConflicts()) this.keepCopy();
    else this.copy.drop();
    this.props.onStatus({ save: this.isClosed ? "closed" : this.hasConflicts() ? "waiting" : "saved", saveTrouble: null });
    return !this.isClosed && !this.hasConflicts();
  }

  private fail({ cause, kept, lost = FULL }: Trouble, isClosed = false): false {
    this.isClosed ||= isClosed;
    const place = this.keepCopy() ? kept : lost;
    this.props.onStatus({ save: isClosed ? "closed" : "failed", saveTrouble: place ? `${cause} ${place}` : cause });
    return false;
  }

  private async pull(stepLabel?: string) {
    const remote = await readDraft(this.props.world);
    if (this.isStopped) return;
    const document = this.props.readDocument();
    const known = claimSent(this.base, this.sent.flatMap(({ edits }) => edits), buildDraftBase(remote.nodes));
    if (this.sent.some(({ settings }) => isSameValue(settings, remote.settings))) this.baseSettings = remote.settings;
    this.sent = [];
    const nodes = mergeRemoteDraft(known, document.nodes, remote.nodes, this.conflicts);
    const settings = this.mergeTheirSettings(this.baseSettings, document.settings, remote.settings, this.settingsConflict);
    this.isUncertain = false;
    this.base = nodes.base;
    this.baseSettings = remote.settings;
    this.settingsRevision = remote.settingsRevision;
    this.draftRevision = remote.draftRevision;
    this.conflicts = nodes.conflicts;
    if (nodes.changed.length || !isSameValue(settings, document.settings)) this.props.takeMerged({ settings, nodes: nodes.nodes }, nodes.changed, stepLabel);
    this.props.onStatus({
      conflicts: this.conflicts, settingsConflict: this.settingsConflict, draftRevision: remote.draftRevision, publishedRevision: remote.publishedRevision, versions: remote.versions,
      /// Прочитали — ще не записали: відмову збереження знімає лише саме збереження.
      ...(!this.hasUnsaved() ? { save: "saved", saveTrouble: null } : this.hasConflicts() ? { save: "waiting" } : {}),
    });
  }

  /// Різні поля й поверхи зливаються самі. «Їхнє» в розбіжності — теж злите: мої зміни, про які не питаємо, воно не губить.
  private mergeTheirSettings(base: WorldSettings, mine: WorldSettings, theirs: WorldSettings, open: WorldSettings | null): WorldSettings {
    const { settings, isConflict } = mergeSettings(base, mine, theirs);
    const choice = isConflict || open ? mergeSettings(base, theirs, open ?? mine).settings : null;
    this.settingsConflict = isSameValue(choice, settings) ? null : choice;
    return settings;
  }

  private retry = () => { if (!this.isStopped && !this.isClosed && this.hasUnsaved()) void this.flush(); };
  private saveWhenHidden = () => { if (document.visibilityState === "hidden") this.retry(); };
  private guard = (event: BeforeUnloadEvent) => { if (this.hasUnsaved()) event.preventDefault(); };

  /// Розбіжність, на яку ще не відповіли, лишається розбіжністю і в копії: такої ревізії на сервері не буває.
  private keepCopy(): boolean {
    const waiting = new Set(this.conflicts.map(({ id }) => id));
    const edits = this.listEdits().map((edit) => (waiting.has(edit.nodeId) ? { ...edit, baseRevision: UNSETTLED_REVISION } : edit));
    const settings = this.isSettingsChanged() || this.settingsConflict ? { base: this.baseSettings, mine: this.props.readDocument().settings, theirs: this.settingsConflict } : null;
    this.isKept = this.copy.write({ edits, settings, sent: this.sent });
    return this.isKept;
  }
}
