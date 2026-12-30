/// Місця брил: хід по землі від заклинача до цілі та гроно з однією великою, що встає біля неї.
/// share — частка шляху, aside, x, z — метри вбік, height — частка від вершини кроку.
export type RunSpot = { share: number; aside: number; height: number };
export type ClusterSpot = { x: number; z: number; height: number };

const RUN_PER_METER = 2.6;
const RUN_FROM = 0.1;
/// Ближче до цілі хід уривається: там встає гроно.
export const RUN_STOPS_METERS = 0.8;

export function listRunSpots(meters: number, most: number, roll: () => number): RunSpot[] {
  const room = meters - RUN_STOPS_METERS;
  const count = Math.min(most, Math.max(0, Math.floor(room * RUN_PER_METER)));
  const end = room / meters;
  return Array.from({ length: count }, (_, index) => {
    const grown = (index + roll() * 0.7) / count;
    return { share: RUN_FROM + Math.max(0, end - RUN_FROM) * grown, aside: (roll() - 0.5) * (0.15 + 0.6 * grown), height: 0.2 + 0.45 * grown ** 1.6 };
  });
}

/// Перша — найбільша: збоку й позаду цілі, щоб не затулити її й не стати між нею та заклиначем. away — кут від заклинача до цілі.
export function listClusterSpots(count: number, radius: number, away: number, roll: () => number): ClusterSpot[] {
  const lead = away + (roll() < 0.5 ? -1 : 1) * (0.6 + roll() * 0.6);
  return Array.from({ length: count }, (_, index) => {
    const turn = lead + (index / count) * Math.PI * 2 + (index ? roll() * 0.5 : 0);
    const far = radius * (index ? 0.65 + roll() * 0.5 : 1);
    return { x: Math.cos(turn) * far, z: Math.sin(turn) * far, height: index ? 0.22 + roll() * 0.36 : 1 };
  });
}
