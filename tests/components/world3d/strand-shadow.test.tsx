import { Matrix4, ShaderLib, Vector2, WebGLRenderTarget, type Camera, type Material, type Object3D, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from "three";
import { describe, expect, it } from "vitest";
import { buildStrands, paintStrandSpots, STRAND_BOUNDS, type StrandLook } from "@/components/games/world3d/hero/strand-hair";
import { createSharedUniforms } from "@/components/games/world3d/world-material";

const LOOK: StrandLook = { root: "#000", tip: "#000", width: 0.0003, taper: 0.4, gloss: 1, spread: 0.3, thins: 2, solid: 2, loose: 0.001 };
const strands = { spots: paintStrandSpots(new Float32Array(8)), seeds: new Float32Array(2), count: 1, points: 2, whole: 1 };
const { mesh } = buildStrands(createSharedUniforms(), strands, LOOK, { head: new Matrix4(), chest: new Matrix4() }, STRAND_BOUNDS);

function compile(material: Material | undefined, { vertexShader, fragmentShader }: { vertexShader: string; fragmentShader: string }) {
  const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader, fragmentShader };
  material!.onBeforeCompile(shader as WebGLProgramParametersWithUniforms, null as never);
  return shader;
}

describe("тінь волосся", () => {
  it.each([["сонця", () => compile(mesh.customDepthMaterial, ShaderLib.depth)], ["лампи", () => compile(mesh.customDistanceMaterial, ShaderLib.distance)]])("від %s розставляє волосини й упізнає камеру за проєкцією", (_, build) => {
    const { vertexShader } = build();
    expect(vertexShader).toContain("uSpots");
    expect(vertexShader).toContain("isPerspectiveMatrix(projectionMatrix)");
    expect(vertexShader).not.toContain("isOrthographic?");
    expect(vertexShader).not.toContain("#include <worldpos_vertex>");
  });

  it("товщину волосини рахує від розміру карти тіні, а не екрана", () => {
    const map = new WebGLRenderTarget(3072, 1536);
    mesh.onBeforeShadow({ getRenderTarget: () => map } as unknown as WebGLRenderer, null as unknown as Object3D, null as unknown as Camera, null as never, mesh.geometry, mesh.material, null as never);
    expect(compile(mesh.customDepthMaterial, ShaderLib.depth).uniforms.uScreen.value).toEqual(new Vector2(3072, 1536));
  });
});
