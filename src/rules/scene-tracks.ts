export const TRACK_END_MODES = ["loop", "next", "stop"] as const;
export type TrackEndMode = (typeof TRACK_END_MODES)[number];
/// startedAt — мс епохи, коли трек був би на нулі; pausedAt — секунда паузи; обидва null — трек зупинено.
export type TrackState = { onEnd: TrackEndMode; startedAt: number | null; pausedAt: number | null; duration: number | null };
export type TrackPlayback = { isPlaying: boolean; offset: number };
type Track = { key: string; track?: TrackState };

export const MAX_TRACK_SECONDS = 3 * 60 * 60;
const SHORT_TRACK_SECONDS = 25;
const LATE_SECONDS = 3;
/// Старий шар «Фоном» без стану грав по колу з будь-якого місця — так і лишається.
const LEGACY_TRACK: TrackState = { onEnd: "loop", startedAt: 0, pausedAt: null, duration: null };

/// Трек без відомої довжини не може передати гру далі, тож грає по колу.
export const isTrackLooped = (track: TrackState) => !track.duration || track.onEnd === "loop";

export const isShortTrack = (duration: number | null): duration is number => duration !== null && duration < SHORT_TRACK_SECONDS;

const isOptionalNumber = (raw: unknown, max: number): raw is number | null | undefined => raw == null || (typeof raw === "number" && Number.isFinite(raw) && raw >= 0 && raw <= max);

export function parseTrackState(raw: unknown): TrackState | null {
  if (raw === undefined) return LEGACY_TRACK;
  if (typeof raw !== "object" || raw === null) return null;
  const { onEnd, startedAt, pausedAt, duration } = raw as Record<string, unknown>;
  if (!TRACK_END_MODES.includes(onEnd as TrackEndMode)) return null;
  if (!isOptionalNumber(startedAt, Number.MAX_SAFE_INTEGER) || !isOptionalNumber(pausedAt, MAX_TRACK_SECONDS) || !isOptionalNumber(duration, MAX_TRACK_SECONDS) || duration === 0) return null;
  return { onEnd: onEnd as TrackEndMode, startedAt: startedAt ?? null, pausedAt: startedAt == null ? (pausedAt ?? null) : null, duration: duration ?? null };
}

/// Що грає зараз і з якої секунди. Трек із «далі» по закінченні передає гру наступному треку списку, тож кожен
/// пристрій рахує плейлист сам, без диригента. changesAt — найближча мить, коли відповідь зміниться.
export function findTrackPlayback(layers: Track[], now: number): { tracks: Map<string, TrackPlayback>; changesAt: number | null } {
  const playing = new Map<string, { offset: number; since: number }>();
  let changesAt: number | null = null;
  layers.forEach((layer, index) => {
    if (layer.track?.startedAt == null) return;
    const current = followChain(layers, index, layer.track.startedAt, now);
    if (!current) return;
    const known = playing.get(current.key);
    if (!known || current.since > known.since) playing.set(current.key, current);
    if (current.endsAt !== null) changesAt = Math.min(changesAt ?? Infinity, current.endsAt);
  });
  const tracks = new Map<string, TrackPlayback>();
  for (const layer of layers) {
    if (!layer.track) continue;
    const current = playing.get(layer.key);
    tracks.set(layer.key, current ? { isPlaying: true, offset: current.offset } : { isPlaying: false, offset: layer.track.pausedAt ?? 0 });
  }
  return { tracks, changesAt };
}

/// Зміна доходить до гравця із запізненням, тож короткий звук дограє в нього сам, а не обривається, щойно закінчився в майстра.
export function findLateOffset(track: TrackState, now: number): number | null {
  if (track.onEnd !== "stop" || track.startedAt === null || !isShortTrack(track.duration)) return null;
  const offset = (now - track.startedAt) / 1000;
  return offset < track.duration + LATE_SECONDS ? offset : null;
}

