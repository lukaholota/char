import { findOwnSoundFile, isOwnSoundKey, type AmbientSoundKey, type OwnSoundKey, type SoundEffectKey } from "@/rules/game-atmosphere";
import { MAX_TRACK_SECONDS } from "@/rules/scene-tracks";
import { findAudioContext, UNLOCK_EVENTS } from "./play-roll-chime";

export type AmbientLayer = { setVolume: (volume: number) => void; stop: () => void };

const SILENCE = 0.0001;
const SHORT_SOUND_SECONDS = 15;
const CACHED_SHORT_SOUNDS = 16;
const decoded = new Map<string, Promise<AudioBuffer | null>>();

const findOwnSoundUrl = (key: OwnSoundKey) => `/${findOwnSoundFile(key)}`;
const findEffectUrl = (key: SoundEffectKey | OwnSoundKey) => (isOwnSoundKey(key) ? findOwnSoundUrl(key) : `/sounds/effects/${key}.mp3`);

export const playSoundEffect = (key: SoundEffectKey | OwnSoundKey, volume: number) => playSoundFile(findEffectUrl(key), volume);
export const findAmbientUrl = (key: AmbientSoundKey | OwnSoundKey) => (isOwnSoundKey(key) ? findOwnSoundUrl(key) : `/sounds/ambience/${key}.mp3`);
export const startAmbientLayer = (key: AmbientSoundKey | OwnSoundKey, volume: number) => (isOwnSoundKey(key) ? startLoopedTrack(key, volume) : startLoopedSound(findAmbientUrl(key), volume));

/// Safari не розкодовує M4A від ffmpeg, доки контейнер позначено «M4A », а не «mp42».
export function decodeSound(audio: BaseAudioContext, bytes: ArrayBuffer): Promise<AudioBuffer> {
  const header = new Uint8Array(bytes).subarray(4, 12);
  if (String.fromCharCode(...header) === "ftypM4A ") header.set(new TextEncoder().encode("mp42"), 4);
  return audio.decodeAudioData(bytes);
}

/// Розкодовану хвилину фону (~20 МБ) не тримаємо в памʼяті після вимкнення: на iPhone вкладка від цього перезавантажується.
function loadSound(audio: AudioContext, url: string): Promise<AudioBuffer | null> {
  const cached = decoded.get(url);
  if (cached) return cached;
  const loading = fetch(url)
    .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(String(response.status)))))
    .then((bytes) => decodeSound(audio, bytes))
    .then((buffer) => {
      if (buffer.duration > SHORT_SOUND_SECONDS) decoded.delete(url);
      return buffer;
    })
    .catch(() => {
      decoded.delete(url);
      return null;
    });
  decoded.set(url, loading);
  if (decoded.size > CACHED_SHORT_SOUNDS) decoded.delete(decoded.keys().next().value!);
  return loading;
}

function playSoundFile(url: string, volume: number) {
  const audio = findAudioContext();
  if (!audio || audio.state !== "running" || volume <= 0) return;
  void loadSound(audio, url).then((buffer) => {
    if (!buffer) return;
    const out = audio.createGain();
    out.gain.value = volume;
    out.connect(audio.destination);
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(out);
    source.onended = () => out.disconnect();
    source.start();
  });
}

function startLoopedSound(url: string, volume: number): AmbientLayer | null {
  const audio = findAudioContext();
  if (!audio) return null;
  const out = audio.createGain();
  out.gain.setValueAtTime(SILENCE, audio.currentTime);
  out.connect(audio.destination);
  let level = volume;
  let source: AudioBufferSourceNode | null = null;
  let isStopped = false;
  void loadSound(audio, url).then((buffer) => {
    if (!buffer || isStopped) return;
    source = audio.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(out);
    source.start(0, Math.random() * buffer.duration);
    out.gain.linearRampToValueAtTime(level, audio.currentTime + 1.5);
  });
  return {
    setVolume: (next) => {
      level = next;
      if (source) out.gain.setTargetAtTime(next, audio.currentTime, 0.2);
    },
    stop: () => {
      isStopped = true;
      out.gain.cancelScheduledValues(audio.currentTime);
      out.gain.setTargetAtTime(SILENCE, audio.currentTime, 0.3);
      source?.stop(audio.currentTime + 1.5);
      setTimeout(() => out.disconnect(), 1800);
    },
  };
}

type TrackPlayState = { offset: number; isLooped: boolean; isShort: boolean; volume: number };
export type SceneTrackPlayer = { sync: (state: TrackPlayState) => void; stop: () => void };

const DRIFT_SECONDS = 1.5;
const durations = new Map<OwnSoundKey, Promise<number | null>>();
const waitingForTap = new Set<() => void>();
let isListeningForTaps = false;

/// iPhone дозволяє <audio>.play() лише в жесті, тож трек, що мав грати, рушає з найближчим дотиком.
function retryTracksOnTap() {
  if (isListeningForTaps) return;
  isListeningForTaps = true;
  const retry = () => waitingForTap.forEach((apply) => apply());
  for (const type of UNLOCK_EVENTS) window.addEventListener(type, retry, { capture: true });
}

export const startSceneTrack = (key: OwnSoundKey, state: TrackPlayState) => (state.isShort ? startShortTrack : startLongTrack)(key, state);

