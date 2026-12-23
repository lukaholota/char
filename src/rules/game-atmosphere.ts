import { parseHexColor } from "./map-colors";
import { isShortTrack, parseTrackState, playTrack, settleTracks, type TrackState } from "./scene-tracks";

export const SCENE_WEATHERS = ["none", "rain", "storm", "snow", "blizzard", "fog"] as const;
export const SCENE_TINTS = ["none", "sunset", "night", "ethereal", "feywild", "shadowfell", "infernal", "custom"] as const;
/// Файли лежать у public/sounds/effects і public/sounds/ambience під цими ж назвами.
export const SOUND_EFFECTS = ["explosion", "thunder", "shot", "horn", "fah"] as const;
export const AMBIENT_SOUNDS = ["rain", "fire", "tavern", "cave", "sea", "battle"] as const;

export type SceneWeather = (typeof SCENE_WEATHERS)[number];
export type SceneTint = (typeof SCENE_TINTS)[number];
export type SoundEffectKey = (typeof SOUND_EFFECTS)[number];
export type AmbientSoundKey = (typeof AMBIENT_SOUNDS)[number];
/// Відсотки: швидкість погоди від звичайної, сила відтінку від його звичайної непрозорості. Колір null — природний.
export type SceneAtmosphere = { weather: SceneWeather; weatherSpeed: number; weatherColor: string | null; tint: SceneTint; tintColor: string | null; tintStrength: number };
/// Свій звук майстра: uuid файлу в R2, тож гравцям не треба питати бібліотеку майстра, щоб його зіграти.
export type OwnSoundKey = `own:${string}`;
export type AmbienceLayer = { key: AmbientSoundKey | OwnSoundKey; volume: number; track?: TrackState };

export const ATMOSPHERE_LIMITS = {
  weatherSpeed: { min: 25, max: 300, step: 25 },
  tintStrength: { min: 20, max: 150, step: 10 },
} as const;
export const DEFAULT_ATMOSPHERE: SceneAtmosphere = { weather: "none", weatherSpeed: 100, weatherColor: null, tint: "none", tintColor: null, tintStrength: 100 };

export const AMBIENCE_LIMITS = {
  layers: 12,
  volume: { min: 5, max: 100 },
} as const;
export const OWN_SOUND_LIMITS = { perUser: 20, bytes: 5 * 1024 * 1024, nameLength: 40 } as const;
const OWN_SOUND_KEY = /^own:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const DEFAULT_LAYER_VOLUME = 60;

const isOneOf = <T extends string>(options: readonly T[], value: unknown): value is T => typeof value === "string" && (options as readonly string[]).includes(value);

const isPercent = (raw: unknown, { min, max }: { min: number; max: number }): raw is number => Number.isInteger(raw) && (raw as number) >= min && (raw as number) <= max;
const isOptionalColor = (raw: unknown) => raw === null || parseHexColor(raw) !== null;

/// Свій відтінок без кольору нічого не фарбує, тож такий запит відхиляємо.
export function parseSceneAtmosphere(raw: unknown): SceneAtmosphere | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { weather, weatherSpeed, weatherColor, tint, tintColor, tintStrength } = raw as Record<string, unknown>;
  if (!isOneOf(SCENE_WEATHERS, weather) || !isOneOf(SCENE_TINTS, tint)) return null;
  if (!isPercent(weatherSpeed, ATMOSPHERE_LIMITS.weatherSpeed) || !isPercent(tintStrength, ATMOSPHERE_LIMITS.tintStrength)) return null;
  if (!isOptionalColor(weatherColor) || !isOptionalColor(tintColor) || (tint === "custom" && tintColor === null)) return null;
  return { weather, weatherSpeed, weatherColor: parseHexColor(weatherColor), tint, tintColor: parseHexColor(tintColor), tintStrength };
}

type AtmosphereRow = { weather: string; weatherSpeed: number; weatherColor: string | null; tint: string; tintColor: string | null; tintStrength: number };

export function readSceneAtmosphere(row: AtmosphereRow | null | undefined): SceneAtmosphere {
  return (row && parseSceneAtmosphere(row)) ?? DEFAULT_ATMOSPHERE;
}

export const isAmbientSoundKey = (raw: unknown): raw is AmbientSoundKey => isOneOf(AMBIENT_SOUNDS, raw);
export const isSoundEffectKey = (raw: unknown): raw is SoundEffectKey => isOneOf(SOUND_EFFECTS, raw);
export const isOwnSoundKey = (raw: unknown): raw is OwnSoundKey => typeof raw === "string" && OWN_SOUND_KEY.test(raw);
export const isSceneSoundKey = (raw: unknown): raw is SoundEffectKey | OwnSoundKey => isSoundEffectKey(raw) || isOwnSoundKey(raw);
export const buildOwnSoundKey = (fileId: string) => `own:${fileId}` as OwnSoundKey;
export const findOwnSoundFile = (key: OwnSoundKey) => `scene-sounds/${key.slice("own:".length)}`;
export const findOwnSoundKeys = (layers: AmbienceLayer[]) => layers.map((layer) => layer.key).filter(isOwnSoundKey);

