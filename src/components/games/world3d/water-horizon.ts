import type { Steps } from "@/rules/world3d/movement/steps";
import type { Ground } from "./build-terrain";

type Spot = { x: number; z: number };
type Lattice = { columns: number; rows: number; step: number; findSpot: (index: number) => Spot; isDrawn: (index: number) => boolean };

export const HORIZON_WAYS = 8;
/// Обрій рахується раз на метр, а між вузлами змішується: так берег у відбитті плавний, а побудова дешева.
const SPACING = 1;
const FIRST_LOOK = 0.8;
const LOOK_GROWS = 1.4;
export const FARTHEST = 48;
const REFINES = 4;
const FIRST_GAP = 0.2;

/// Синус кута, до якого земля закриває небо, у 8 напрямках від кожної видної вершини води: 0 — рівно, 255 — прямовисно.
export function* bakeHorizon({ columns, rows, step, findSpot, isDrawn }: Lattice, level: number, ground: Ground): Steps<Uint8Array> {
  const stride = Math.max(1, Math.round(SPACING / step));
  const across = listStops(columns, stride);
  const along = listStops(rows, stride);
  const summit = findSummit(ground) - level;
  const coarse = new Float32Array(across.length * along.length * HORIZON_WAYS).fill(NaN);
  const readStop = (line: number, place: number) => {
    const from = (line * across.length + place) * HORIZON_WAYS;
    if (Number.isNaN(coarse[from])) lookAround(ground, level, summit, findSpot(along[line] * columns + across[place]), coarse, from);
    return from;
  };
  const horizon = new Uint8Array(columns * rows * HORIZON_WAYS);
  for (let row = 0; row < rows; row += 1, yield) {
    const [top, down] = findBetween(along, row, stride);
    for (let column = 0; column < columns; column += 1) {
      const index = row * columns + column;
      if (!isDrawn(index)) continue;
      const [left, right] = findBetween(across, column, stride);
      const [here, beside, below, aslant] = [readStop(top, left), readStop(top, left + 1), readStop(top + 1, left), readStop(top + 1, left + 1)];
      for (let way = 0; way < HORIZON_WAYS; way += 1)
        horizon[index * HORIZON_WAYS + way] = Math.round(mix(mix(coarse[here + way], coarse[beside + way], right), mix(coarse[below + way], coarse[aslant + way], right), down) * 255);
    }
  }
  return horizon;
}

function findSummit({ terrains }: Ground): number {
  return terrains.reduce((top, { at, heights }) => heights.reduce((most, height) => Math.max(most, (at[1] + height) / 1000), top), -Infinity);
}

function listStops(count: number, stride: number): number[] {
  const stops: number[] = [];
  for (let at = 0; at < count - 1; at += stride) stops.push(at);
  return [...stops, count - 1];
}

function findBetween(stops: readonly number[], at: number, stride: number): [number, number] {
  const before = Math.min(Math.floor(at / stride), stops.length - 2);
  return [before, (at - stops[before]) / (stops[before + 1] - stops[before])];
}

function lookAround(ground: Ground, level: number, summit: number, spot: Spot, into: Float32Array, from: number) {
  for (let way = 0; way < HORIZON_WAYS; way += 1) {
    const turn = (way / HORIZON_WAYS) * Math.PI * 2;
    into[from + way] = findHorizon(ground, level, summit, spot, Math.cos(turn), Math.sin(turn));
  }
}

/// Гребінь урвища лежить між кроками, ближче чи далі за найвищий із них: без пошуку в обидва боки обрій стрибав би, щойно крок його переступає.
function findHorizon(ground: Ground, level: number, summit: number, spot: Spot, x: number, z: number): number {
  let [best, crest] = [0, 0];
  const look = (far: number) => {
    const height = ground.findHeight(spot.x + x * far, spot.z + z * far);
    const rise = height === null ? 0 : (height - level) / Math.hypot(far, height - level);
    if (rise > best) [best, crest] = [rise, far];
  };
  for (let far = FIRST_LOOK; far < FARTHEST && summit > far * best; far *= LOOK_GROWS) look(far);
  for (let left = best ? REFINES : 0, gap = crest * FIRST_GAP; left > 0; left -= 1, gap /= 2) {
    const middle = crest;
    look(middle - gap);
    look(middle + gap);
  }
  return best;
}

const mix = (from: number, to: number, share: number) => from + (to - from) * share;
