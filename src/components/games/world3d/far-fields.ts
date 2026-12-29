import type { WorldNode } from "@/rules/world3d/nodes";
import { findLayerIndex } from "./surface-layers";

/// Поля за селом розмічає одна сітка меж: build-outskirts садить уздовж неї живоплоти, а world-material фарбує між ними стерню й луку.
const ACRE = 36;
const [ACROSS, ALONG] = [[0.94, 0.34], [-0.34, 0.94]] as const;
export const FIELDS = { from: 14, to: 64 };
const findBend = (x: number, z: number) => 3.5 * Math.sin(x * 0.05 + z * 0.03);

const PLAIN: readonly number[] = [findLayerIndex("grass"), findLayerIndex("meadow")];
/// Гайки й кущі стоять за травою й лукою, а орють землю лише там, де на карті є дах; склепіння печери — не дах.
export const isPlain = (beyond: number) => PLAIN.includes(beyond);
export const hasRoof = (nodes: readonly WorldNode[]) => nodes.some((node) => node.kind === "roof" && node.shape !== "vault");

type Spot = readonly [x: number, z: number];
const findAcre = (x: number, z: number): Spot => [(x * ACROSS[0] + z * ACROSS[1] + findBend(x, z)) / ACRE, (x * ALONG[0] + z * ALONG[1] + findBend(x, z)) / ACRE];
const findCrop = (column: number, row: number) => (((column + 2 * row) % 3) + 3) % 3;
export const isStubble = (x: number, z: number) => {
  const [column, row] = findAcre(x, z);
  return findCrop(Math.floor(column), Math.floor(row)) === 0;
};

/// Точка на полі за його координатами; вигин меж знімаємо двома наближеннями.
function placeOnAcre(column: number, row: number): Spot {
  let [x, z] = [0, 0];
  for (let pass = 0; pass < 3; pass += 1) {
    const [across, along] = [column * ACRE - findBend(x, z), row * ACRE - findBend(x, z)];
    [x, z] = [across * ACROSS[0] + along * ALONG[0], across * ACROSS[1] + along * ALONG[1]];
  }
  return [x, z];
}

type Edge = { minX: number; minZ: number; maxX: number; maxZ: number };
const listAcres = ({ minX, minZ, maxX, maxZ }: Edge) => {
  const reach = Math.ceil((Math.hypot(maxX - minX, maxZ - minZ) / 2 + FIELDS.to * 1.5) / ACRE);
  const [middleColumn, middleRow] = findAcre((minX + maxX) / 2, (minZ + maxZ) / 2).map(Math.round);
  return Array.from({ length: (2 * reach + 1) ** 2 }, (_, at) => [middleColumn - reach + (at % (2 * reach + 1)), middleRow - reach + Math.floor(at / (2 * reach + 1))] as const);
};

/// Живопліт іде вздовж цілого боку стерні, один бік із чотирьох лишається відкритим.
export const listHedgeSpots = (edge: Edge, step: number): Spot[] =>
  listAcres(edge).filter(([column, row]) => findCrop(column, row) === 0).flatMap(([column, row]) =>
    Array.from({ length: Math.round(ACRE / step) }, (_, at) => (at + 0.5) / Math.round(ACRE / step)).flatMap((share) =>
      [placeOnAcre(column, row + share), placeOnAcre(column + share, row), placeOnAcre(column + 1, row + share)]));

/// Гайок стоїть куртиною посеред кожної третьої луки.
export const listGroves = (edge: Edge): Spot[] =>
  listAcres(edge).filter(([column, row]) => findCrop(column, row) === 1 && (column - row) % 2 === 0).map(([column, row]) => placeOnAcre(column + 0.5, row + 0.5));

export const ACRE_PARS = /* glsl */ `
uniform bool uFarmed;
vec2 findAcre(vec2 p){ return (mat2(${ACROSS[0]},${ALONG[0]},${ACROSS[1]},${ALONG[1]})*p+3.5*sin(p.x*.05+p.y*.03))/${ACRE}.; }`;

export const PAINT_ACRES = /* glsl */ `
  if(far>.5&&uFarmed){ vec2 acre=findAcre(p), cell=floor(acre), inside=min(acre-cell,1.-acre+cell); float crop=mod(cell.x+2.*cell.y,3.), away=length(outside)/uGroundScale, sown=(1.-cliff)*smoothstep(${FIELDS.from - 4}.,${FIELDS.from + 2}.,away)*smoothstep(${FIELDS.to + 26}.,${FIELDS.to}.,away)*smoothstep(.0,.07,min(inside.x,inside.y)+(wavy-.5)*.09+(fine-.5)*.09-.02);
    float rows=.09*sin(acre.x*${ACRE}.*2.1)*smoothstep(1.4,.5,max(length(stepX.xz),length(stepY.xz)));
    paint.rgb*=mix(vec3(1.),crop<.5?mix(vec3(1.),vec3(1.4,1.27,.92),uDaylight)*(1.+rows):crop<1.5?vec3(.93,.98,.88):vec3(1.),sown); }`;
