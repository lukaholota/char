import { GLSL3, LinearFilter, LinearMipmapLinearFilter, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, RawShaderMaterial, RepeatWrapping, Scene, UnsignedByteType, WebGLArrayRenderTarget, type WebGLRenderer } from "three";
import { SURFACE_LAYERS, type SurfaceLayer } from "./surface-layers";
import { buildPatternShader, findNormalStrength } from "./surface-patterns";
import type { SheetSet } from "../world-client";
import { aimPhoto, createPhotoMaterial, loadSurfacePhotos, isPhoto, PHOTO_LAYERS, releasePhotos } from "./surface-photos";

const VERTEX = /* glsl */ `in vec3 position; in vec2 uv; out vec2 vPoint; void main(){ vPoint=uv; gl_Position=vec4(position.xy,0.,1.); }`;
/// Один великий шейдер на всі матеріали компілюється довго: ділимо на невеликі програми.
const LAYERS_PER_PROGRAM = 8;
/// Клітинка матеріалу дорівнює клітинці свого атласу, інакше копіювання бере чужі точки.
export const SHEET_SIDES: Record<SheetSet, number> = { light: 256, high: 512, ultra: 1024 };

export type SurfaceTextures = { color: WebGLArrayRenderTarget; detail: WebGLArrayRenderTarget; dispose: () => void };

const createTarget = (side: number, anisotropy: number, layers: number = SURFACE_LAYERS.length) =>
  new WebGLArrayRenderTarget(side, side, layers, {
    type: UnsignedByteType, depthBuffer: false, wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: false, anisotropy,
  });

export const findStorage = (renderer: WebGLRenderer, target: WebGLArrayRenderTarget) => (renderer.properties.get(target.texture) as { __webglTexture: WebGLTexture }).__webglTexture;

/// three виділяє лише нульовий рівень, а дрібні добудовує згодом: Metal тоді тримає обидві копії. Незмінне сховище одразу має всі рівні.
function allocateLevels(renderer: WebGLRenderer, target: WebGLArrayRenderTarget) {
  renderer.initRenderTarget(target);
  const gl = renderer.getContext() as WebGL2RenderingContext;
  renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, findStorage(renderer, target));
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(target.width) + 1, gl.RGBA8, target.width, target.height, target.depth);
  renderer.state.unbindTexture();
}

export async function paintSurfaceTextures(renderer: WebGLRenderer, sheets: SheetSet, isCurrent: () => boolean, extraLayers = 0): Promise<SurfaceTextures | null> {
  const side = SHEET_SIDES[sheets];
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const detailSide = side < 512 ? side / 2 : side;
  const targets = [createTarget(side, anisotropy, SURFACE_LAYERS.length + extraLayers), createTarget(detailSide, anisotropy)] as const;
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const plane = new PlaneGeometry(2, 2);
  const groups = Array.from({ length: Math.ceil(SURFACE_LAYERS.length / LAYERS_PER_PROGRAM) }, (_, index) => SURFACE_LAYERS.slice(index * LAYERS_PER_PROGRAM, (index + 1) * LAYERS_PER_PROGRAM));
  const quads = groups.map((layers) => {
    const material = new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: VERTEX, fragmentShader: buildPatternShader(layers), blending: NoBlending, depthTest: false, depthWrite: false,
      uniforms: { uLayer: { value: 0 }, uPass: { value: 0 }, uTexel: { value: 1 / detailSide }, uStrength: { value: 1 } },
    });
    const quad = new Mesh(plane, material);
    quad.frustumCulled = false;
    return { layers, material, quad };
  });
  const copier = new Mesh(plane, createPhotoMaterial(VERTEX));
  copier.frustumCulled = false;
  const release = () => {
    plane.dispose();
    copier.material.dispose();
    quads.forEach(({ material }) => material.dispose());
  };
  const dispose = () => targets.forEach((target) => target.dispose());

  scene.add(copier, ...quads.map(({ quad }) => quad));
  const [photos] = await Promise.all([loadSurfacePhotos(sheets, renderer), renderer.compileAsync(scene, camera)]);
  scene.clear();
  if (!isCurrent()) {
    if (photos) releasePhotos(photos);
    release();
    dispose();
    return null;
  }
  type Job = { quad: Mesh<PlaneGeometry, RawShaderMaterial>; layer: SurfaceLayer; pass: number; aim: () => void };
  const jobs = [
    ...quads.flatMap(({ layers, material, quad }) => layers.flatMap((layer) => [0, 1].map((pass): Job => ({ quad, layer, pass, aim: () => {
      material.uniforms.uLayer.value = SURFACE_LAYERS.indexOf(layer);
      material.uniforms.uStrength.value = findNormalStrength(layer);
    } })))).filter(({ layer, pass }) => !photos || !isPhoto(layer, pass)),
    ...(photos ? PHOTO_LAYERS.flatMap((layer) => [0, 1].map((pass): Job => ({ quad: copier, layer, pass, aim: () => aimPhoto(copier.material, photos, layer, targets[pass].width) }))).filter(({ layer, pass }) => isPhoto(layer, pass)) : []),
  ];
  targets.forEach((target) => allocateLevels(renderer, target));
  const previous = renderer.getRenderTarget();
  jobs.forEach(({ quad, layer, pass, aim }, index) => {
    aim();
    quad.material.uniforms.uPass.value = pass;
    targets[pass].texture.generateMipmaps = !jobs.slice(index + 1).some((job) => job.pass === pass);
    scene.add(quad);
    renderer.setRenderTarget(targets[pass], SURFACE_LAYERS.indexOf(layer));
    renderer.render(scene, camera);
    scene.remove(quad);
  });
  if (photos) releasePhotos(photos);
  renderer.setRenderTarget(previous);
  release();
  const textures: SurfaceTextures = { color: targets[0], detail: targets[1], dispose: () => { textures.color.dispose(); textures.detail.dispose(); } };
  return textures;
}

/// Сховище набору незмінне, тож більше шарів — це нове сховище з копією готових, без повернення пікселів у памʼять сторінки.
export function growColorLayers(renderer: WebGLRenderer, textures: SurfaceTextures, layers: number) {
  const { color } = textures;
  const next = createTarget(color.width, color.texture.anisotropy, layers);
  allocateLevels(renderer, next);
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const frame = gl.createFramebuffer()!;
  renderer.state.bindFramebuffer(gl.FRAMEBUFFER, frame);
  renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, findStorage(renderer, next));
  for (let level = 0; color.width >> level; level += 1) for (let layer = 0; layer < color.depth; layer += 1) {
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, findStorage(renderer, color), level, layer);
    gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, level, 0, 0, layer, 0, 0, color.width >> level, color.width >> level);
  }
  renderer.state.unbindTexture();
  renderer.state.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(frame);
  color.dispose();
  textures.color = next;
}
