import { Color, CylinderGeometry, ExtrudeGeometry, Group, InstancedBufferAttribute, InstancedMesh, LatheGeometry, Mesh, MeshStandardMaterial, Shape, Vector2, type BufferGeometry, type Object3D } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { HERO_FRAGMENT_PARS, HERO_PUT_FOG, HERO_PUT_LIGHT, HERO_READ_LIGHT, HERO_VERTEX_PARS, patchHeroMaterial } from "../hero/hero-shading";
import type { SharedUniforms } from "../world-material";

export type FigureBody = { radius: number; height: number };
type Part = "plinth" | "trim";
type PartMaterials = Record<"wood" | "metal", MeshStandardMaterial>;

export const PLINTH_HEIGHT = 0.085;
const WOOD = new Color("#5a3b25");
const FIRST_ROOM = 8;

/// Дерево й метал усіх фігурок з портретом: однакові частини одного розміру малюються одним викликом, окремою лишається тільки постать.
/// Сама частина стоїть у фігурці без матеріалу: вона несе місце, а пелена заклинання може її накрити чи сховати.
export class PortraitYard extends Group {
  private readonly materials: PartMaterials;
  private readonly molds = new Map<string, PortraitMold>();

  constructor(shared: SharedUniforms) {
    super();
    this.matrixAutoUpdate = false;
    this.materials = {
      wood: createFigureMaterial(shared, "figure-part", { color: "#ffffff", roughness: 0.62 }),
      metal: createFigureMaterial(shared, "figure-part", { color: "#ffffff", roughness: 0.36, metalness: 0.85 }),
    };
  }

  /// Фігурка забирає форму свого розміру; остання, що йде, звільняє її памʼять.
  enter(figure: Object3D, body: FigureBody, tone: Color): { mold: PortraitMold; parts: Record<Part, Mesh>; leave: () => void } {
    const key = `${body.radius}:${body.height}`;
    const mold = this.molds.get(key) ?? new PortraitMold(body, this.materials);
    if (!this.molds.has(key)) this.add(...Object.values(mold.batches));
    this.molds.set(key, mold);
    const parts = mold.enter(figure, tone);
    return { mold, parts, leave: () => {
      mold.members.delete(figure);
      if (mold.members.size) return;
      this.molds.delete(key);
      mold.dispose();
    } };
  }

  /// Місця збираємо перед самим кадром, коли всі фігурки вже записали рух і видимість.
  override updateMatrixWorld(force?: boolean) {
    this.molds.forEach((mold) => mold.gather());
    super.updateMatrixWorld(force);
  }

  dispose() {
    this.molds.forEach((mold) => mold.dispose());
    this.molds.clear();
    Object.values(this.materials).forEach((material) => material.dispose());
    this.removeFromParent();
  }
}

class PortraitMold {
  readonly members = new Map<Object3D, { parts: Record<Part, Mesh>; tone: Color }>();
  readonly batches: Record<Part, PartBatch>;
  /// Скільки місця має постать над підставкою.
  readonly room: { width: number; height: number };

  constructor(body: FigureBody, { wood, metal }: PartMaterials) {
    const radius = (body.radius / 1000) * 0.95;
    this.room = { width: radius * 3.4, height: (body.height / 1000) * 0.92 };
    this.batches = { plinth: new PartBatch(buildPlinth(radius), wood, true), trim: new PartBatch(buildTrim(radius), metal, false) };
  }

  enter(figure: Object3D, tone: Color): Record<Part, Mesh> {
    const place = (part: Part) => new Mesh(this.batches[part].geometry, []);
    const parts = { plinth: place("plinth"), trim: place("trim") };
    this.members.set(figure, { parts, tone });
    return parts;
  }

  gather() {
    this.members.forEach((_, figure) => figure.updateMatrixWorld());
    const shown = [...this.members].filter(([figure]) => figure.visible).map(([, member]) => member);
    for (const part of ["plinth", "trim"] as const) this.batches[part].fill(shown.map(({ parts, tone }) => ({ mesh: parts[part], color: part === "plinth" ? WOOD : tone })));
  }

