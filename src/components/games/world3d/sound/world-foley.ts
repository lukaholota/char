import { Vector3 } from "three";
import type { WorldNode } from "@/rules/world3d/nodes";
import type { WorldThing } from "@/rules/world3d/things";
import { toVec3Mm, type ActorCrew, type CrewActor } from "../actors/actor-crew";
import type { WorldStage } from "../world-stage";
import { findStepSound } from "./find-step-sound";
import type { SoundMixer } from "./sound-mixer";

/// Крок того, чиїх стоп не видно: у зростах. На драбині ноги переступають удвічі частіше.
const STRIDE_SHARE = { walk: 0.77, climb: 0.42 };
/// Два однакові кроки поспіль вухо впізнає як запис.
const GAIN_SPREAD = 0.15;
const STEP_REACH_METERS = 24;
const STEP_GAIN = 0.55;
/// Тіло торкається землі не тоді, коли падає здоровʼя, а наприкінці нахилу.
const FALL_SECONDS = 0.45;
/// Далі за один кадр ніхто не ступить: це перестановка, а не крок.
const JUMP_METERS = 2;

type Track = { at: Vector3; meters: number; wasWalking: boolean; wasDown: boolean };

/// Кроки тих, хто справді йде полем, за матеріалом під стопою. Схованих від цього глядача не чути.
export class FootSteps {
  private readonly tracks = new Map<string, Track>();
  private nodes: ReadonlyMap<string, WorldNode> = new Map();

  constructor(private readonly mixer: SoundMixer, private readonly crew: ActorCrew, private readonly stage: WorldStage) {}

  showNodes(nodes: readonly WorldNode[]) {
    this.nodes = new Map(nodes.map((node) => [node.id, node]));
  }

  update(ear: Vector3) {
    const actors = this.crew.list();
    for (const actor of actors) this.follow(actor, ear);
    if (this.tracks.size > actors.length) for (const key of this.tracks.keys()) if (!this.crew.find(key)) this.tracks.delete(key);
  }

  private follow(actor: CrewActor, ear: Vector3) {
    const track = this.tracks.get(actor.key);
    if (!track) return void this.tracks.set(actor.key, { at: actor.spot.clone(), meters: 0, wasWalking: false, wasDown: actor.person.isDown });
    if (actor.person.isDown && !track.wasDown) this.fall(actor, ear);
    track.wasDown = actor.person.isDown;
    const gap = track.at.distanceTo(actor.spot);
    track.at.copy(actor.spot);
    const isWalking = actor.walk !== null;
    const { mode } = actor.view;
    const isLanding = mode === "jump" && track.wasWalking && !isWalking;
    track.wasWalking = isWalking;
    const footfalls = this.countFootfalls(actor);
    if (isLanding) return this.step(actor, ear, 1.6);
    if (footfalls !== undefined && mode === "walk") {
      track.meters = 0;
      if (footfalls && !track.wasDown) this.step(actor, ear, 1);
      return;
    }
    if (!isWalking || gap > JUMP_METERS || (mode !== "walk" && mode !== "climb")) return void (track.meters = 0);
    track.meters += gap;
    const stride = Math.max(0.3, actor.figure.height * STRIDE_SHARE[mode]);
    if (track.meters < stride) return;
    track.meters %= stride;
    this.step(actor, ear, 1);
  }

  /// Схована фігура не рухає ногами: її кроки рахує пройдений шлях.
  private countFootfalls({ figure }: CrewActor): number | undefined {
    return figure.root.visible ? figure.takeFootfalls?.() : undefined;
  }

  private fall(actor: CrewActor, ear: Vector3) {
    if (this.isHeard(actor, ear)) this.mixer.playClip("body-fall", { bus: "combat", at: actor.spot, gain: 0.7, delay: FALL_SECONDS });
  }

  private isHeard({ spot, place, key }: CrewActor, ear: Vector3) {
    return (place.visible || key === this.crew.hiddenKey) && spot.distanceTo(ear) <= STEP_REACH_METERS;
  }

  private step(actor: CrewActor, ear: Vector3, weight: number) {
    if (!this.isHeard(actor, ear)) return;
    const { spot, figure } = actor;
    const at = toVec3Mm(spot);
    const { space } = this.stage;
    const ground = space.findSurfaceNear(at, 400);
    const name = findStepSound(ground ? (this.nodes.get(ground.supportId) ?? null) : null, { x: at[0], y: at[1], z: at[2] }, space.findWaterTop(at));
    this.mixer.playClip(name, { bus: "steps", at: spot, gain: STEP_GAIN * weight * (1 + (Math.random() * 2 - 1) * GAIN_SPREAD) * Math.min(1.6, figure.height / 1.8), delay: 0 });
  }
}

/// Двері, вікна й ляди чутно лише тоді, коли їхній стан змінився на очах.
export class DoorSounds {
  private known = new Map<string, WorldThing["state"]>();

  constructor(private readonly mixer: SoundMixer) {}

  show(things: readonly WorldThing[]) {
    const doors = things.filter(({ kind }) => kind !== "light");
    for (const { key, state, at, height } of doors) {
      const before = this.known.get(key);
      if (!before || (before === "open") === (state === "open")) continue;
      this.mixer.playClip(state === "open" ? "door-open" : "door-close", { bus: "steps", at: new Vector3(at[0], at[1] + height / 2, at[2]).divideScalar(1000), gain: 0.7, delay: 0 });
    }
    this.known = new Map(doors.map(({ key, state }) => [key, state]));
  }
}
