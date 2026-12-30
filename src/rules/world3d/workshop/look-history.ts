/// tag — назва повзунка, який зараз тягнуть: увесь рух стає одним кроком скасування.
export type LookHistory<Look> = { past: readonly Look[]; now: Look; future: readonly Look[]; tag: string | null };
const STEPS_KEPT = 60;

export const startHistory = <Look>(now: Look): LookHistory<Look> => ({ past: [], now, future: [], tag: null });

export const recordLook = <Look>(history: LookHistory<Look>, now: Look, tag: string | null = null): LookHistory<Look> =>
  tag !== null && tag === history.tag ? { ...history, now, future: [] } : { past: [...history.past, history.now].slice(-STEPS_KEPT), now, future: [], tag };

export const endStroke = <Look>(history: LookHistory<Look>): LookHistory<Look> => (history.tag === null ? history : { ...history, tag: null });

export function undoLook<Look>({ past, now, future }: LookHistory<Look>): LookHistory<Look> {
  return past.length ? { past: past.slice(0, -1), now: past[past.length - 1], future: [now, ...future], tag: null } : { past, now, future, tag: null };
}

export function redoLook<Look>({ past, now, future }: LookHistory<Look>): LookHistory<Look> {
  const [next, ...rest] = future;
  return future.length ? { past: [...past, now], now: next, future: rest, tag: null } : { past, now, future, tag: null };
}