  dispose() {
    Object.values(this.batches).forEach((batch) => batch.dispose());
  }
}

class PartBatch extends InstancedMesh<BufferGeometry, MeshStandardMaterial> {
  constructor(geometry: BufferGeometry, material: MeshStandardMaterial, castShadow: boolean) {
    super(geometry, material, 0);
    this.makeRoom(FIRST_ROOM);
    Object.assign(this, { castShadow, receiveShadow: true, matrixAutoUpdate: false, visible: false });
  }

  fill(parts: readonly { mesh: Mesh; color: Color }[]) {
    const drawn = parts.filter(({ mesh }) => mesh.layers.mask !== 0);
    if (drawn.length > this.instanceMatrix.count) this.makeRoom(drawn.length * 2);
    drawn.forEach(({ mesh, color }, at) => {
      this.setMatrixAt(at, mesh.matrixWorld);
      this.setColorAt(at, color);
    });
    this.count = drawn.length;
    this.visible = drawn.length > 0;
    if (!drawn.length) return;
    this.instanceMatrix.needsUpdate = this.instanceColor!.needsUpdate = true;
    this.computeBoundingSphere();
  }

  override dispose() {
    this.removeFromParent();
    this.geometry.dispose();
    return super.dispose();
  }

  private makeRoom(room: number) {
    super.dispose();
    this.instanceMatrix = new InstancedBufferAttribute(new Float32Array(room * 16), 16);
    this.instanceColor = new InstancedBufferAttribute(new Float32Array(room * 3), 3);
  }
}

const VERTEX_WORLD = /* glsl */ ` vec4 heroAt=vec4(transformed,1.); vec3 heroOut=objectNormal;
#ifdef USE_INSTANCING
 heroAt=instanceMatrix*heroAt; heroOut=mat3(instanceMatrix)*heroOut;
#endif
 vWorld=(modelMatrix*heroAt).xyz; vWorldNormal=normalize(mat3(modelMatrix)*heroOut);`;

export function createFigureMaterial(shared: SharedUniforms, key: string, look: ConstructorParameters<typeof MeshStandardMaterial>[0]) {
  return patchHeroMaterial(new MeshStandardMaterial({ metalness: 0, ...look }), key, shared, {}, (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>\n${HERO_VERTEX_PARS}`).replace("#include <project_vertex>", `#include <project_vertex>\n${VERTEX_WORLD}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${HERO_FRAGMENT_PARS}`)
      .replace("#include <map_fragment>", `#include <map_fragment>\n${HERO_READ_LIGHT}\n float cavity=1.;`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${HERO_PUT_LIGHT}`)
      .replace("#include <fog_fragment>", HERO_PUT_FOG);
  });
}

const buildPlinth = (radius: number) =>
  new LatheGeometry([[0, 0], [radius, 0], [radius, 0.018], [radius * 0.97, 0.03], [radius * 0.9, 0.034], [radius * 0.88, 0.056], [radius * 0.8, 0.074], [radius * 0.72, PLINTH_HEIGHT], [0, PLINTH_HEIGHT]].map(([x, y]) => new Vector2(x, y)), 48);
const buildTrim = (radius: number) => mergeGeometries([new CylinderGeometry(radius * 0.915, radius * 0.985, 0.012, 48, 1, false).translate(0, 0.035, 0).toNonIndexed(), buildPointer(radius)])!;

/// Стрілка на підставці показує, куди дивиться учасник, хоч портрет і повертається до камери.
function buildPointer(radius: number): BufferGeometry {
  const shape = new Shape();
  shape.moveTo(-0.075, 0).lineTo(0, 0.12).lineTo(0.075, 0).lineTo(0, 0.03).closePath();
  return new ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 0.04, radius * 0.93);
}
