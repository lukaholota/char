import { ShaderLib } from "three";
import { describe, expect, it } from "vitest";
import { createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";

type Spot = { x: number; y: number; z: number };
type Spread = (isOnTiles: boolean, spot: Spot) => [number, number];

function readSpread(): Spread {
  const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
  createWorldMaterial(createSharedUniforms(), "solid").onBeforeCompile(shader as never, {} as never);
  const written = /vec2 spread=([^;]+);/.exec(shader.fragmentShader)![1].replace(/vWorld\.xz\*([\d.]+)/g, "vec2(vWorld.x*$1,vWorld.z*$1)");
  const read = new Function("onTiles", "vWorld", "vec2", `return ${written}`);
  return (isOnTiles, spot) => read(isOnTiles, spot, (x: number, y: number) => [x, y]);
}

/// У скільки разів малюнок довший в один бік, ніж в інший, на схилі, що дивиться на turn.
function findStretch(spread: Spread, steep: number, turn: number): number {
  const [x, z] = [Math.sin(turn), Math.cos(turn)];
  const uphill = spread(true, { x: -x * Math.cos(steep), y: Math.sin(steep), z: -z * Math.cos(steep) });
  const along = spread(true, { x: z, y: 0, z: -x });
  const sum = uphill[0] ** 2 + uphill[1] ** 2 + along[0] ** 2 + along[1] ** 2;
  const area = Math.abs(uphill[0] * along[1] - uphill[1] * along[0]);
  const gap = Math.sqrt(Math.max(0, sum * sum - 4 * area * area));
  return Math.sqrt((sum + gap) / Math.max(1e-9, sum - gap));
}

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

describe("мох на даху", () => {
  it.each([0, 45, 90, 135, 180, 225, 270, 315])("не тягнеться смугами на схилі, поверненому на %i°", (turn) => {
    const spread = readSpread();
    expect(findStretch(spread, toRadians(30), toRadians(turn))).toBeLessThan(1.2);
    expect(findStretch(spread, toRadians(45), toRadians(turn))).toBeLessThan(1.5);
    expect(findStretch(spread, toRadians(60), toRadians(turn))).toBeLessThan(2.1);
  });

  it("на стінах лишається з висотою", () => {
    const [low, high] = [0, 1].map((y) => readSpread()(false, { x: 2, y, z: 3 }));
    expect(high[1] - low[1]).toBe(1);
  });
});
