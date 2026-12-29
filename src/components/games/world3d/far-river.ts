import type { Edge } from "./yards";

/// Русло за краєм карти петляє: [відстань від краю, зсув уздовж нього]. Між вузлами зсув прямий, і кожен вузол є серед рядів далини й води, тож берег, вода й фарба сходяться точно. До першого вузла зсуву нема: на краю карти немає зламу.
export const BENDS = [[13, 0], [36, 3], [60, 7], [100, 8], [160, -2], [240, -14]] as const;
const RAMPS = BENDS.slice(1).map(([to, shift], index) => ({ from: BENDS[index][0], length: to - BENDS[index][0], slope: (shift - BENDS[index][1]) / (to - BENDS[index][0]) }));

export type Rim = { x: number; z: number; far: number };
type Spot = { x: number; z: number };

const findShift = (far: number) => RAMPS.reduce((sum, { from, length, slope }) => sum + slope * Math.min(length, Math.max(0, far - from)), 0);
const measure = ({ minX, minZ, maxX, maxZ }: Edge) => ({ halfX: (maxX - minX) / 2, halfZ: (maxZ - minZ) / 2, centerX: (minX + maxX) / 2, centerZ: (minZ + maxZ) / 2 });

/// Далина розходиться від середини карти. Сусідні боки карти сходяться в куті без зсуву, а протилежні петляють у різні боки.
export function placeFar(edge: Edge, x: number, z: number, far: number): Spot {
  const { halfX, halfZ, centerX, centerZ } = measure(edge);
  const [shareX, shareZ] = [(x - centerX) / halfX, (z - centerZ) / halfZ];
  const isAside = Math.abs(shareX) > Math.abs(shareZ);
  const [out, along, reach] = isAside ? [shareX, shareZ, halfZ + far] : [shareZ, shareX, halfX + far];
  const shift = (findShift(far) * Math.sign(out)) / reach;
  let bent = along;
  /// Обернена до формули findRim: щокроку похибка меншає щонайменше вдвічі.
  for (let pass = 0; shift && pass < 24; pass += 1) bent = along + shift * (1 - bent ** 4);
  return isAside ? { x: centerX + Math.sign(out) * (halfX + far), z: centerZ + bent * reach } : { x: centerX + bent * reach, z: centerZ + Math.sign(out) * (halfZ + far) };
}

/// Точка краю карти, від якої тягнеться це місце далини, й відстань до краю; у межах карти far = 0.
export function findRim(edge: Edge, x: number, z: number): Rim {
  const { halfX, halfZ, centerX, centerZ } = measure(edge);
  const [pastX, pastZ] = [Math.abs(x - centerX) - halfX, Math.abs(z - centerZ) - halfZ];
  const far = Math.max(0, pastX, pastZ);
  const [shareX, shareZ] = [(x - centerX) / (halfX + far), (z - centerZ) / (halfZ + far)];
  const isAside = pastX > pastZ;
  const straighten = (bent: number, out: number, reach: number) => bent - ((findShift(far) * Math.sign(out)) / reach) * (1 - bent ** 4);
  return { x: centerX + (isAside ? shareX : straighten(shareX, shareZ, halfX + far)) * halfX, z: centerZ + (isAside ? straighten(shareZ, shareX, halfZ + far) : shareZ) * halfZ, far };
}

/// Те саме для фарби: лише координата вздовж краю, бо впоперек мапу ґрунту за краєм читають віддзеркаленою. Біля діагоналі за кутом обидва боки сходяться в одну точку, інакше віддзеркалена зелень рветься по лінії.
export const FAR_RIVER_PARS = /* glsl */ `
vec2 findHome(vec2 p){
  float halfX=uGroundFrame.z/uGroundScale*.5, halfZ=uGroundFrame.w/uGroundScale*.5, offX=p.x-uGroundFrame.x-halfX, offZ=p.y-uGroundFrame.y-halfZ, pastX=abs(offX)-halfX, pastZ=abs(offZ)-halfZ, far=max(pastX,pastZ);
  if(far<=0.) return p;
  float shift=${RAMPS.map(({ from, length, slope }) => `${slope.toFixed(6)}*clamp(far-${from}.,0.,${length}.)`).join("+")};
  if(pastX>pastZ){ float reach=halfZ+far, bent=offZ/reach, corner=smoothstep(.96,1.,abs(bent))*far; return vec2(p.x-sign(offX)*corner*.2929,uGroundFrame.y+halfZ+halfZ*(bent-shift*sign(offX)/reach*(1.-bent*bent*bent*bent))+sign(offZ)*corner*.7071); }
  float reach=halfX+far, bent=offX/reach, corner=smoothstep(.96,1.,abs(bent))*far; return vec2(uGroundFrame.x+halfX+halfX*(bent-shift*sign(offZ)/reach*(1.-bent*bent*bent*bent))+sign(offX)*corner*.7071,p.y-sign(offZ)*corner*.2929);
}`;
