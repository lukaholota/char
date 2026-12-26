/// Пласти печерної породи: товщина 0,4–2,3 м. Розломи ділять товщу на ділянки по 9 м, і кожна нахилена у свій бік на 9–14°: однаковий нахил усюди читався б рядами кладки.
/// Одна й та сама формула рахує уступи стіни, стелі й арки та малюнок у шейдері, тож тінь лягає точно під виступ.
const [BED, UNEVEN] = [1.35, 0.95];
const [FAULT_STRIDE, FAULT_THROW] = [9, 1.6];
const [DIP, DIP_UNEVEN, TURN] = [0.16, 0.09, 6.283];
/// Пласт ламається кутом кожні півтора-два метри, тож шов не йде довгою рівною лінією.
const KINK = 0.34;

export const rollBed = (bed: number) => { const value = Math.sin(bed * 12.9898) * 91.3458; return value - Math.floor(value); };

/// Висота в товщі породи: рівна поверхня пласта тримає одне значення, хоч як він нахилений.
export function findBedLevel(x: number, y: number, z: number): number {
  const fault = Math.floor((z * 0.866 - x * 0.5 + y * 0.5) / FAULT_STRIDE + 0.35 * Math.sin(x * 0.31 + y * 0.4));
  const turn = rollBed(fault) * TURN;
  const bend = x * 0.31 - z * 0.27 + y * 0.16;
  const kink = bend + 0.35 * Math.sin(bend * 2.3 + y * 0.9);
  return y + (x * Math.cos(turn) + z * Math.sin(turn)) * (DIP + DIP_UNEVEN * rollBed(fault + 0.5)) + Math.sin(x * 0.26 - z * 0.3 + 1.3 * Math.sin(z * 0.07 + y * 0.12)) * 0.8
    + Math.abs(kink - Math.floor(kink) - 0.5) * 2 * KINK + rollBed(fault + 0.2) * FAULT_THROW;
}

export type Bed = { bed: number; above: number; thick: number };

/// Склепіння й арка нижчі за стіну, тож і пласти в них тонші: 0,15–0,85 м.
const [LEDGE, LEDGE_UNEVEN] = [0.5, 0.35];
export const readLedge = (level: number): Bed => readBed(level, LEDGE, LEDGE_UNEVEN);

export function readBed(level: number, step = BED, uneven = UNEVEN): Bed {
  const findLow = (bed: number) => bed * step + uneven * rollBed(bed);
  const near = Math.floor(level / step);
  const bed = level < findLow(near) ? near - 1 : near;
  return { bed, above: level - findLow(bed), thick: findLow(bed + 1) - findLow(bed) };
}

/// Уздовж пласт то випинається, то ховається брилами по 0,9–2,3 м, і межі їх косі: прямовисні стики складалися б у сітку.
const [BLOCK, BLOCK_UNEVEN, LEAN] = [0.9, 1.4, 2.4];
export const findBlock = (bed: number, above: number, along: number) =>
  (along + above * LEAN * (rollBed(bed * 2.7 + 0.4) - 0.5)) / (BLOCK + BLOCK_UNEVEN * rollBed(bed * 3.1 + 0.7)) + rollBed(bed + 0.37) * 7;

const number = (value: number) => value.toFixed(3);
export const ROCK_BEDS = /* glsl */ `
#ifndef ROCK_BEDS
#define ROCK_BEDS
float rollBed(float bed){ return fract(sin(bed*12.9898)*91.3458); }
float findBedLevel(vec3 at){ float fault=floor((at.z*.866-at.x*.5+at.y*.5)/${number(FAULT_STRIDE)}+.35*sin(at.x*.31+at.y*.4)), turn=rollBed(fault)*${number(TURN)}, bend=at.x*.31-at.z*.27+at.y*.16, kink=bend+.35*sin(bend*2.3+at.y*.9);
  return at.y+dot(at.xz,vec2(cos(turn),sin(turn)))*(${number(DIP)}+${number(DIP_UNEVEN)}*rollBed(fault+.5))+sin(at.x*.26-at.z*.3+1.3*sin(at.z*.07+at.y*.12))*.8+abs(fract(kink)-.5)*${number(2 * KINK)}+rollBed(fault+.2)*${number(FAULT_THROW)}; }
/// Номер пласта, відстань від його низу й товщина.
vec3 readBed(float level){ float bed=floor(level/${number(BED)}), low=bed*${number(BED)}+${number(UNEVEN)}*rollBed(bed); if(level<low){ bed-=1.; low=bed*${number(BED)}+${number(UNEVEN)}*rollBed(bed); } return vec3(bed,level-low,(bed+1.)*${number(BED)}+${number(UNEVEN)}*rollBed(bed+1.)-low); }
float findBlock(vec3 lies,float along){ return (along+lies.y*${number(LEAN)}*(rollBed(lies.x*2.7+.4)-.5))/(${number(BLOCK)}+${number(BLOCK_UNEVEN)}*rollBed(lies.x*3.1+.7))+rollBed(lies.x+.37)*7.; }
#endif
`;