function followChain(layers: Track[], start: number, startedAt: number, now: number) {
  let index = start;
  let since = startedAt;
  for (let step = 0; step <= layers.length * 2 + 1; step++) {
    const { key, track } = layers[index];
    const elapsed = Math.max(0, (now - since) / 1000);
    if (!track?.duration || isTrackLooped(track)) return { key, offset: track?.duration ? elapsed % track.duration : elapsed, since, endsAt: null };
    if (elapsed < track.duration) return { key, offset: elapsed, since, endsAt: since + track.duration * 1000 };
    if (track.onEnd === "stop") return null;
    since += track.duration * 1000;
    index = findNextTrackIndex(layers, index);
    if (index === start) since += Math.floor((now - since) / (since - startedAt)) * (since - startedAt);
  }
  return null;
}

function findNextTrackIndex(layers: Track[], index: number): number {
  for (let step = 1; step <= layers.length; step++) {
    const next = (index + step) % layers.length;
    if (layers[next].track) return next;
  }
  return index;
}

/// Перед будь-якою зміною фіксуємо, що грає зараз: інакше плейлист, який уже перейшов далі, відкотився б назад.
export function settleTracks<T extends Track>(layers: T[], now: number): T[] {
  const { tracks } = findTrackPlayback(layers, now);
  return layers.map((layer) => {
    const playback = tracks.get(layer.key);
    if (!layer.track || !playback) return layer;
    if (playback.isPlaying) return { ...layer, track: { ...layer.track, startedAt: now - playback.offset * 1000, pausedAt: null } };
    return { ...layer, track: { ...layer.track, startedAt: null } };
  });
}

function changeTrack<T extends Track>(layers: T[], key: string, now: number, change: (track: TrackState, playback: TrackPlayback) => Partial<TrackState>): T[] {
  const settled = settleTracks(layers, now);
  const { tracks } = findTrackPlayback(settled, now);
  return settled.map((layer) => (layer.key === key && layer.track ? { ...layer, track: { ...layer.track, ...change(layer.track, tracks.get(key)!) } } : layer));
}

export const playTrack = <T extends Track>(layers: T[], key: string, now: number) => changeTrack(layers, key, now, (track, playback) => (playback.isPlaying ? {} : { startedAt: now - (track.pausedAt ?? 0) * 1000, pausedAt: null }));
export const pauseTrack = <T extends Track>(layers: T[], key: string, now: number) => changeTrack(layers, key, now, (_, playback) => ({ startedAt: null, pausedAt: playback.offset }));
export const stopTrack = <T extends Track>(layers: T[], key: string, now: number) => changeTrack(layers, key, now, () => ({ startedAt: null, pausedAt: null }));
export const setTrackEnd = <T extends Track>(layers: T[], key: string, onEnd: TrackEndMode, now: number) => changeTrack(layers, key, now, () => ({ onEnd }));

export function seekTrack<T extends Track>(layers: T[], key: string, seconds: number, now: number): T[] {
  return changeTrack(layers, key, now, (track, playback) => {
    const at = Math.max(0, Math.min(track.duration ?? MAX_TRACK_SECONDS, seconds));
    return playback.isPlaying ? { startedAt: now - at * 1000 } : { pausedAt: at };
  });
}

/// Порядок має сенс лише між своїми треками: «далі» перескакує вбудовані фони.
export function moveTrack<T extends Track>(layers: T[], key: string, step: -1 | 1, now: number): T[] {
  const settled = settleTracks(layers, now);
  const tracks = settled.filter((layer) => layer.track);
  const from = tracks.findIndex((layer) => layer.key === key);
  const to = from + step;
  if (from < 0 || to < 0 || to >= tracks.length) return layers;
  const [a, b] = [settled.indexOf(tracks[from]), settled.indexOf(tracks[to])];
  const moved = [...settled];
  [moved[a], moved[b]] = [moved[b], moved[a]];
  return moved;
}

export function fillTrackDurations<T extends Track>(layers: T[], durations: ReadonlyMap<string, number>): T[] {
  return layers.map((layer) => (layer.track && layer.track.duration === null && durations.has(layer.key) ? { ...layer, track: { ...layer.track, duration: durations.get(layer.key)! } } : layer));
}

export function formatTrackTime(seconds: number): string {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
