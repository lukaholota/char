"use client";

import { useEffect, type ReactNode } from "react";
import { Play, Square, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { setSceneAmbienceAction } from "@/lib/actions/game-scene-atmosphere";
import { findAudioContext } from "@/lib/components/game/play-roll-chime";
import { measureTrackDuration, playSoundEffect } from "@/lib/components/game/scene-sounds";
import { captureGameEvent } from "@/lib/monitoring/game-analytics";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { cn } from "@/lib/utils";
import { AMBIENCE_LIMITS, isOwnSoundKey, SOUND_EFFECTS, startTrack, toggleAmbienceLayer, type AmbienceLayer, type OwnSoundKey, type SoundEffectKey } from "@/rules/game-atmosphere";
import { stopTrack } from "@/rules/scene-tracks";
import type { GameSessionView } from "@/server/db/game-sessions";
import { ToolPanel } from "./MapToolbar";
import { Hint } from "./MapToolPanels";
import { AMBIENT_NAMES, AmbientSoundChips, CHIP, CHIP_OFF, CHIP_ON } from "./AmbientSoundChips";
import { findOwnSoundName, ICON_BUTTON, OwnSoundsSection, useOwnSounds } from "./OwnSounds";
import { CommitRange, SceneTracks } from "./SceneTracks";
import { readOptimistic, sendOptimistic } from "./optimistic-values";
import { dropVolumePreviews, findAmbienceKey, previewLayerVolume, useAmbienceLayers, useIsAudioLocked, useTrackClock } from "./use-scene-ambience";

const EFFECT_NAMES: Record<SoundEffectKey, string> = {
  explosion: "Вибух",
  thunder: "Грім",
  shot: "Постріл",
  horn: "Бойовий ріг",
  fah: "FAHH",
};

/// Ефект майстер чує одразу, решта — щойно сигнал дійде; втрачений сигнал нічого не ламає, тож без повторів.
function playForRoom(view: GameSessionView, key: SoundEffectKey, name: string) {
  playSoundEffect(key, useGameSessionStore.getState().sceneVolume / 100);
  toast(`${name} — для всіх на сцені`, {
    id: "scene-sound",
    duration: 1500,
  });
  captureGameEvent("game_sound_played", { key });
  void fetch(`/api/game-sessions/${view.id}/sound`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key }),
    keepalive: true,
  })
    .then((response) => {
      if (response.status === 429) toast.error("Забагато звуків поспіль — зачекайте кілька секунд");
    })
    .catch(() => undefined);
}

