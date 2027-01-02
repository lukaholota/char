import { Vector3 } from "three";
import { listCastSounds, type CastShow } from "@/rules/cast-show";
import { followAimSounds } from "./aim-sounds";
import { SoundMixer } from "./sound-mixer";

/// Слухач стоїть перед мапою: звук іде з того боку, де подія, і не тихне з відстанню.
const HALF_STAGE = 3;

/// На весь екран мапа живе двічі, тож мікшер один на вкладку, а кожен каст звучить один раз.
let mixer: SoundMixer | null = null;
let openStages = 0;
let stopAimSounds: (() => void) | null = null;
const voiced = new Map<string, { seq: number; cancels: (() => void)[] }>();

export type CastSounds = ReturnType<typeof openCastSounds>;

export function openCastSounds() {
  openStages += 1;
  mixer ??= SoundMixer.open();
  mixer?.begin();
  if (mixer) stopAimSounds ??= followAimSounds(mixer);
  return { play: playCast, cancel: cancelCast, close: closeStage };
}

function playCast(show: CastShow, metersWide: number): void {
  const key = `${show.seed}:${show.presentation.sounds.map(({ name }) => name)}`;
  if (!mixer || voiced.has(key)) return;
  mixer.setListener(new Vector3(), 0);
  /// shortcut: сторона рахується від середини всієї мапи, а не від видимої частини; змінити, якщо на великих мапах стерео заважатиме.
  const findPlace = (x: number) => new Vector3(Math.max(-1, Math.min(1, (x / metersWide) * 2 - 1)) * HALF_STAGE, 0.5, -HALF_STAGE);
  const cancels = listCastSounds(show).map(({ name, spot, gain, delayMs }) => mixer!.play(name, { bus: "magic", gain, delay: delayMs / 1000, at: findPlace(spot.x) }));
  voiced.set(key, { seq: show.seed, cancels });
}

function cancelCast(seq: number): void {
  voiced.forEach((cast) => cast.seq === seq && cast.cancels.forEach((cancel) => cancel()));
}

function closeStage(): void {
  openStages -= 1;
  if (openStages) return;
  stopAimSounds?.();
  stopAimSounds = null;
  mixer?.dispose();
  mixer = null;
  voiced.clear();
}
