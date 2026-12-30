"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Pause, Play, Square, X } from "lucide-react";
import { measureTrackDuration } from "@/lib/components/game/scene-sounds";
import { cn } from "@/lib/utils";
import { AMBIENCE_LIMITS, isOwnSoundKey, removeTrack, type AmbienceLayer, type OwnSoundKey } from "@/rules/game-atmosphere";
import { fillTrackDurations, formatTrackTime, moveTrack, pauseTrack, playTrack, seekTrack, setTrackEnd, stopTrack, TRACK_END_MODES, type TrackEndMode, type TrackState } from "@/rules/scene-tracks";
import { CHIP, CHIP_OFF } from "./AmbientSoundChips";
import { previewLayerVolume, useTrackClock } from "./use-scene-ambience";

const ICON_BUTTON = cn(CHIP, CHIP_OFF, "w-11 shrink-0 px-0 disabled:opacity-40");
const END_MODE_NAMES: Record<TrackEndMode, string> = { loop: "Повтор", next: "Далі", stop: "Один раз" };
const PROGRESS_EVERY_MS = 500;

type OwnTrackLayer = AmbienceLayer & { key: OwnSoundKey; track: TrackState };
type Props = { layers: AmbienceLayer[]; findName: (key: OwnSoundKey) => string; onChange: (next: AmbienceLayer[]) => void };

/// Майстер керує своїми треками, а кожен пристрій сам рахує, що грає, з часу старту — тож перемикання не чекає на сервер.
export function SceneTracks({ layers, findName, onChange }: Props) {
  const durations = useMeasuredDurations(layers);
  const known = fillTrackDurations(layers, durations);
  const playback = useTrackClock(known, PROGRESS_EVERY_MS).tracks;
  const tracks = known.filter((layer): layer is OwnTrackLayer => Boolean(layer.track) && isOwnSoundKey(layer.key));
  if (!tracks.length) return null;
  // shortcut: час старту бере годинник майстра, тож у гравця з годинником, що відстає на кілька секунд, трек зсунеться так само; брати час сервера, коли поскаржаться на розсинхрон.
  const change = (update: (layers: AmbienceLayer[], at: number) => AmbienceLayer[]) => onChange(update(known, Date.now()));

  return (
    <ul aria-label="Треки сцени" className="space-y-1.5">
      {tracks.map((layer, index) => {
        const { key, track } = layer;
        const name = findName(key);
        const { isPlaying, offset } = playback.get(key)!;
        const { duration, onEnd } = track;
        const nextMode = TRACK_END_MODES[(TRACK_END_MODES.indexOf(onEnd) + 1) % TRACK_END_MODES.length];
        return (
          <li key={key} className="space-y-1 rounded-xl border border-white/10 p-1.5">
            <div className="flex items-center gap-1.5">
              <button type="button" aria-label={`${isPlaying ? "Пауза" : "Грати"}: ${name}`} onClick={() => change((all, at) => (isPlaying ? pauseTrack : playTrack)(all, key, at))} className={ICON_BUTTON}>
                {isPlaying ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-slate-200" title={name}>{name}</p>
                <p className="text-xs tabular-nums text-slate-400">{formatTrackTime(offset)} / {duration ? formatTrackTime(duration) : "—"}</p>
              </div>
              <button type="button" aria-label={`Прибрати трек: ${name}`} onClick={() => change((all, at) => removeTrack(all, key, at))} className={ICON_BUTTON}>
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
            <CommitRange label={`Місце в треку: ${name}`} valueText={formatTrackTime(offset)} min={0} max={Math.max(1, Math.floor(duration ?? 0))} value={Math.floor(offset)} disabled={!duration} onCommit={(seconds) => change((all, at) => seekTrack(all, key, seconds, at))} />
            <div className="flex items-center gap-1.5">
              <button type="button" aria-label={`Зупинити: ${name}`} disabled={!isPlaying && offset === 0} onClick={() => change((all, at) => stopTrack(all, key, at))} className={ICON_BUTTON}>
                <Square className="h-4 w-4" aria-hidden />
              </button>
              <button type="button" aria-label={`Після кінця: ${END_MODE_NAMES[onEnd]}. Змінити на «${END_MODE_NAMES[nextMode]}»`} disabled={!duration} onClick={() => change((all, at) => setTrackEnd(all, key, nextMode, at))} className={cn(CHIP, CHIP_OFF, "w-20 shrink-0 disabled:opacity-40")}>
                {END_MODE_NAMES[onEnd]}
              </button>
              <button type="button" aria-label={`Вище: ${name}`} disabled={index === 0} onClick={() => change((all, at) => moveTrack(all, key, -1, at))} className={ICON_BUTTON}>
                <ChevronUp className="h-4 w-4" aria-hidden />
              </button>
              <button type="button" aria-label={`Нижче: ${name}`} disabled={index === tracks.length - 1} onClick={() => change((all, at) => moveTrack(all, key, 1, at))} className={ICON_BUTTON}>
                <ChevronDown className="h-4 w-4" aria-hidden />
              </button>
              <CommitRange label={`Гучність для всіх: ${name}`} valueText={`${layer.volume}%`} min={AMBIENCE_LIMITS.volume.min} max={AMBIENCE_LIMITS.volume.max} value={layer.volume} onDraft={(volume) => previewLayerVolume(key, volume)} onCommit={(volume) => onChange(known.map((other) => (other.key === key ? { ...other, volume } : other)))} className="min-w-16 flex-1" />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

type RangeProps = { label: string; valueText: string; min: number; max: number; value: number; disabled?: boolean; onDraft?: (value: number | null) => void; onCommit: (value: number) => void; className?: string };

/// Повзунок шле зміну, лише коли його відпустили: інакше кожен піксель руху став би записом для всієї кімнати.
export function CommitRange({ label, valueText, min, max, value, disabled, onDraft, onCommit, className }: RangeProps) {
  const [draft, setDraft] = useState<number | null>(null);
  const change = (next: number) => {
    setDraft(next);
    onDraft?.(next);
  };
  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    if (draft !== value) onCommit(draft);
    onDraft?.(null);
  };
  return (
    <input type="range" aria-label={label} aria-valuetext={valueText} min={min} max={max} step={1} value={draft ?? value} disabled={disabled} onChange={(event) => change(Number(event.target.value))} onPointerUp={commit} onPointerCancel={commit} onKeyUp={commit} onBlur={commit} className={cn("h-11 w-full accent-arcane-300 disabled:opacity-40", className)} />
  );
}

function useMeasuredDurations(layers: AmbienceLayer[]) {
  const [durations, setDurations] = useState<ReadonlyMap<string, number>>(new Map());
  const unknownKeys = layers.filter((layer) => layer.track?.duration === null && !durations.has(layer.key)).map((layer) => layer.key).join(",");
  useEffect(() => {
    let isCurrent = true;
    for (const key of unknownKeys ? (unknownKeys.split(",") as OwnSoundKey[]) : []) {
      void measureTrackDuration(key).then((duration) => {
        if (isCurrent && duration) setDurations((known) => new Map(known).set(key, duration));
      });
    }
    return () => {
      isCurrent = false;
    };
  }, [unknownKeys]);
  return durations;
}
