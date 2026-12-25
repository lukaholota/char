import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from "three";
import { createDice } from "./mesh-writer";

const SIDE = 256;
const WAVES = 46;
const TURN = Math.PI * 2;

export const WATER_PARS = /* glsl */ `
uniform sampler2D uWater; uniform float uPace;
float waterHash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float waterNoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(waterHash(i),waterHash(i+vec2(1,0)),f.x),mix(waterHash(i+vec2(0,1)),waterHash(i+vec2(1,1)),f.x),f.y); }
/// Дві копії візерунка по черзі зносить течією: кожна зникає раніше, ніж встигне розтягтися. xy — нахил, z — висота від -0.5, w — плетиво піни.
vec4 driftWater(vec2 p,vec2 flow,vec2 scale,float period){
  vec2 dx=dFdx(p)*scale, dy=dFdy(p)*scale; float t=uTime*uPace/period+textureLod(uWater,p*.023,3.).z*.7; float a=fract(t), b=fract(t+.5), share=abs(a*2.-1.);
  vec4 first=textureGrad(uWater,(p-flow*(a-.5)*period)*scale+floor(t)*vec2(.37,.71),dx,dy), second=textureGrad(uWater,(p-flow*(b-.5)*period)*scale+floor(t+.5)*vec2(.37,.71)+.31,dx,dy);
  vec4 found=mix(first,second,share); return vec4((found.xyz-.5)/sqrt(share*share+(1.-share)*(1.-share)),found.w); }
`;

let known: Uint8Array<ArrayBuffer> | null = null;

/// Один візерунок без швів на всю воду: нахил хвилі, її висота й плетиво піни; дрібні рівні самі гасять мерехтіння вдалині.
export function createWaterTexture(): DataTexture {
  known ??= paintWater();
  const texture = new DataTexture(known, SIDE, SIDE, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function paintWater(): Uint8Array<ArrayBuffer> {
  const heights = raiseWaves();
  const web = weaveFoam();
  const pixels = new Uint8Array(SIDE * SIDE * 4);
  const at = (x: number, y: number) => heights[((y + SIDE) % SIDE) * SIDE + ((x + SIDE) % SIDE)];
  for (let y = 0; y < SIDE; y += 1)
    for (let x = 0; x < SIDE; x += 1) {
      const slope = [at(x + 1, y) - at(x - 1, y), at(x, y + 1) - at(x, y - 1)];
      pixels.set([...slope.map((rise) => clampByte(0.5 + rise * 4.5)), clampByte(at(x, y)), clampByte(web[y * SIDE + x])], (y * SIDE + x) * 4);
    }
  return pixels;
}

const clampByte = (value: number) => Math.max(0, Math.min(255, Math.round(value * 255)));

function raiseWaves(): Float32Array {
  const dice = createDice(4177);
  const sines = Float32Array.from({ length: SIDE }, (_, index) => Math.sin((index / SIDE) * TURN));
  const heights = new Float32Array(SIDE * SIDE);
  for (let wave = 0; wave < WAVES; wave += 1) {
    const [reach, turn, shift] = [2 + 20 * (wave / WAVES) ** 1.7, dice.roll() * TURN, Math.floor(dice.roll() * SIDE)];
    const [stepX, stepY] = [Math.round(Math.cos(turn) * reach), Math.round(Math.sin(turn) * reach)];
    const power = reach ** -1.05;
    for (let y = 0; y < SIDE; y += 1) for (let x = 0; x < SIDE; x += 1) heights[y * SIDE + x] += (1 - Math.abs(sines[(x * stepX + y * stepY + shift) & (SIDE - 1)])) * power;
  }
  return spreadEvenly(heights);
}

/// Розтягує значення так, щоб середина лягла на 0.5, а розкид заповнив діапазон.
function spreadEvenly(values: Float32Array): Float32Array {
  const middle = values.reduce((sum, value) => sum + value, 0) / values.length;
  const spread = Math.sqrt(values.reduce((sum, value) => sum + (value - middle) ** 2, 0) / values.length);
  return values.map((value) => 0.5 + (value - middle) / (spread * 5));
}

/// Стінки між бульбашками двох розмірів.
function weaveFoam(): Float32Array {
  const [large, small] = [findCellWalls(9, 91), findCellWalls(26, 37)];
  return large.map((wall, index) => Math.min(1, wall * 0.62 + small[index] * 0.5));
}

function findCellWalls(cells: number, seed: number): Float32Array {
  const dice = createDice(seed);
  const spots = Array.from({ length: cells * cells }, () => [dice.roll(), dice.roll()] as const);
  const walls = new Float32Array(SIDE * SIDE);
  for (let index = 0; index < walls.length; index += 1) {
    const [x, y] = [((index % SIDE) / SIDE) * cells, (Math.floor(index / SIDE) / SIDE) * cells];
    let [nearest, next] = [9, 9];
    for (let row = Math.floor(y) - 1; row <= Math.floor(y) + 1; row += 1)
      for (let column = Math.floor(x) - 1; column <= Math.floor(x) + 1; column += 1) {
        const spot = spots[((row + cells) % cells) * cells + ((column + cells) % cells)];
        const away = Math.hypot(column + spot[0] - x, row + spot[1] - y);
        if (away < nearest) [nearest, next] = [away, nearest];
        else if (away < next) next = away;
      }
    walls[index] = Math.max(0, 1 - (next - nearest) * 1.9);
  }
  return walls;
}
