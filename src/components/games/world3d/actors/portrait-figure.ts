import { CylinderGeometry, ExtrudeGeometry, Group, LatheGeometry, MathUtils, Mesh, MeshStandardMaterial, Shape, ShapeGeometry, Texture, Vector2, type BufferGeometry, type Vector3 } from "three";
import { HERO_FRAGMENT_PARS, HERO_PUT_FOG, HERO_PUT_LIGHT, HERO_READ_LIGHT, HERO_VERTEX_PARS, HERO_VERTEX_WORLD, patchHeroMaterial } from "../hero/hero-shading";
import type { ActName } from "../motion/hero-motion";
import type { SharedUniforms } from "../world-material";
import type { ActorFigure, FigureBearing } from "./actor-figure";
import type { PersonTone } from "./people";
import { paintPortrait, PORTRAIT_ASPECT } from "./portrait-image";

const TONE_METAL: Record<PersonTone, string> = { own: "#c9a35c", ally: "#8fa7a0", foe: "#a5564a", neutral: "#a08a68" };
export const LEANS: Partial<Record<ActName, { angle: number; seconds: number; contact: number }>> = {
  chop: { angle: 0.42, seconds: 0.7, contact: 0.26 }, slash: { angle: 0.42, seconds: 0.7, contact: 0.26 }, cut: { angle: 0.36, seconds: 0.65, contact: 0.24 }, punch: { angle: 0.34, seconds: 0.5, contact: 0.18 }, bash: { angle: 0.4, seconds: 0.6, contact: 0.22 },
  throw: { angle: 0.3, seconds: 0.7, contact: 0.3 }, shoot: { angle: 0.3, seconds: 0.7, contact: 0.3 }, cast: { angle: -0.2, seconds: 1.1, contact: 0.45 }, hurt: { angle: -0.32, seconds: 0.5, contact: 0.08 }, hurtHead: { angle: -0.36, seconds: 0.5, contact: 0.08 }, block: { angle: -0.14, seconds: 0.45, contact: 0.1 }, dodge: { angle: -0.3, seconds: 0.55, contact: 0.12 },
};
const PLINTH_HEIGHT = 0.085;
/// Збита з ніг фігурка завмирає на пів дорозі: видно, що це ще не непритомність.
export const PRONE_FALL = 0.75;
const FLAT_FROM = { start: 0.95, end: 1.35 };

/// Різьблена фігурка з портретом: повноцінна заміна там, де ще немає тривимірної моделі.
export class PortraitFigure implements ActorFigure {
  readonly root = new Group();
  readonly height: number;
  private readonly card = new Group();
  private readonly tip = new Group();
  private readonly picture: MeshStandardMaterial;
  private readonly owned: { dispose(): void }[] = [];
  private lean: { angle: number; seconds: number; contact: number; at: number } | null = null;
  private stride = 0;
  private fall = 0;
  private isDown = false;
  private isProne = false;
  private isDisposed = false;

  constructor(shared: SharedUniforms, person: { name: string; imageUrl: string | null; tone: PersonTone }, body: { radius: number; height: number }, private readonly isCalm: boolean) {
    this.height = (body.height / 1000) * 0.92;
    const radius = (body.radius / 1000) * 0.95;
    const width = Math.min(this.height * PORTRAIT_ASPECT, radius * 2.3);
    const cardHeight = width / PORTRAIT_ASPECT;
    const wood = this.createMaterial(shared, "figure-wood", { color: "#5a3b25", roughness: 0.62 });
    const metal = this.createMaterial(shared, "figure-metal", { color: TONE_METAL[person.tone], roughness: 0.36, metalness: 0.85 });
    // Порожня картинка від початку: інакше прихід портрета збирав би шейдер удруге просто в кадрі.
    this.picture = this.createMaterial(shared, "figure-picture", { color: "#ffffff", roughness: 0.55, map: new Texture() });
    const edge = width * 0.055;
    this.tip.add(
      this.addMesh(buildPlinth(radius), wood),
      this.addMesh(buildBand(radius), metal),
      this.addMesh(buildPointer(radius), metal),
    );
    const panel = this.addMesh(buildPanel(width, cardHeight, edge * 1.5), wood);
    const rim = this.addMesh(buildRim(width, cardHeight, edge), metal);
    const picture = this.addMesh(buildPicture(width - edge * 1.6, cardHeight - edge * 1.6), this.picture);
    picture.position.z = edge * 0.86;
    rim.position.z = edge * 0.3;
    this.card.add(panel, rim, picture);
    this.card.userData = { lift: PLINTH_HEIGHT + cardHeight / 2 + 0.01, half: cardHeight / 2 };
    this.tip.add(this.card);
    this.root.add(this.tip);
    void paintPortrait(person.imageUrl, person.name, person.tone).then((texture) => this.showPicture(texture));
  }

