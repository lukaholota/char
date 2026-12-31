import { Data3DTexture, LinearFilter, RGFormat, RepeatWrapping, UnsignedByteType } from "three";
import { createDice } from "../mesh-writer";

const SIZE = 40;

/// Речовина світиться сама настільки, наскільки насичена її барва: сірий туман живе світлом сцени, жар — своїм. Потребує COMMON_PARS.
export const MATTER_PARS = /* glsl */ `
vec3 readAir(vec3 p){ vec4 lit=readLight(p); return uFogNear*1.35*mix(.35,1.,lit.a)+uFogSun*.22*lit.a+lit.rgb*1.1; }
vec3 findHue(vec3 tint){ return tint/max(max(tint.r,max(tint.g,tint.b)),1e-3); }
float findOwnLight(vec3 hue){ return mix(.22,1.,smoothstep(.12,.6,1.-min(hue.r,min(hue.g,hue.b)))); }
`;

/// Одне забарвлення листя для всіх шарів: приглушене й різне від листка до листка, від темної зелені до пожовклої.
export const LEAF_PARS = /* glsl */ `
vec3 shadeLeaf(vec3 tint,float roll){ return mix(vec3(dot(tint,vec3(.3,.6,.1))),tint,.75)*mix(vec3(.36,.46,.3),vec3(.95,.8,.42),roll*roll); }
`;

/// Безшовний обʼємний шум: r — великі клуби, g — дрібні язики. Рахується один раз на вхід у світ.
export function paintEffectNoise() {
  const [large, fine] = [paintBillows(5, 71), paintBillows(10, 29)];
  const [middle, tiny] = [paintBillows(10, 53), paintBillows(20, 17)];
  const data = new Uint8Array(SIZE ** 3 * 2);
  for (let index = 0; index < SIZE ** 3; index += 1) {
    data[index * 2] = 255 * (large[index] * 0.68 + middle[index] * 0.32);
    data[index * 2 + 1] = 255 * (fine[index] * 0.62 + tiny[index] * 0.38);
  }
  const texture = new Data3DTexture(data, SIZE, SIZE, SIZE);
  texture.format = RGFormat;
  texture.type = UnsignedByteType;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.wrapS = texture.wrapT = texture.wrapR = RepeatWrapping;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/// Відстань до найближчої з розсипаних точок: опуклі клуби замість розмитих плям.
function paintBillows(cells: number, seed: number) {
  const dice = createDice(seed);
  const seeds = Float32Array.from({ length: cells ** 3 * 3 }, () => dice.roll());
  const values = new Float32Array(SIZE ** 3);
  const step = cells / SIZE;
  let index = 0;
  for (let z = 0; z < SIZE; z += 1) for (let y = 0; y < SIZE; y += 1) for (let x = 0; x < SIZE; x += 1, index += 1) values[index] = Math.max(0, 1 - Math.sqrt(findNearest(seeds, cells, x * step, y * step, z * step)));
  return values;
}

function findNearest(seeds: Float32Array, cells: number, x: number, y: number, z: number) {
  const [cx, cy, cz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  let best = 9;
  for (let k = -1; k <= 1; k += 1) for (let j = -1; j <= 1; j += 1) for (let i = -1; i <= 1; i += 1) {
    const at = (((cz + k + cells) % cells) * cells * cells + ((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells)) * 3;
    const [dx, dy, dz] = [cx + i + seeds[at] - x, cy + j + seeds[at + 1] - y, cz + k + seeds[at + 2] - z];
    best = Math.min(best, dx * dx + dy * dy + dz * dz);
  }
  return best;
}
