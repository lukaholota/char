import { BackSide, DoubleSide, FrontSide, Mesh, MeshDepthMaterial, MeshDistanceMaterial, PointLight, Texture, type IUniform, type Light, type Material, type MeshStandardMaterial, type Object3D, type Scene, type WebGLProgram, type WebGLRenderer } from "three";

export type Look = (mesh: Mesh) => Mesh["material"] | undefined;
type ShadowKind = "customDepthMaterial" | "customDistanceMaterial";
type PlainShadow = MeshDepthMaterial | MeshDistanceMaterial;

const SHADOW_SIDES = { [FrontSide]: BackSide, [BackSide]: FrontSide, [DoubleSide]: DoubleSide };
const POLL_MS = 10;
const SLICE_MS = 40;
const QUEUE_TRIES = 5;
const QUEUE_PATIENCE_MS = 5000;
const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

/// Меш без власного матеріалу тіні three малює звичайним, а сторону й виріз бере з основного. Повторюємо цей вибір, щоб програму зібрати наперед.
export class ShadowLooks {
  private readonly plain = new Map<string, PlainShadow>();

  list(scene: Scene): Look[] {
    return listShadowKinds(scene).map((kind) => (mesh) => {
      const { material } = mesh;
      if (!mesh.castShadow || !material) return undefined;
      const own = mesh[kind];
      // Сторону, виріз і карти three переносить і на власний матеріал тіні, а це вже інша програма.
      if (own) return Object.assign(own, readShadowTraits([material].flat()[0]));
      return Array.isArray(material) ? material.map((one) => this.findPlain(kind, one)) : this.findPlain(kind, material);
    });
  }

  dispose() {
    this.plain.forEach((material) => material.dispose());
  }

  private findPlain(kind: ShadowKind, material: Material): PlainShadow {
    const traits = readShadowTraits(material);
    const key = [kind, traits.side, traits.alphaTest > 0, traits.map?.channel, traits.alphaMap?.channel].join();
    const found = this.plain.get(key) ?? (kind === "customDepthMaterial" ? new MeshDepthMaterial() : new MeshDistanceMaterial());
    this.plain.set(key, Object.assign(found, traits));
    return found;
  }
}

function readShadowTraits(material: Material) {
  const { map = null, alphaMap = null, side, shadowSide, alphaToCoverage, alphaTest } = material as MeshStandardMaterial;
  return { side: shadowSide ?? SHADOW_SIDES[side], alphaTest: alphaToCoverage ? 0.5 : alphaTest, map, alphaMap };
}

function listShadowKinds(scene: Scene): ShadowKind[] {
  const kinds = new Set<ShadowKind>();
  scene.traverse((object) => {
    if ((object as Light).isLight && object.castShadow) kinds.add(object instanceof PointLight ? "customDistanceMaterial" : "customDepthMaterial");
  });
  return [...kinds];
}

/// compileAsync чекає лише останню програму кожного матеріалу, а інстанси й тіні мають свої. Перше звертання до програми ще й чекає всю чергу відеокарти, тож питаємо їх тут, коли черга вже порожня.
export async function awaitPrograms(renderer: Pick<WebGLRenderer, "info" | "getContext">, known: ReadonlySet<WebGLProgram> = new Set(), sliceMs = SLICE_MS, tries = QUEUE_TRIES) {
  const programs = ((renderer.info.programs ?? []) as (WebGLProgram & { isReady: () => boolean })[]).filter((program) => !known.has(program));
  for (const program of programs) while (program.program && !program.isReady()) await pause(POLL_MS);
  const deadline = performance.now() + QUEUE_PATIENCE_MS;
  await awaitQueue(renderer, tries, deadline);
  let startedAt = performance.now();
  for (const program of programs) {
    if (!program.program) continue;
    program.getUniforms();
    program.getAttributes();
    if (performance.now() - startedAt < sliceMs) continue;
    await awaitQueue(renderer, tries, deadline);
    startedAt = performance.now();
  }
}

/// Перші кадри світу відеокарта готує секундами. Кадр, намальований під час чекання, знову займає чергу, тож пробуємо ще; втрачений контекст відповідає null. Друга вкладка зі сценою може тримати чергу без кінця, тож після deadline ідемо далі.
async function awaitQueue({ info, getContext }: Pick<WebGLRenderer, "info" | "getContext">, limit: number, deadline: number) {
  const gl = getContext() as WebGL2RenderingContext;
  let frame = -1;
  for (let tries = 0; tries < limit && performance.now() < deadline && frame !== info.render.frame; tries += 1) {
    frame = info.render.frame;
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!fence) return;
    gl.flush();
    do await pause(POLL_MS); while (gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.UNSIGNALED && performance.now() < deadline);
    gl.deleteSync(fence);
  }
}

/// Карту, якої ще нема на відеокарті, three вантажив би посеред кадру, усі разом. Тут кожна йде окремим завданням.
export async function uploadTextures({ properties, initTexture }: Pick<WebGLRenderer, "properties" | "initTexture">, root: Object3D) {
  const isMissing = (value: unknown): value is Texture =>
    value instanceof Texture && value.version > 0 && !value.isRenderTargetTexture && !("isDepthTexture" in value) && (properties.get(value) as { __version?: number }).__version !== value.version;
  const missing = new Set<Texture>();
  root.traverse((object) => {
    for (const material of [(object as Mesh).material ?? []].flat()) {
      const { uniforms = {} } = properties.get(material) as { uniforms?: Record<string, IUniform> };
      Object.values(uniforms).forEach(({ value }) => isMissing(value) && missing.add(value));
    }
  });
  for (const texture of missing) {
    if (isMissing(texture)) initTexture(texture);
    await pause(0);
  }
}
