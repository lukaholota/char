import { AnimationMixer, Group, LoopOnce, MathUtils, Sphere, SkinnedMesh, Vector3, type AnimationAction, type Mesh, type Object3D } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { guessActs, type ClipAct, type ClipActs } from "@/rules/world3d/assets/clip-acts";
import { listMeshes, type LoadedModel } from "../assets/model-loader";
import type { ActName } from "../motion/hero-motion";
import type { FigureBearing } from "./actor-figure";
import { FigureTilt } from "./figure-tilt";

const FADE_SECONDS = 0.2;
const LONGEST_ACT = 1.4;
const CONTACT_SHARE = 0.45;
const STRIKES: ReadonlySet<ActName> = new Set(["chop", "slash", "cut", "throw", "shoot", "punch", "bash"]);
const findClipAct = (act: ActName): ClipAct | null => (STRIKES.has(act) ? "attack" : act === "cast" ? "cast" : null);

type Move = { action: AnimationAction; speed: number };

/// Модель на власному скелеті грає рухи свого файла; чого у файлі немає — нахил усієї фігури. Без рухів вона просто стоїть.
export class ClipBody {
  readonly root = new Group();
  private readonly tip = new Group();
  private readonly tilt: FigureTilt;
  private readonly body: Object3D;
  private readonly mixer: AnimationMixer;
  private readonly moves: Partial<Record<ClipAct, Move>> = {};
  private readonly bounds: Sphere;
  private current: Move | null = null;
  private busySeconds = 0;

  constructor({ scene, clips, size }: LoadedModel, acts: ClipActs | undefined, isCalm: boolean) {
    this.body = clone(scene);
    this.root.rotation.order = "YXZ";
    this.root.add(this.tip.add(this.body));
    this.tilt = new FigureTilt(this.tip, { width: size.x, height: size.y, depth: size.z }, isCalm);
    /// Рух виносить частини за межі пози спокою; без запасу модель зникала б на краю кадру.
    this.bounds = new Sphere(new Vector3(0, size.y / 2, 0), size.length() * 0.9);
    const [first] = this.listSkins();
    for (const mesh of this.listSkins()) this.rig(mesh, first);
    this.mixer = new AnimationMixer(this.body);
    this.takeMoves(clips, acts ?? guessActs(clips.map(({ clip }) => clip.name)));
  }

  /// Інший рівень того самого файла має ті самі кістки й форми, тож рухається разом із першим.
  addLevel({ meshes }: LoadedModel): Mesh[] {
    const [first] = this.listSkins();
    const own = listMeshes(this.body);
    const added = meshes.map((source) => {
      const mesh = source.clone();
      mesh.applyMatrix4(source.parent!.matrixWorld);
      if (first && mesh instanceof SkinnedMesh) this.rig(mesh, first);
      const twin = own.find((one) => one.name === mesh.name && one.morphTargetInfluences?.length === mesh.morphTargetInfluences?.length);
      if (twin) mesh.morphTargetInfluences = twin.morphTargetInfluences;
      return mesh;
    });
    this.tip.add(...added);
    return added;
  }

  listFirst = () => listMeshes(this.body);

  update({ spot, yaw, speed }: Pick<FigureBearing, "spot" | "yaw" | "speed">, seconds: number) {
    this.root.position.copy(spot);
    this.root.rotation.y = yaw;
    this.busySeconds -= seconds;
    const { idle, walk } = this.moves;
    const isWalking = speed >= 0.05;
    if (this.busySeconds <= 0) this.turnTo(isWalking ? (walk ?? idle) : idle);
    if (walk?.speed) walk.action.timeScale = MathUtils.clamp(speed / walk.speed, 0.4, 2.5);
    this.tilt.update(isWalking && walk ? 0 : speed, seconds);
    if (!this.tilt.isLying) this.mixer.update(seconds);
  }

  play(act: ActName): number {
    const name = findClipAct(act);
    const move = name && this.moves[name];
    if (!move) return this.tilt.play(act);
    const { duration } = move.action.getClip();
    const seconds = Math.min(duration, LONGEST_ACT);
    move.action.timeScale = duration / seconds;
    this.turnTo(move, true);
    this.busySeconds = seconds - FADE_SECONDS;
    return seconds * CONTACT_SHARE;
  }

  setDown(isDown: boolean, isInstant: boolean) {
    this.busySeconds = 0;
    this.tilt.setDown(isDown, isInstant);
  }

  setProne = (isProne: boolean, isInstant: boolean) => this.tilt.setProne(isProne, isInstant);
  setAlert() {}

  jumpTo() {
    this.mixer.update(FADE_SECONDS);
  }

  dispose() {
    this.mixer.stopAllAction();
    this.listSkins()[0]?.skeleton.dispose();
  }

  private takeMoves(clips: LoadedModel["clips"], acts: ClipActs) {
    const find = (name: string | null) => clips.find(({ clip }) => clip.name === name);
    for (const act of ["idle", "walk", "attack", "cast"] as const) {
      const found = find(acts[act]);
      if (!found) continue;
      const action = this.mixer.clipAction(found.clip.clone());
      if (act === "attack" || act === "cast") {
        action.setLoop(LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.moves[act] = { action, speed: found.speed };
    }
    this.moves.idle ??= this.freezeFirst(clips);
    this.turnTo(this.moves.idle);
    this.mixer.update(0);
  }

  /// Спокою у файлі немає: перший кадр будь-якого руху однаково кращий за розведені руки.
  private freezeFirst([first]: LoadedModel["clips"]): Move | undefined {
    if (!first) return undefined;
    const action = this.mixer.clipAction(first.clip.clone());
    action.paused = true;
    return { action, speed: 0 };
  }

  private turnTo(move: Move | undefined, isAgain = false) {
    if (!move || (move === this.current && !isAgain)) return;
    const before = this.current;
    this.current = move;
    const isFrozen = move.action.paused && move === this.moves.idle;
    move.action.reset();
    move.action.paused = isFrozen;
    move.action.play();
    if (before && before !== move) before.action.crossFadeTo(move.action, FADE_SECONDS, false);
  }

  private rig(mesh: SkinnedMesh, first: SkinnedMesh) {
    if (mesh !== first && mesh.skeleton.bones.length === first.skeleton.bones.length) mesh.bind(first.skeleton, mesh.bindMatrix);
    mesh.boundingSphere = this.bounds;
  }

  private listSkins = () => listMeshes(this.body).filter((mesh): mesh is SkinnedMesh => mesh instanceof SkinnedMesh);
}
