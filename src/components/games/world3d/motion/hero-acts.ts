import type { ClipName } from "./motion-clips";

/// contact — частка дії, коли клинок торкається цілі, заклинання вилітає чи спускають тятиву; stays — герой лишається в останній позі; isLow — тіло лежить чи котиться;
/// grips — друга рука не сходить із держака; armed — річ у руках, навіть якщо досі висіла; string — секунди кліпу, поки пальці тримають тятиву; onlyArms — ноги й таз лишаються в стійці; fast — змах, який не можна пригальмувати (armed — завжди такий); until — секунда кліпу, на якій дія уривається; kneels — кінчається на коліні того, хто досі лежить.
export type Act = { clips: readonly ClipName[]; contact: number; rate?: number; stays?: boolean; isLow?: boolean; grips?: boolean; armed?: boolean; onlyArms?: boolean; fast?: boolean; string?: readonly [number, number]; until?: number; kneels?: boolean };
export const ACTS = {
  chop: { clips: ["chop"], contact: 0.52, rate: 1.25, armed: true },
  slash: { clips: ["slash", "slashBack"], contact: 0.199, rate: 0.85, armed: true },
  cut: { clips: ["cut", "cutBack"], contact: 0.213, rate: 0.85, armed: true },
  throw: { clips: ["throw"], contact: 0.45, rate: 1.1, fast: true },
  shoot: { clips: ["throw"], contact: 0.45, rate: 1.1, fast: true },
  punch: { clips: ["cross"], contact: 0.35, fast: true },
  bash: { clips: ["bash"], contact: 0.4, fast: true },
  cast: { clips: ["castStart", "castThrow", "castEnd"], contact: 0.45, rate: 1.05, fast: true },
  hurt: { clips: ["hitChest"], contact: 0.2, rate: 0.8, grips: true },
  hurtHead: { clips: ["hitHead"], contact: 0.2, rate: 0.8, grips: true },
  block: { clips: ["block"], contact: 0.3, rate: 1.2, grips: true },
  dodge: { clips: ["roll"], contact: 0.3, rate: 1.15, fast: true, isLow: true },
  fall: { clips: ["death"], contact: 0.6, stays: true, isLow: true },
  rise: { clips: ["standUp"], contact: 0.6, isLow: true },
  touch: { clips: ["interact"], contact: 0.4, rate: 1.2 },
  drink: { clips: ["drink"], contact: 0.5 },
  jump: { clips: ["jumpUp"], contact: 0.5, grips: true },
  land: { clips: ["jumpLand"], contact: 0.1, grips: true },
  cheer: { clips: ["cheer"], contact: 0.5 },
  nod: { clips: ["nod"], contact: 0.5 },
} satisfies Record<string, Act>;
export type ActName = keyof typeof ACTS;
