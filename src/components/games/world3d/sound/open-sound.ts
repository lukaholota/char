import { Vector3 } from "three";
import type { WorldDocument } from "@/rules/world3d/nodes";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import { listWorldThings } from "@/rules/world3d/things";
import type { ActorCrew } from "../actors/actor-crew";
import type { WorldStage } from "../world-stage";
import { followAimSounds } from "./aim-sounds";
import type { SoundCue, SoundPlayer } from "./sound-cue";
import { SoundMixer } from "./sound-mixer";
import { listAmbientSources, listCastZoneSounds, playAmbience } from "./world-ambience";
import { DoorSounds, FootSteps } from "./world-foley";

const AMBIENCE_EVERY_MS = 200;
const SILENT: SoundPlayer = { play: () => () => {}, setListener: () => {}, dispose: () => {} };

type SoundBase = {
  stage: WorldStage; crew: ActorCrew;
  sync: { readonly snapshot: Pick<WorldSnapshot, "runtime" | "zones">; readonly document: WorldDocument };
  hud: { getState(): { phase: "loading" | "ready" } };
  readView(): { ambience: readonly { key: string }[] };
};

export function openSound(base: SoundBase): SoundPlayer {
  const mixer = SoundMixer.open();
  return mixer ? new WorldSound(base, mixer) : SILENT;
}

/// Слухач стоїть у точці огляду, тож наближення камери нічого не глушить; кроки, двері й місце озвучуються самі.
class WorldSound implements SoundPlayer {
  private readonly steps: FootSteps;
  private readonly doors: DoorSounds;
  private sources: ReturnType<typeof listAmbientSources> = [];
  private castZones: ReturnType<typeof listCastZoneSounds> = [];
  private shown: SoundBase["sync"]["snapshot"] | null = null;
  private ambienceAt = 0;
  private hasShownFrame = false;
  private readonly stopAimSounds: () => void;

  constructor(private readonly base: SoundBase, private readonly mixer: SoundMixer) {
    this.steps = new FootSteps(mixer, base.crew, base.stage);
    this.doors = new DoorSounds(mixer);
    this.stopAimSounds = followAimSounds(mixer);
  }

  play({ name, at, gain = 1, delay = 0, isMagic = false }: SoundCue) {
    return this.mixer.play(name, { bus: isMagic ? "magic" : "combat", at, gain, delay });
  }

  setListener(at: Vector3, yaw: number) {
    this.beginAfterFrame();
    this.showWorld();
    this.mixer.setListener(at, yaw);
    this.steps.update(at);
    const now = performance.now();
    if (now - this.ambienceAt < AMBIENCE_EVERY_MS) return;
    this.ambienceAt = now;
    const { sync, stage, readView } = this.base;
    playAmbience(this.mixer, this.sources, sync.document, sync.snapshot.runtime, stage.space, at, readView().ambience.some(({ key }) => key === "rain"), this.castZones);
  }

  dispose() {
    this.stopAimSounds();
    this.mixer.dispose();
  }

  /// Виклик іде перед малюванням, тож кадр фази ready видно лише на наступному.
  private beginAfterFrame() {
    if (this.hasShownFrame) this.mixer.begin();
    this.hasShownFrame = this.base.hud.getState().phase === "ready";
  }

  private showWorld() {
    const { snapshot, document } = this.base.sync;
    if (snapshot === this.shown) return;
    this.shown = snapshot;
    this.sources = listAmbientSources(document, snapshot.runtime);
    this.castZones = listCastZoneSounds(snapshot.zones ?? []);
    this.steps.showNodes(document.nodes);
    this.doors.show(listWorldThings(document.nodes, snapshot.runtime));
  }
}