export function readOwnSoundName(fileName: string): string {
  const name = fileName.replace(/\.[^.]*$/, "").replace(/[_-]+/g, " ").trim().slice(0, OWN_SOUND_LIMITS.nameLength).trim();
  return name || "Свій звук";
}

/// Зіпсований або застарілий шар просто випадає: фон не має ламати сцену.
export function readAmbience(raw: unknown): AmbienceLayer[] {
  if (!Array.isArray(raw)) return [];
  const layers: AmbienceLayer[] = [];
  for (const item of raw) {
    const layer = parseAmbienceLayer(item);
    if (layer && !layers.some((existing) => existing.key === layer.key)) layers.push(layer);
  }
  return layers.slice(0, AMBIENCE_LIMITS.layers);
}

/// Фон свій у кожної сцени, а треки — спільні для кампанії: перемикання мапи музику не перериває.
export function joinCampaignTracks(sceneAmbience: unknown, campaignTracks: unknown): AmbienceLayer[] {
  const { loops } = splitCampaignTracks(readAmbience(sceneAmbience));
  const { tracks } = splitCampaignTracks(readAmbience(campaignTracks));
  return [...loops.slice(0, AMBIENCE_LIMITS.layers - tracks.length), ...tracks];
}

export function splitCampaignTracks(layers: AmbienceLayer[]) {
  return { tracks: layers.filter((layer) => layer.track), loops: layers.filter((layer) => !layer.track) };
}

export function parseAmbience(raw: unknown): AmbienceLayer[] | null {
  if (!Array.isArray(raw) || raw.length > AMBIENCE_LIMITS.layers) return null;
  const layers = readAmbience(raw);
  return layers.length === raw.length ? layers : null;
}

function parseAmbienceLayer(raw: unknown): AmbienceLayer | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { key, volume, track } = raw as Record<string, unknown>;
  if (!(isAmbientSoundKey(key) || isOwnSoundKey(key)) || typeof volume !== "number" || !Number.isFinite(volume)) return null;
  const layer = { key, volume: Math.round(Math.min(AMBIENCE_LIMITS.volume.max, Math.max(AMBIENCE_LIMITS.volume.min, volume))) };
  if (!isOwnSoundKey(key)) return layer;
  const state = parseTrackState(track);
  return state ? { ...layer, track: state } : null;
}

export function toggleAmbienceLayer(layers: AmbienceLayer[], key: AmbientSoundKey): AmbienceLayer[] {
  if (layers.some((layer) => layer.key === key)) return layers.filter((layer) => layer.key !== key);
  return layers.length < AMBIENCE_LIMITS.layers ? [...layers, { key, volume: DEFAULT_LAYER_VOLUME }] : layers;
}

/// Плейлист перед зміною фіксуємо, щоб він не відкотився назад.
export const removeTrack = (layers: AmbienceLayer[], key: OwnSoundKey, now: number) => settleTracks(layers, now).filter((layer) => layer.key !== key);

/// Короткий звук грає один раз, довгий — по колу; далі майстер міняє це на картці треку.
export function startTrack(layers: AmbienceLayer[], key: OwnSoundKey, duration: number | null, now: number): AmbienceLayer[] {
  if (layers.some((layer) => layer.key === key)) return playTrack(layers, key, now);
  const kept = dropFinishedShortTracks(settleTracks(layers, now));
  if (kept.length >= AMBIENCE_LIMITS.layers) return layers;
  const isShort = isShortTrack(duration);
  return [...kept, { key, volume: isShort ? AMBIENCE_LIMITS.volume.max : DEFAULT_LAYER_VOLUME, track: { onEnd: isShort ? "stop" : "loop", startedAt: now, pausedAt: null, duration } }];
}

/// Інакше кожен зіграний ефект лишав би на сцені картку; плейлист із «Далі» не чіпаємо.
function dropFinishedShortTracks(settled: AmbienceLayer[]): AmbienceLayer[] {
  if (settled.some(({ track }) => track?.onEnd === "next")) return settled;
  return settled.filter(({ track }) => !track || track.onEnd !== "stop" || !isShortTrack(track.duration) || track.startedAt !== null || track.pausedAt !== null);
}
