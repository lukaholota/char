import type { ClipName } from "./motion-clips";

/// contact — частка дії, коли клинок торкається цілі, заклинання вилітає чи спускають тятиву; stays — герой лишається в останній позі; isLow — тіло лежить чи котиться;
/// grips — друга рука не сходить із держака; armed — річ у руках, навіть якщо досі висіла; string — секунди кліпу, поки пальці тримають тятиву; onlyArms — ноги й таз лишаються в стійці; fast — змах, який не можна пригальмувати (armed — завжди такий); until — секунда кліпу, на якій дія уривається; kneels — кінчається на коліні того, хто досі лежить; reach — на скільки довжин ноги вперед дістає удар голим кулаком; freeLeft — ліва кисть показує жест, а не стискає зброю.
export type Act = { clips: readonly ClipName[]; contact: number; rate?: number; stays?: boolean; isLow?: boolean; grips?: boolean; armed?: boolean; onlyArms?: boolean; fast?: boolean; string?: readonly [number, number]; until?: number; kneels?: boolean; reach?: number; freeLeft?: boolean };
export const ACTS = {
  chop: { clips: ["chop"], contact: 0.275, rate: 1.25, armed: true, reach: 0.74 },
  slash: { clips: ["slash", "slashBack"], contact: 0.19, rate: 0.85, armed: true, reach: 1.1 },
  cut: { clips: ["cut", "cutBack"], contact: 0.167, rate: 0.85, armed: true, reach: 0.98 },
  throw: { clips: ["throw"], contact: 0.45, rate: 1.1, fast: true },
  shoot: { clips: ["throw"], contact: 0.45, rate: 1.1, fast: true },
  punch: { clips: ["cross"], contact: 0.35, fast: true, reach: 0.74 },
  bash: { clips: ["bash"], contact: 0.4, fast: true },
  cast: { clips: ["castStart", "castThrow", "castEnd"], contact: 0.45, rate: 1.05, fast: true },
  hurt: { clips: ["hitChest"], contact: 0.2, rate: 0.8, grips: true },
  hurtHead: { clips: ["hitHead"], contact: 0.2, rate: 0.8, grips: true },
  block: { clips: ["block"], contact: 0.3, rate: 1.2, grips: true },
  openShield: { clips: ["shieldOpen"], contact: 0.18 / 0.8, armed: true, onlyArms: true },
  dodge: { clips: ["roll"], contact: 0.3, rate: 1.15, fast: true, isLow: true },
  fall: { clips: ["death"], contact: 0.6, stays: true, isLow: true },
  rise: { clips: ["standUp"], contact: 0.6, isLow: true },
  touch: { clips: ["interact"], contact: 0.4, rate: 1.2 },
  drink: { clips: ["drink"], contact: 0.5 },
  jump: { clips: ["jumpUp"], contact: 0.5, grips: true },
  land: { clips: ["jumpLand"], contact: 0.1, grips: true },
  cheer: { clips: ["cheer"], contact: 0.5 },
  nod: { clips: ["nod"], contact: 0.5 },
  like: { clips: ["thumbsUp"], contact: 0.3, freeLeft: true },
  threat: { clips: ["threaten"], contact: 0.3 },
  despair: { clips: ["despair"], contact: 0.4, isLow: true },
  rage: { clips: ["rage"], contact: 0.3 },
  dance: { clips: ["dance"], contact: 0.1, fast: true },
  bow: { clips: ["takeBow"], contact: 0.4 },
} satisfies Record<string, Act>;
export type ActName = keyof typeof ACTS;
