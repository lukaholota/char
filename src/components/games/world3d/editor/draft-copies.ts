import type { WorldSettings } from "@/rules/world3d/nodes";
import { parseWorldNode, parseWorldSettings } from "@/rules/world3d/parse";
import type { DraftEdit } from "@/rules/world3d/protocol";

/// Налаштування разом із базою, від якої їх правили. theirs — розбіжність, на яку майстер ще не відповів.
export type SettingsCopy = { base: WorldSettings; mine: WorldSettings; theirs: WorldSettings | null };
/// Надіслане без відповіді: сервер міг його й записати.
export type SentDraft = { edits: DraftEdit[]; settings: WorldSettings | null };
export type DraftCopy = { edits: DraftEdit[]; settings: SettingsCopy | null; sent: SentDraft[] };
/// broken — скільки правок копії вже не прочитати.
export type FoundCopy = DraftCopy & { key: string; broken: number };

/// Браузер буває спільний: чужої чернетки наступний обліковий запис не бачить.
const buildPrefix = (userId: number, sceneId: number) => `world3d:draft:${userId}:${sceneId}:`;

/// Копія незбереженого однієї вкладки. Замок тримає її за живою вкладкою, а браузер відпускає його навіть після аварії.
export class TabCopy {
  readonly key: string;
  private readonly prefix: string;
  private release: () => void = () => undefined;

  constructor(userId: number, sceneId: number) {
    this.prefix = buildPrefix(userId, sceneId);
    this.key = `${this.prefix}${crypto.randomUUID()}`;
    const isReleased = new Promise<void>((resolve) => { this.release = resolve; });
    void navigator.locks?.request(this.key, () => isReleased).catch(() => undefined);
  }

  /// false — сховище повне або закрите: лишається тільки попередження перед виходом.
  write(copy: DraftCopy): boolean {
    try {
      localStorage.setItem(this.key, JSON.stringify(copy));
      return true;
    } catch {
      return false;
    }
  }

  drop = () => dropCopy(this.key);
  close = () => this.release();

  /// Без Web Locks живу вкладку не відрізнити: заберемо і її копію, та нічого не згубиться — правки поїдуть на сервер звідси.
  async listAbandoned(): Promise<FoundCopy[]> {
    const locks = await navigator.locks?.query().catch(() => null);
    const alive = new Set([this.key, ...(locks?.held ?? []).map(({ name }) => name)]);
    return listKeys(this.prefix).filter((key) => !alive.has(key)).map(readCopy);
  }
}

export function dropCopy(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /// Нічого прибирати.
  }
}

function listKeys(prefix: string): string[] {
  try {
    return Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)).filter((key): key is string => key?.startsWith(prefix) ?? false).sort();
  } catch {
    return [];
  }
}

function readCopy(key: string): FoundCopy {
  try {
    const kept = JSON.parse(localStorage.getItem(key) ?? "") as { edits: DraftEdit[]; settings: Record<keyof SettingsCopy, unknown> | null; sent?: { edits: DraftEdit[]; settings: unknown }[] };
    const edits = readEdits(kept.edits);
    const settings = kept.settings && readSettings(kept.settings);
    const sent = (kept.sent ?? []).map((batch) => ({ edits: readEdits(batch.edits), settings: parseWorldSettings(batch.settings) }));
    return { key, edits, settings, sent, broken: kept.edits.length - edits.length + (kept.settings && !settings ? 1 : 0) };
  } catch {
    return { key, edits: [], settings: null, sent: [], broken: 1 };
  }
}

const readEdits = (edits: readonly DraftEdit[]): DraftEdit[] => edits.flatMap((edit) => {
  const doc = edit.doc && parseWorldNode(edit.doc);
  return edit.doc && !doc ? [] : [{ ...edit, doc }];
});

function readSettings(kept: Record<keyof SettingsCopy, unknown>): SettingsCopy | null {
  const [base, mine] = [parseWorldSettings(kept.base), parseWorldSettings(kept.mine)];
  return base && mine ? { base, mine, theirs: kept.theirs ? parseWorldSettings(kept.theirs) : null } : null;
}
