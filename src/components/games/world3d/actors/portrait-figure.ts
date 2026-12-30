import { BufferGeometry, Color, Float32BufferAttribute, Group, MathUtils, Mesh, SRGBColorSpace, Texture, type MeshStandardMaterial, type Vector3 } from "three";
import { EMOTES } from "@/rules/world3d/emotes";
import type { ActName } from "../motion/hero-motion";
import type { SharedUniforms } from "../world-material";
import type { ActorFigure, FigureBearing } from "./actor-figure";
import type { PersonTone } from "./people";
import { paintPortrait, type Portrait } from "./portrait-image";
import { buildRelief } from "./portrait-relief";
import { createFigureMaterial, PLINTH_HEIGHT, type FigureBody, type PortraitYard } from "./portrait-yard";

const TONE_METAL: Record<PersonTone, string> = { own: "#c9a35c", ally: "#8fa7a0", foe: "#a5564a", neutral: "#a08a68" };
export const LEANS: Partial<Record<ActName, { angle: number; seconds: number; contact: number }>> = {
  chop: { angle: 0.42, seconds: 0.7, contact: 0.26 }, slash: { angle: 0.42, seconds: 0.7, contact: 0.26 }, cut: { angle: 0.36, seconds: 0.65, contact: 0.24 }, punch: { angle: 0.34, seconds: 0.5, contact: 0.18 }, bash: { angle: 0.4, seconds: 0.6, contact: 0.22 },
  throw: { angle: 0.3, seconds: 0.7, contact: 0.3 }, shoot: { angle: 0.3, seconds: 0.7, contact: 0.3 }, cast: { angle: -0.2, seconds: 1.1, contact: 0.45 }, hurt: { angle: -0.32, seconds: 0.5, contact: 0.08 }, hurtHead: { angle: -0.36, seconds: 0.5, contact: 0.08 }, block: { angle: -0.14, seconds: 0.45, contact: 0.1 }, dodge: { angle: -0.3, seconds: 0.55, contact: 0.12 },
  like: { angle: 0.14, seconds: 0.6, contact: 0.2 }, dance: { angle: -0.16, seconds: 0.9, contact: 0.3 }, rage: { angle: -0.24, seconds: 0.9, contact: 0.3 }, despair: { angle: 0.3, seconds: 1.6, contact: 0.6 }, threat: { angle: 0.32, seconds: 0.7, contact: 0.25 }, bow: { angle: 0.42, seconds: 1.4, contact: 0.5 },
};
/// Збита з ніг фігурка завмирає на пів дорозі: видно, що це ще не непритомність.
export const PRONE_FALL = 0.75;
const FLAT_FROM = { start: 0.95, end: 1.35 };
/// Згори стояча постать здається присадкуватою, тож вона трохи відхиляється до камери.
const RECLINE = { share: 0.3, most: 0.24 };
const FEET_SINK = 0.012;
const TOKEN_ROOM = { width: 0.5, height: 0.72 };

/// Пішла — швидко випрямляється, а не йде далі в уклоні.
const HURRY = 6;

/// Мініатюра за картинкою: повноцінна заміна там, де ще немає тривимірної моделі.
export class PortraitFigure implements ActorFigure {
  readonly root = new Group();
  height: number;
  private readonly picture = Object.assign(new Texture(), { colorSpace: SRGBColorSpace, anisotropy: 4 });
  private readonly body: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly room: { width: number; height: number };
  private half = 0;
  private readonly tip = new Group();
  private readonly leaveYard: () => void;
  private lean: { angle: number; seconds: number; contact: number; at: number; pace: number } | null = null;
  private isEmoting = false;
  private stride = 0;
  private fall = 0;
  private isDown = false;
  private isProne = false;
  private isDisposed = false;

  constructor(shared: SharedUniforms, person: { name: string; imageUrl: string | null; tone: PersonTone }, body: FigureBody, private readonly isCalm: boolean, yard: PortraitYard) {
    const { mold, parts, leave } = yard.enter(this.root, body, new Color(TONE_METAL[person.tone]));
    this.room = mold.room;
    this.height = PLINTH_HEIGHT + mold.room.height;
    this.leaveYard = leave;
    // Порожня картинка від початку: інакше прихід портрета збирав би шейдер удруге просто в кадрі.
    this.body = new Mesh(buildEmpty(), createFigureMaterial(shared, "figure-picture", { color: "#ffffff", roughness: 0.62, map: this.picture, vertexColors: true, alphaTest: 0.5, alphaToCoverage: true }));
    this.body.castShadow = this.body.receiveShadow = true;
    this.tip.add(parts.plinth, parts.trim, this.body);
    this.root.add(this.tip);
    void paintPortrait(person.imageUrl, person.name, person.tone).then((portrait) => this.showPortrait(portrait));
  }

