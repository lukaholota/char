"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { create } from "zustand";
import { findAudioContext } from "@/lib/components/game/play-roll-chime";
import { startAmbientLayer, startSceneTrack, type AmbientLayer, type SceneTrackPlayer } from "@/lib/components/game/scene-sounds";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { isOwnSoundKey, type AmbienceLayer, type AmbientSoundKey, type OwnSoundKey } from "@/rules/game-atmosphere";
import { findLateOffset, findTrackPlayback, isShortTrack, isTrackLooped } from "@/rules/scene-tracks";
import type { GameSessionView } from "@/server/db/game-sessions";
import { useOptimistic } from "./optimistic-values";

export const findAmbienceKey = (sceneId: number | null) => `ambience:${sceneId}`;
/// Поки майстер тягне повзунок, гучність міняється лише в нього; кімнаті йде одна зміна після відпускання.
const useVolumePreview = create<Record<string, number>>(() => ({}));
export function previewLayerVolume(key: string, volume: number | null) {
  useVolumePreview.setState((preview) => {
    const { [key]: _dropped, ...rest } = preview;
    return volume === null ? rest : { ...rest, [key]: volume };
  }, true);
}
export const dropVolumePreviews = () => useVolumePreview.setState({}, true);

export const useAmbienceLayers = (view: GameSessionView) => useOptimistic<AmbienceLayer[]>(findAmbienceKey(view.viewedSceneId), view.ambience);

/// Звук грає, поки відкрита кімната, на будь-якій вкладці; перемикання сцени міняє фон плавно, а треки грають далі.
/// Окремий компонент: повзунок гучності перемальовує лише його, а не всю кімнату.
export function SceneAmbience({ view }: { view: GameSessionView }) {
  const layers = useAmbienceLayers(view);
  const volume = useGameSessionStore((state) => state.sceneVolume) / 100;
  const tick = useTrackClock(layers).tick;
  const preview = useVolumePreview();
  const loops = useRef(new Map<AmbientSoundKey, AmbientLayer>());
  const tracks = useRef(new Map<OwnSoundKey, SceneTrackPlayer>());
  useEffect(() => {
    const audible = volume > 0 ? layers : [];
    const now = Date.now();
    const playback = findTrackPlayback(layers, now).tracks;
    const wantedLoops = new Map<AmbientSoundKey, number>();
    const wantedTracks = new Map<OwnSoundKey, TrackSync>();
    for (const { key, volume: shared, track } of audible) {
      const level = preview[key] ?? shared;
      if (!isOwnSoundKey(key)) wantedLoops.set(key, (level / 100) * volume);
      if (!isOwnSoundKey(key) || !track) continue;
      const current = playback.get(key)!;
      const offset = current.isPlaying ? current.offset : findLateOffset(track, now);
      if (offset !== null) wantedTracks.set(key, { offset, isLooped: isTrackLooped(track), isShort: isShortTrack(track.duration), volume: (level / 100) * volume });
    }
    syncPlayers(loops.current, wantedLoops, startAmbientLayer, (layer, level) => layer.setVolume(level));
    syncPlayers(tracks.current, wantedTracks, startSceneTrack, (track, state) => track.sync(state));
  }, [layers, volume, tick, preview]);
  useEffect(() => {
    const [runningLoops, runningTracks] = [loops.current, tracks.current];
    return () => {
      [...runningLoops.values(), ...runningTracks.values()].forEach((player) => player.stop());
      runningLoops.clear();
      runningTracks.clear();
    };
  }, []);
  return null;
}

function syncPlayers<K, S, P extends { stop: () => void }>(running: Map<K, P>, wanted: Map<K, S>, start: (key: K, state: S) => P | null, update: (player: P, state: S) => void) {
  for (const [key, player] of running) {
    if (wanted.has(key)) continue;
    player.stop();
    running.delete(key);
  }
  for (const [key, state] of wanted) {
    const player = running.get(key);
    if (player) update(player, state);
    else {
      const started = start(key, state);
      if (started) running.set(key, started);
    }
  }
}

type TrackSync = Parameters<SceneTrackPlayer["sync"]>[0];

/// Плейлист перемикається сам: годинник тікає рівно тоді, коли трек мав закінчитись, а everyMs — лише поки щось грає.
export function useTrackClock(layers: AmbienceLayer[], everyMs?: number) {
  const [tick, setTick] = useState(0);
  const { tracks, changesAt } = findTrackPlayback(layers, Date.now());
  const isAnyPlaying = [...tracks.values()].some((track) => track.isPlaying);
  useEffect(() => {
    const wait = Math.min(everyMs && isAnyPlaying ? everyMs : Infinity, changesAt === null ? Infinity : changesAt - Date.now() + 50);
    const timer = Number.isFinite(wait) ? setTimeout(() => setTick((count) => count + 1), Math.max(0, wait)) : undefined;
    return () => clearTimeout(timer);
  }, [changesAt, everyMs, isAnyPlaying, tick]);
  return { tick, tracks };
}

function subscribeToAudio(onChange: () => void) {
  const audio = findAudioContext();
  audio?.addEventListener("statechange", onChange);
  return () => audio?.removeEventListener("statechange", onChange);
}

/// Браузер не грає звук до першого дотику; поки так, кнопка підказує, чому тихо.
export const useIsAudioLocked = () => useSyncExternalStore(subscribeToAudio, isAudioLocked, () => false);

function isAudioLocked() {
  const audio = findAudioContext();
  return audio !== null && audio.state !== "running";
}
