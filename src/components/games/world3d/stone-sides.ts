import { Vector3, type BufferGeometry } from "three";
import { findLayerIndex, findTileMeters } from "./surface-layers";

const HEWN = findLayerIndex("hewn");
/// Якими осями Blender розклав малюнок на грані, що дивиться вздовж x, y та z.
const MAPS = [["y", "z"], ["x", "z"], ["x", "y"]] as const;
const known = new WeakSet<BufferGeometry>();

/// Камінь тягнуть під довжину й товщину стіни, а малюнок має лишатися в масштабі. Вісь грані лежить у дробі номера шару: 0,1 — x, 0,2 — y, 0,3 — z.
export function markStoneSides(geometry: BufferGeometry): BufferGeometry {
  const index = geometry.getIndex();
  if (!index || known.has(geometry)) return geometry;
  known.add(geometry);
  const { position, uv, meta } = geometry.attributes;
  const tile = findTileMeters("hewn");
  const spots = [new Vector3(), new Vector3(), new Vector3()];
  for (let first = 0; first < index.count; first += 3) {
    const corners = [0, 1, 2].map((step) => index.getX(first + step));
    if (Math.floor(meta.getX(corners[0])) !== HEWN) continue;
    corners.forEach((corner, step) => spots[step].fromBufferAttribute(position, corner));
    const misses = MAPS.map(([across, along]) => [1, 2].reduce((sum, step) => sum
      + Math.abs((uv.getX(corners[step]) - uv.getX(corners[0])) * tile - spots[step][across] + spots[0][across])
      + Math.abs((uv.getY(corners[step]) - uv.getY(corners[0])) * tile - spots[step][along] + spots[0][along]), 0));
    const side = misses.indexOf(Math.min(...misses));
    corners.forEach((corner) => meta.setX(corner, HEWN + (side + 1) / 10));
  }
  return geometry;
}

/// Те саме в шейдері копій: world-material.ts.
export function scaleStoneUv(layer: number, u: number, v: number, { x, y, z }: Vector3): [number, number] {
  const side = Math.round((layer % 1) * 10);
  return side === 1 ? [v * z, u * y] : side === 2 ? [u * x, v * z] : side === 3 ? [u * x, v * y] : [u, v];
}