  update({ spot, yaw, speed, camera, cameraPitch }: FigureBearing, _wind: Vector3, seconds: number) {
    this.root.position.copy(spot);
    this.tip.rotation.set(0, yaw, 0, "YXZ");
    this.turnToCamera(Math.atan2(camera.x - spot.x, camera.z - spot.z) - yaw, cameraPitch);
    this.fall += MathUtils.clamp(this.restingFall - this.fall, -seconds * 2.6, seconds * 2.6);
    if (speed >= 0.05 && this.isEmoting && this.lean) this.lean.pace = HURRY;
    this.tip.rotation.x = this.readLean(seconds) + this.fall * this.fall * 1.42;
    this.tip.position.y = this.readHop(speed, seconds) + this.fall * 0.12;
  }

  play(act: ActName) {
    const lean = LEANS[act];
    if (!lean || this.isDown) return 0;
    this.lean = { ...lean, at: 0, pace: 1 };
    this.isEmoting = EMOTES.some((emote) => emote.act === act);
    return lean.contact;
  }

  setAlert() {}

  glow(tint: Color) {
    this.body.material.emissive.copy(tint);
  }

  setDown(isDown: boolean, isInstant: boolean) {
    this.isDown = isDown;
    if (isInstant) this.fall = this.restingFall;
  }

  setProne(isProne: boolean, isInstant: boolean) {
    this.isProne = isProne;
    if (isInstant) this.fall = this.restingFall;
  }

  jumpTo() {
    this.stride = 0;
  }

  dispose() {
    this.isDisposed = true;
    this.picture.dispose();
    this.body.material.dispose();
    this.body.geometry.dispose();
    this.leaveYard();
    this.root.removeFromParent();
  }

  /// Стоїть і відхиляється від самих ніг, а під камерою згори лягає обличчям угору.
  private turnToCamera(turn: number, cameraPitch: number) {
    const flat = MathUtils.smoothstep(cameraPitch, FLAT_FROM.start, FLAT_FROM.end);
    const angle = MathUtils.lerp(MathUtils.clamp(cameraPitch * RECLINE.share, 0, RECLINE.most), 1.36, flat);
    const back = Math.sin(angle) * this.half * (1 - flat);
    this.body.rotation.set(-angle, turn, 0, "YXZ");
    this.body.position.set(-Math.sin(turn) * back, PLINTH_HEIGHT - FEET_SINK + MathUtils.lerp(Math.cos(angle) * this.half, 0.16, flat), -Math.cos(turn) * back);
  }

  private get restingFall() {
    return this.isDown ? 1 : this.isProne ? PRONE_FALL : 0;
  }

  private readLean(seconds: number): number {
    if (!this.lean) return 0;
    this.lean.at += seconds * this.lean.pace;
    const { at, contact, angle } = this.lean;
    if (at >= this.lean.seconds) this.lean = null;
    const share = at < contact ? at / contact : Math.max(0, 1 - (at - contact) / (this.lean ? this.lean.seconds - contact : 1));
    return angle * MathUtils.smoothstep(share, 0, 1);
  }

  /// Кожен крок — невеликий перевал із боку на бік, як фігурку переставляють рукою.
  private readHop(speed: number, seconds: number): number {
    if (this.isCalm || speed < 0.05) {
      this.stride = 0;
      this.tip.rotation.z = 0;
      return 0;
    }
    this.stride += seconds * Math.min(9, 4 + speed * 1.4);
    this.tip.rotation.z = Math.sin(this.stride) * 0.055;
    return Math.abs(Math.sin(this.stride)) * 0.045;
  }

  /// Міняємо вміст тих самих геометрії й текстури: на них уже можуть триматися обрис і пелена заклинання.
  private showPortrait({ canvas, cut, grid, aspect }: Portrait) {
    if (this.isDisposed) return;
    const share = cut === "token" ? TOKEN_ROOM : { width: 1, height: 1 };
    const height = Math.min(this.room.height * share.height, (this.room.width * share.width) / aspect);
    this.picture.dispose();
    this.picture.image = canvas;
    this.picture.needsUpdate = true;
    this.body.geometry.dispose();
    this.body.geometry.copy(buildRelief(grid, { width: height * aspect, height }, cut));
    this.half = height / 2;
    this.height = PLINTH_HEIGHT + height;
  }
}

/// Портрет ще їде, а програму відеокарти збираємо вже: атрибути ті самі, що й у готової постаті.
function buildEmpty(): BufferGeometry {
  const geometry = new BufferGeometry();
  for (const [name, size] of [["position", 3], ["normal", 3], ["uv", 2], ["color", 3]] as const) geometry.setAttribute(name, new Float32BufferAttribute(new Array(size * 3).fill(0), size));
  return geometry.setIndex([0, 1, 2]);
}