export function SoundsPanel({ view, onClose, children }: { view: GameSessionView; onClose: () => void; children?: ReactNode }) {
  const layers = useAmbienceLayers(view);
  const library = useOwnSounds();
  const findLayerName = (key: AmbienceLayer["key"]) => (isOwnSoundKey(key) ? findOwnSoundName(library.sounds, key) : AMBIENT_NAMES[key]);
  const changeLayers = (next: AmbienceLayer[]) => {
    const sceneId = view.viewedSceneId;
    if (sceneId === null) return;
    void sendOptimistic(findAmbienceKey(sceneId), next, () => setSceneAmbienceAction(view.id, sceneId, next)).then((result) => {
      if (result.ok) captureGameEvent("game_ambience_changed", { layer_count: next.length });
    });
  };
  const playback = useTrackClock(layers).tracks;
  const toggleOwnSound = async (key: OwnSoundKey) => {
    if (playback.get(key)?.isPlaying) return changeLayers(stopTrack(layers, key, Date.now()));
    const duration = await measureTrackDuration(key);
    captureGameEvent("game_sound_played", { key: "own" });
    changeLayers(startTrack(readOptimistic(findAmbienceKey(view.viewedSceneId), view.ambience), key, duration, Date.now()));
  };
  const isFull = layers.length >= AMBIENCE_LIMITS.layers;
  useEffect(() => dropVolumePreviews, []);
  return (
    <ToolPanel title="Звуки" onClose={onClose}>
      <SoundUnlockButton />
      <section aria-label="Ефекти" className="space-y-1.5">
        <p className="text-sm text-slate-300">Ефект — один раз для всіх на сцені</p>
        <div className="grid grid-cols-2 gap-1.5">
          {SOUND_EFFECTS.map((key) => (
            <button key={key} type="button" onClick={() => playForRoom(view, key, EFFECT_NAMES[key])} className={cn(CHIP, CHIP_OFF)}>
              <span className="truncate">{EFFECT_NAMES[key]}</span>
            </button>
          ))}
        </div>
      </section>
      <section aria-label="Фон сцени" className="space-y-1.5">
        <p className="text-sm text-slate-300">Фон — грає лише на цій сцені</p>
        <AmbientSoundChips isChosen={(key) => layers.some((layer) => layer.key === key)} isFull={isFull} onToggle={(key) => changeLayers(toggleAmbienceLayer(layers, key))} />
        {layers.filter((layer) => !layer.track).map((layer) => (
          <div key={layer.key} className="flex items-center gap-2">
            <span className="w-20 shrink-0 truncate text-sm text-slate-400">{findLayerName(layer.key)}</span>
            <CommitRange
              label={`Гучність для всіх: ${findLayerName(layer.key)}`}
              valueText={`${layer.volume}%`}
              min={AMBIENCE_LIMITS.volume.min}
              max={AMBIENCE_LIMITS.volume.max}
              value={layer.volume}
              onDraft={(volume) => previewLayerVolume(layer.key, volume)}
              onCommit={(volume) => changeLayers(layers.map((other) => (other.key === layer.key ? { ...other, volume } : other)))}
              className="min-w-0 flex-1"
            />
          </div>
        ))}
        {layers.some((layer) => layer.track) ? <p className="pt-1 text-sm text-slate-300">Треки — грають на всіх мапах, доки не зупините</p> : null}
        <SceneTracks layers={layers} findName={(key) => findOwnSoundName(library.sounds, key)} onChange={changeLayers} />
        {isFull ? <Hint>Уже грає {AMBIENCE_LIMITS.layers} фонів і треків — приберіть один, щоб додати інший.</Hint> : null}
      </section>
      <OwnSoundsSection
        library={library}
        emptyHint="Завантажте MP3, M4A або WAV — і грайте всім на сцені."
        renderSound={({ key, name }) => {
          const isPlaying = playback.get(key)?.isPlaying ?? false;
          return (
            <>
              <span className="min-w-0 flex-1 truncate text-sm text-slate-200" title={name}>{name}</span>
              <button type="button" aria-label={`${isPlaying ? "Зупинити" : "Грати"} для всіх: ${name}`} disabled={isFull && !playback.has(key)} onClick={() => void toggleOwnSound(key)} className={cn(ICON_BUTTON, isPlaying && CHIP_ON)}>
                {isPlaying ? <Square className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
              </button>
            </>
          );
        }}
      />
      <SceneVolumeSlider />
      {children}
    </ToolPanel>
  );
}

export function SceneVolumeSlider() {
  const volume = useGameSessionStore((state) => state.sceneVolume);
  return (
    <label className="flex w-full min-w-0 items-center gap-3 text-sm text-slate-400">
      <span className="shrink-0">Гучність на цьому пристрої</span>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={volume}
        onChange={(event) => useGameSessionStore.getState().setSceneVolume(Number(event.target.value))}
        className="h-11 w-full accent-arcane-300"
      />
    </label>
  );
}

/// Тап по кнопці сам і є жестом, який розблоковує звук.
export function SoundUnlockButton({ className }: { className?: string }) {
  const isLocked = useIsAudioLocked();
  const volume = useGameSessionStore((state) => state.sceneVolume);
  if (!isLocked || volume === 0) return null;
  return (
    <button
      type="button"
      onClick={() => void findAudioContext()?.resume()}
      className={cn("flex h-10 items-center gap-2 rounded-xl border border-amber-200/30 bg-slate-950/90 px-3 text-sm text-amber-100 hover:bg-slate-900", className)}
    >
      <Volume2 className="h-4 w-4 shrink-0" aria-hidden />
      Торкніться, щоб чути звуки сцени
    </button>
  );
}