  update({ spot, yaw, speed, camera, cameraPitch }: FigureBearing, _wind: Vector3, seconds: number) {
    this.root.position.copy(spot);
    this.tip.rotation.set(0, yaw, 0, "YXZ");
    const { lift } = this.card.userData as { lift: number };
    const flat = MathUtils.smoothstep(cameraPitch, FLAT_FROM.start, FLAT_FROM.end);
    this.card.rotation.set(-flat * 1.36, Math.atan2(camera.x - spot.x, camera.z - spot.z) - yaw, 0, "YXZ");
    this.card.position.y = MathUtils.lerp(lift, PLINTH_HEIGHT + 0.16, flat);
    this.fall += MathUtils.clamp(this.restingFall - this.fall, -seconds * 2.6, seconds * 2.6);
    this.tip.rotation.x = this.readLean(seconds) + this.fall * this.fall * 1.42;
    this.tip.position.y = this.readHop(speed, seconds) + this.fall * 0.12;
  }

  play(act: ActName) {
    const lean = LEANS[act];
    if (!lean || this.isDown) return 0;
    this.lean = { ...lean, at: 0 };
    return lean.contact;
  }

  setAlert() {}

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
    this.picture.map?.dispose();
    this.owned.forEach((part) => part.dispose());
    this.root.removeFromParent();
  }

  private get restingFall() {
    return this.isDown ? 1 : this.isProne ? PRONE_FALL : 0;
  }

  private readLean(seconds: number): number {
    if (!this.lean) return 0;
    this.lean.at += seconds;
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

  private showPicture(texture: Texture) {
    if (this.isDisposed) return texture.dispose();
    this.picture.map = texture;
  }

  private createMaterial(shared: SharedUniforms, key: string, look: { color: string; roughness: number; metalness?: number; map?: Texture }) {
    const material = patchHeroMaterial(new MeshStandardMaterial({ metalness: 0, ...look }), key, shared, {}, (shader) => {
      shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>\n${HERO_VERTEX_PARS}`).replace("#include <project_vertex>", `#include <project_vertex>\n${HERO_VERTEX_WORLD}`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${HERO_FRAGMENT_PARS}`)
        .replace("#include <map_fragment>", `#include <map_fragment>\n${HERO_READ_LIGHT}\n float cavity=1.;`)
        .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${HERO_PUT_LIGHT}`)
        .replace("#include <fog_fragment>", HERO_PUT_FOG);
    });
    this.owned.push(material);
    return material;
  }

  private addMesh(geometry: BufferGeometry, material: MeshStandardMaterial) {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.owned.push(geometry);
    return mesh;
  }
}

const buildPlinth = (radius: number) =>
  new LatheGeometry([[0, 0], [radius, 0], [radius, 0.018], [radius * 0.97, 0.03], [radius * 0.9, 0.034], [radius * 0.88, 0.056], [radius * 0.8, 0.074], [radius * 0.72, PLINTH_HEIGHT], [0, PLINTH_HEIGHT]].map(([x, y]) => new Vector2(x, y)), 48);
const buildBand = (radius: number) => new CylinderGeometry(radius * 0.915, radius * 0.985, 0.012, 48, 1, false).translate(0, 0.035, 0);

/// Стрілка на підставці показує, куди дивиться учасник, хоч портрет і повертається до камери.
function buildPointer(radius: number): BufferGeometry {
  const shape = new Shape();
  shape.moveTo(-0.075, 0).lineTo(0, 0.12).lineTo(0.075, 0).lineTo(0, 0.03).closePath();
  return new ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 0.04, radius * 0.93);
}

function drawArch(width: number, height: number): Shape {
  const [side, top, foot] = [width / 2, height / 2, -height / 2];
  const shoulder = top - width * 0.34;
  const shape = new Shape();
  shape.moveTo(-side * 0.9, foot).lineTo(side * 0.9, foot).quadraticCurveTo(side, foot, side, foot + side * 0.12).lineTo(side, shoulder);
  shape.bezierCurveTo(side, shoulder + width * 0.2, side * 0.55, top, 0, top).bezierCurveTo(-side * 0.55, top, -side, shoulder + width * 0.2, -side, shoulder);
  return shape.lineTo(-side, foot + side * 0.12).quadraticCurveTo(-side, foot, -side * 0.9, foot);
}

const buildPanel = (width: number, height: number, depth: number) => new ExtrudeGeometry(drawArch(width, height), { depth, bevelThickness: depth * 0.28, bevelSize: depth * 0.22, bevelSegments: 3, curveSegments: 20 }).translate(0, 0, -depth);

function buildRim(width: number, height: number, edge: number): BufferGeometry {
  const shape = drawArch(width, height);
  shape.holes.push(drawArch(width - edge * 2, height - edge * 2));
  return new ExtrudeGeometry(shape, { depth: edge * 0.4, bevelThickness: edge * 0.3, bevelSize: edge * 0.18, bevelSegments: 3, curveSegments: 20 });
}

function buildPicture(width: number, height: number): BufferGeometry {
  const geometry = new ShapeGeometry(drawArch(width, height), 20);
  const [spots, uvs] = [geometry.getAttribute("position"), geometry.getAttribute("uv")];
  for (let at = 0; at < spots.count; at += 1) uvs.setXY(at, spots.getX(at) / width + 0.5, spots.getY(at) / height + 0.5);
  return geometry;
}
