import { CubeDepthTexture, DepthTexture, LessEqualCompare, LinearFilter, RedFormat, UnsignedShortType, WebGLCubeRenderTarget, WebGLRenderTarget } from "three";

/// Колір карти тіні ніхто не читає, а three відводить під нього чотири байти на піксель — стільки ж, як під саму глибину. Один канал заощаджує 54 МіБ.
/// Глибина — шістнадцять біт: зсув тіні сонця у двадцять разів більший за їхній крок, ламп — у двісті, тож друга половина памʼяті нічого не дає.
export function buildShadowMap(side: number, isCube: boolean) {
  const target = isCube ? new WebGLCubeRenderTarget(side, { format: RedFormat }) : new WebGLRenderTarget(side, side, { format: RedFormat });
  const depth = isCube ? new CubeDepthTexture(side, UnsignedShortType) : new DepthTexture(side, side, UnsignedShortType);
  depth.compareFunction = LessEqualCompare;
  depth.minFilter = LinearFilter;
  depth.magFilter = LinearFilter;
  return Object.assign(target, { depthTexture: depth });
}