/// Короткий звук розкодовуємо цілком: <audio> на iPhone гравця мовчав би до дотику, коли ефект уже минув.
function startShortTrack(key: OwnSoundKey, state: TrackPlayState): SceneTrackPlayer | null {
  const audio = findAudioContext();
  if (!audio) return null;
  const out = audio.createGain();
  out.gain.value = state.volume;
  out.connect(audio.destination);
  let wanted = state;
  let zeroAt = performance.now() - state.offset * 1000;
  let buffer: AudioBuffer | null = null;
  let source: AudioBufferSourceNode | null = null;
  let isStopped = false;
  const play = () => {
    source?.stop();
    source = null;
    if (!buffer || (audio.state !== "running" && !wanted.isLooped)) return;
    const started = audio.createBufferSource();
    started.buffer = buffer;
    started.loop = wanted.isLooped;
    started.connect(out);
    started.onended = () => {
      if (source === started) source = null;
    };
    started.start(0, wanted.offset < DRIFT_SECONDS ? 0 : Math.min(wanted.offset, buffer.duration));
    source = started;
  };
  void loadSound(audio, findOwnSoundUrl(key)).then((loaded) => {
    buffer = loaded;
    if (!isStopped) play();
  });
  return {
    sync: (next) => {
      const nextZeroAt = performance.now() - next.offset * 1000;
      const gap = buffer ? (Math.abs(nextZeroAt - zeroAt) / 1000) % buffer.duration : 0;
      const isSameRun = buffer !== null && Math.min(gap, buffer.duration - gap) < DRIFT_SECONDS;
      wanted = next;
      zeroAt = nextZeroAt;
      out.gain.setTargetAtTime(next.volume, audio.currentTime, 0.15);
      if (source) source.loop = next.isLooped;
      if (buffer && !(source && isSameRun) && next.offset < buffer.duration) play();
    },
    stop: () => {
      isStopped = true;
      out.gain.setTargetAtTime(SILENCE, audio.currentTime, 0.15);
      source?.stop(audio.currentTime + 0.6);
      setTimeout(() => out.disconnect(), 800);
    },
  };
}

/// Довгий трек стримить <audio>: розкодований 5-хвилинний файл зайняв би ~120 МБ, а перемотка в нього вбудована.
/// Гучність — через Web Audio, бо iPhone ігнорує element.volume.
function startLongTrack(key: OwnSoundKey, state: TrackPlayState): SceneTrackPlayer | null {
  const audio = findAudioContext();
  if (!audio) return null;
  const element = new Audio(findOwnSoundUrl(key));
  element.preload = "auto";
  const out = audio.createGain();
  out.gain.value = SILENCE;
  out.connect(audio.destination);
  audio.createMediaElementSource(element).connect(out);
  let wanted = state;
  let syncedAt = performance.now();
  let isStopped = false;
  const apply = () => {
    element.loop = wanted.isLooped;
    out.gain.setTargetAtTime(Math.max(SILENCE, wanted.volume), audio.currentTime, 0.15);
    if (element.readyState < HTMLMediaElement.HAVE_METADATA) return;
    const offset = wanted.offset + (performance.now() - syncedAt) / 1000;
    const target = wanted.isLooped && element.duration ? offset % element.duration : offset;
    if (Math.abs(element.currentTime - target) > DRIFT_SECONDS) element.currentTime = target;
    if (element.paused) void element.play().then(() => waitingForTap.delete(apply), () => !isStopped && waitingForTap.add(apply));
  };
  element.addEventListener("loadedmetadata", apply);
  retryTracksOnTap();
  apply();
  return {
    sync: (state) => {
      wanted = state;
      syncedAt = performance.now();
      apply();
    },
    stop: () => {
      isStopped = true;
      waitingForTap.delete(apply);
      out.gain.setTargetAtTime(SILENCE, audio.currentTime, 0.15);
      setTimeout(() => {
        element.pause();
        element.removeAttribute("src");
        element.load();
        out.disconnect();
      }, 600);
    },
  };
}

/// Свій звук буває на кілька хвилин, тож стримиться, а не розкодовується.
function startLoopedTrack(key: OwnSoundKey, volume: number): AmbientLayer | null {
  const startedAt = performance.now();
  const readState = (level: number) => ({ offset: (performance.now() - startedAt) / 1000, isLooped: true, isShort: false, volume: level });
  const track = startLongTrack(key, readState(volume));
  return track && { setVolume: (next) => track.sync(readState(next)), stop: track.stop };
}

const DURATION_TIMEOUT_MS = 15_000;

export function readAudioDuration(url: string): Promise<number | null> {
  return new Promise((resolve) => {
    const element = new Audio();
    element.preload = "metadata";
    element.onloadedmetadata = () => resolve(Number.isFinite(element.duration) && element.duration > 0 ? element.duration : null);
    element.onerror = () => resolve(null);
    element.src = url;
    setTimeout(() => resolve(null), DURATION_TIMEOUT_MS);
  });
}

export function measureTrackDuration(key: OwnSoundKey): Promise<number | null> {
  const known = durations.get(key);
  if (known) return known;
  const measuring = readAudioDuration(findOwnSoundUrl(key)).then((duration) => (duration && duration <= MAX_TRACK_SECONDS ? duration : null));
  durations.set(key, measuring);
  return measuring;
}
