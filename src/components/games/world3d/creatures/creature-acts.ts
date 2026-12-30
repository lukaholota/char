import type { ActName } from "../motion/hero-motion";
import type { CreatureFamily } from "./creature-pack";

/// Канали руху: ahead/side/rise — у довжинах ноги, решта — градуси (додатний pitch нахиляє вниз, flap піднімає крила), jaw/strike/spread/bristle/limp — частки 0…1. У двоногих strike вмикає удар, swing веде зброю від замаху до цілі, sweep кладе удар навскіс.
export const CHANNELS = ["ahead", "side", "rise", "pitch", "yaw", "roll", "arch", "neck", "neckYaw", "head", "headYaw", "headRoll", "jaw", "tail", "ears", "strike", "rear", "spread", "flap", "bristle", "limp", "sprawl", "swing", "sweep", "roar", "guard"] as const;
export type Channel = (typeof CHANNELS)[number];
export type Channels = Record<Channel, number>;
type Keys = readonly (readonly [at: number, value: number])[];
export type CreatureAct = { seconds: number; contact: number; keys: Partial<Record<Channel, Keys>>; stays?: boolean };

const BITE: CreatureAct = {
  seconds: 0.95, contact: 0.34,
  keys: {
    ahead: [[0, 0], [0.18, -0.16], [0.34, 0.42], [0.5, 0.4], [0.95, 0]], rise: [[0, 0], [0.18, -0.12], [0.34, 0.03], [0.55, -0.03], [0.95, 0]], pitch: [[0, 0], [0.18, 5], [0.34, -7], [0.55, 2], [0.95, 0]], arch: [[0, 0], [0.18, 14], [0.34, -10], [0.6, 4], [0.95, 0]],
    neck: [[0, 0], [0.18, -20], [0.33, 26], [0.5, 30], [0.95, 0]], head: [[0, 0], [0.2, 4], [0.33, -22], [0.42, 6], [0.95, 0]], jaw: [[0, 0], [0.16, 0.35], [0.3, 1], [0.37, 0.12], [0.66, 0.15], [0.95, 0]],
    headRoll: [[0, 0], [0.3, 12], [0.42, -20], [0.54, 18], [0.66, -10], [0.95, 0]], neckYaw: [[0, 0], [0.38, 0], [0.47, 16], [0.58, -14], [0.7, 6], [0.95, 0]], ears: [[0, 0], [0.14, 1], [0.7, 1], [0.95, 0]], tail: [[0, 0], [0.18, 20], [0.34, 45], [0.95, 0]], bristle: [[0, 0], [0.18, 1], [0.7, 0.8], [0.95, 0]], spread: [[0, 0], [0.2, 0.75], [0.42, 1], [0.6, 0.8], [0.95, 0]], flap: [[0, 0], [0.2, 48], [0.4, -12], [0.95, 0]],
  },
};
const CLAW: CreatureAct = {
  seconds: 1, contact: 0.36,
  keys: {
    ahead: [[0, 0], [0.18, -0.1], [0.36, 0.4], [0.55, 0.36], [1, 0]], rear: [[0, 0], [0.2, 0.75], [0.3, 0.75], [0.44, 0.1], [1, 0]], strike: [[0, 0], [0.17, 0.35], [0.36, 1], [0.5, 0.75], [0.72, 0], [1, 0]], yaw: [[0, 0], [0.18, 9], [0.36, -13], [1, 0]], roll: [[0, 0], [0.2, 6], [0.38, -7], [1, 0]],
    neck: [[0, 0], [0.2, -8], [0.4, 14], [1, 0]], jaw: [[0, 0], [0.16, 0.6], [0.5, 0.75], [1, 0]], ears: [[0, 0], [0.12, 1], [0.7, 1], [1, 0]], tail: [[0, 0], [0.2, 30], [0.4, 10], [1, 0]], bristle: [[0, 0], [0.18, 1], [0.7, 0.8], [1, 0]], spread: [[0, 0], [0.2, 1], [0.6, 1], [1, 0]], flap: [[0, 0], [0.2, 56], [0.4, -10], [0.6, 26], [1, 0]],
  },
};
const HOWL: CreatureAct = {
  seconds: 1.9, contact: 0.62,
  keys: { neck: [[0, 0], [0.3, 16], [0.62, -40], [1.4, -42], [1.9, 0]], head: [[0, 0], [0.62, -24], [1.4, -26], [1.9, 0]], jaw: [[0, 0], [0.4, 0.15], [0.66, 0.65], [1.35, 0.55], [1.6, 0], [1.9, 0]], rise: [[0, 0], [0.3, -0.05], [0.7, 0.02], [1.9, 0]], pitch: [[0, 0], [0.7, -5], [1.4, -5], [1.9, 0]], ears: [[0, 0], [0.5, 1], [1.4, 1], [1.9, 0]], tail: [[0, 0], [0.7, 22], [1.4, 18], [1.9, 0]], spread: [[0, 0], [0.3, 0.2], [0.66, 1], [1.35, 1], [1.9, 0]], flap: [[0, 0], [0.7, 42], [1.4, 30], [1.9, 0]], bristle: [[0, 0], [0.6, 0.6], [1.9, 0]] },
};
const FLINCH: CreatureAct = {
  seconds: 0.62, contact: 0.07,
  keys: { ahead: [[0, 0], [0.12, -0.2], [0.62, 0]], rise: [[0, 0], [0.12, -0.13], [0.35, -0.05], [0.62, 0]], roll: [[0, 0], [0.12, 7], [0.62, 0]], arch: [[0, 0], [0.12, 14], [0.62, 0]], neck: [[0, 0], [0.12, -14], [0.62, 0]], neckYaw: [[0, 0], [0.1, -24], [0.62, 0]], headRoll: [[0, 0], [0.1, 18], [0.62, 0]], jaw: [[0, 0], [0.08, 0.7], [0.3, 0.3], [0.62, 0]], ears: [[0, 0], [0.06, 1], [0.62, 0]], tail: [[0, 0], [0.14, -16], [0.62, 0]], spread: [[0, 0], [0.14, 0.35], [0.62, 0]] },
};
const SNIFF: CreatureAct = {
  seconds: 1.7, contact: 0.6,
  keys: { neck: [[0, 0], [0.5, 62], [1.2, 60], [1.7, 0]], head: [[0, 0], [0.5, 10], [0.7, 4], [0.85, 12], [1.0, 4], [1.2, 10], [1.7, 0]], rise: [[0, 0], [0.5, -0.06], [1.2, -0.06], [1.7, 0]], jaw: [[0, 0], [0.6, 0.08], [1.2, 0], [1.7, 0]] },
};
const NOD: CreatureAct = { seconds: 0.8, contact: 0.3, keys: { neck: [[0, 0], [0.25, 16], [0.5, -4], [0.8, 0]], ears: [[0, 0], [0.4, 0]] } };
const SHARED: Record<ActName, CreatureAct> = {
  chop: BITE, slash: CLAW, cut: CLAW, throw: BITE, shoot: BITE, punch: BITE, bash: CLAW, cast: HOWL, cheer: HOWL,
  hurt: FLINCH, hurtHead: { ...FLINCH, keys: { ...FLINCH.keys, neckYaw: [[0, 0], [0.1, 38], [0.62, 0]], headRoll: [[0, 0], [0.1, -28], [0.62, 0]] } },
  block: { seconds: 0.6, contact: 0.12, keys: { rise: [[0, 0], [0.12, -0.18], [0.35, -0.16], [0.6, 0]], ahead: [[0, 0], [0.12, -0.08], [0.6, 0]], neck: [[0, 0], [0.12, 22], [0.35, 18], [0.6, 0]], jaw: [[0, 0], [0.12, 0.45], [0.4, 0.4], [0.6, 0]], ears: [[0, 0], [0.08, 1], [0.6, 0]], bristle: [[0, 0], [0.12, 1], [0.6, 0]], spread: [[0, 0], [0.14, 0.5], [0.6, 0]] } },
  dodge: { seconds: 0.66, contact: 0.14, keys: { side: [[0, 0], [0.2, 0.42], [0.36, 0.42], [0.66, 0]], rise: [[0, 0], [0.08, -0.16], [0.2, 0.02], [0.36, -0.14], [0.66, 0]], roll: [[0, 0], [0.16, -9], [0.66, 0]], neckYaw: [[0, 0], [0.18, -18], [0.66, 0]], ears: [[0, 0], [0.1, 1], [0.66, 0]], tail: [[0, 0], [0.2, 24], [0.66, 0]] } },
  openShield: { seconds: 0.8, contact: 0.18, keys: {} },
  // Ноги підламуються, тіло завалюється на бік, голова торкається землі останньою.
  fall: { seconds: 1.15, contact: 0.7, stays: true, keys: { rise: [[0, 0], [0.18, 0.02], [0.45, -0.34], [0.72, -1], [0.82, -0.97], [1.15, -1]], roll: [[0, 0], [0.2, 4], [0.45, 26], [0.72, 88], [0.84, 82], [1.15, 86]], side: [[0, 0], [0.45, -0.06], [0.72, -0.22], [1.15, -0.22]], pitch: [[0, 0], [0.4, 7], [0.72, 0]], neck: [[0, 0], [0.15, -22], [0.5, 10], [1.15, 12]], neckYaw: [[0, 0], [0.45, 16], [0.7, 26], [0.86, -20], [0.98, -16], [1.15, -20]], head: [[0, 0], [0.15, -14], [1.15, 6]], jaw: [[0, 0], [0.12, 0.8], [0.7, 0.3], [1.15, 0.42]], limp: [[0, 0], [0.22, 0], [0.66, 1], [1.15, 1]], tail: [[0, 0], [0.2, 26], [0.7, 0], [1.15, -4]], ears: [[0, 0], [0.1, 1], [1.15, 0.5]], arch: [[0, 0], [0.3, -8], [0.72, 6], [1.15, 4]], spread: [[0, 0], [0.3, 0.6], [0.66, 0.4], [1.1, 0]], flap: [[0, 0], [0.45, 14], [1.15, -125]] } },
  rise: { seconds: 1.3, contact: 0.8, keys: { rise: [[0, -1], [0.35, -0.92], [0.75, -0.42], [1.3, 0]], roll: [[0, 86], [0.4, 40], [0.7, 0], [1.3, 0]], side: [[0, -0.22], [0.7, 0]], limp: [[0, 1], [0.3, 1], [0.75, 0]], neckYaw: [[0, -20], [0.3, 0]], neck: [[0, 12], [0.4, -18], [1.3, 0]], jaw: [[0, 0.4], [0.5, 0.1], [1.3, 0]], headRoll: [[0, 0], [0.86, 0], [0.94, 20], [1.02, -20], [1.1, 14], [1.3, 0]] } },
  touch: SNIFF, drink: { ...SNIFF, seconds: 2.2, keys: { ...SNIFF.keys, neck: [[0, 0], [0.5, 66], [1.8, 66], [2.2, 0]], jaw: [[0, 0], [0.6, 0], [0.75, 0.3], [0.9, 0], [1.05, 0.3], [1.2, 0], [1.35, 0.3], [1.5, 0], [2.2, 0]] } },
  jump: { seconds: 0.6, contact: 0.2, keys: { rise: [[0, 0], [0.12, -0.25], [0.26, 0.08], [0.6, 0]], arch: [[0, 0], [0.12, 18], [0.3, -14], [0.6, 0]], pitch: [[0, 0], [0.14, 4], [0.28, -14], [0.6, 6]] } },
  land: { seconds: 0.5, contact: 0.06, keys: { rise: [[0, 0], [0.1, -0.24], [0.5, 0]], pitch: [[0, 6], [0.12, 8], [0.5, 0]], neck: [[0, 0], [0.12, 16], [0.5, 0]] } },
  nod: NOD, like: NOD, bow: NOD, threat: HOWL, rage: HOWL, dance: HOWL, despair: SNIFF,
};
/// Змія: ahead — частка кидка, rise — наскільки вище підвести шию.
const STRIKE: CreatureAct = {
  seconds: 0.95, contact: 0.27,
  keys: { ahead: [[0, 0], [0.15, -0.2], [0.27, 1], [0.4, 0.94], [0.95, 0]], rise: [[0, 0], [0.15, 0.35], [0.27, 0.1], [0.95, 0]], jaw: [[0, 0], [0.14, 0.3], [0.24, 1], [0.31, 0.12], [0.5, 0.12], [0.95, 0]], head: [[0, 0], [0.15, -8], [0.26, -26], [0.33, 14], [0.95, 0]] },
};
const HISS: CreatureAct = { seconds: 1.6, contact: 0.6, keys: { rise: [[0, 0], [0.45, 0.55], [1.2, 0.5], [1.6, 0]], jaw: [[0, 0], [0.4, 0.2], [0.6, 0.9], [1.2, 0.8], [1.6, 0]], head: [[0, 0], [0.5, -10], [1.2, -10], [1.6, 0]] } };
const RECOIL: CreatureAct = { seconds: 0.6, contact: 0.08, keys: { ahead: [[0, 0], [0.12, -0.28], [0.6, 0]], rise: [[0, 0], [0.12, -0.25], [0.6, 0]], headYaw: [[0, 0], [0.1, -46], [0.3, 20], [0.6, 0]], jaw: [[0, 0], [0.08, 0.8], [0.6, 0]] } };
const SERPENT: Partial<Record<ActName, CreatureAct>> = {
  chop: STRIKE, slash: STRIKE, cut: STRIKE, throw: STRIKE, shoot: STRIKE, punch: STRIKE, bash: STRIKE, cast: HISS, cheer: HISS, threat: HISS, rage: HISS, dance: HISS, hurt: RECOIL, hurtHead: RECOIL, block: RECOIL, dodge: RECOIL,
  fall: { seconds: 1.3, contact: 0.7, stays: true, keys: { limp: [[0, 0], [0.25, 0], [0.8, 1], [1.3, 1]], roll: [[0, 0], [0.3, 0], [0.9, 150], [1.3, 138]], rise: [[0, 0], [0.2, 0.5], [0.8, 0]], jaw: [[0, 0], [0.15, 0.9], [1.3, 0.5]], headYaw: [[0, 0], [0.2, 40], [0.45, -35], [0.8, 0]] } },
  rise: { seconds: 1.2, contact: 0.7, keys: { limp: [[0, 1], [0.4, 0.8], [1, 0]], roll: [[0, 138], [0.7, 0], [1.2, 0]] } },
};
/// Слиз: strike — наскільки відросток видовжився, neck — його нахил, bristle — кипіння.
const SLAM: CreatureAct = {
  seconds: 1.15, contact: 0.42,
  keys: { neck: [[0, 0], [0.24, -58], [0.42, 58], [0.62, 66], [1.15, 0]], strike: [[0, 0], [0.24, 0.35], [0.42, 1], [0.62, 0.9], [1.15, 0]], ahead: [[0, 0], [0.24, -0.1], [0.42, 0.16], [0.7, 0.12], [1.15, 0]], rise: [[0, 0], [0.24, 0.5], [0.44, -0.5], [0.62, 0.15], [1.15, 0]] },
};
const BOIL: CreatureAct = { seconds: 1.5, contact: 0.6, keys: { bristle: [[0, 0], [0.5, 1], [1, 0.9], [1.5, 0]], rise: [[0, 0], [0.5, 0.8], [0.75, -0.3], [1.5, 0]], neck: [[0, 0], [0.5, -45], [0.8, 10], [1.5, 0]], strike: [[0, 0], [0.5, 0.5], [1.5, 0]], spread: [[0, 0], [0.5, -0.5], [0.8, 1], [1.5, 0]] } };
const QUIVER: CreatureAct = { seconds: 0.7, contact: 0.08, keys: { rise: [[0, 0], [0.1, -0.8], [0.26, 0.45], [0.42, -0.2], [0.7, 0]], ahead: [[0, 0], [0.12, -0.16], [0.7, 0]], neck: [[0, 0], [0.12, -40], [0.32, 20], [0.7, 0]], neckYaw: [[0, 0], [0.12, 50], [0.7, 0]] } };
const OOZE: Partial<Record<ActName, CreatureAct>> = {
  chop: SLAM, slash: SLAM, cut: SLAM, throw: SLAM, shoot: SLAM, punch: SLAM, bash: SLAM, cast: BOIL, cheer: BOIL, threat: BOIL, rage: BOIL, dance: BOIL, hurt: QUIVER, hurtHead: QUIVER, block: QUIVER, dodge: QUIVER,
  fall: { seconds: 1.8, contact: 0.9, stays: true, keys: { rise: [[0, 0], [0.25, 0.9], [0.6, -0.4], [1, 0]], bristle: [[0, 0], [0.25, 0.8], [0.7, 0]], neck: [[0, 0], [0.3, -50], [0.9, 30], [1.8, 30]], limp: [[0, 0], [0.3, 0], [1.2, 0.92], [1.8, 1]] } },
  rise: { seconds: 1.6, contact: 1, keys: { limp: [[0, 1], [1.2, 0]], rise: [[0, 0], [0.9, 0.4], [1.6, 0]] } },
};
/// Павук: strike здіймає передню пару ніг (0.35) і бʼє нею (1), jaw розводить ікла.
const POUNCE: CreatureAct = {
  seconds: 0.95, contact: 0.36,
  keys: { ahead: [[0, 0], [0.2, -0.35], [0.36, 0.95], [0.55, 0.9], [0.95, 0]], rise: [[0, 0], [0.18, -0.2], [0.29, 0.34], [0.38, -0.12], [0.6, -0.08], [0.95, 0]], pitch: [[0, 0], [0.2, -17], [0.3, -12], [0.38, 13], [0.6, 9], [0.95, 0]], strike: [[0, 0], [0.18, 0.3], [0.29, 0.35], [0.38, 0], [0.95, 0]], head: [[0, 0], [0.22, -10], [0.38, 14], [0.95, 0]], jaw: [[0, 0], [0.2, 1], [0.33, 1], [0.42, 0.1], [0.62, 0.35], [0.95, 0]], ears: [[0, 0], [0.18, 1], [0.6, 0.6], [0.95, 0]], tail: [[0, 0], [0.2, 16], [0.38, -18], [0.95, 0]] },
};
const RAKE: CreatureAct = {
  seconds: 0.9, contact: 0.36,
  keys: { ahead: [[0, 0], [0.2, -0.1], [0.36, 0.35], [0.5, 0.3], [0.9, 0]], pitch: [[0, 0], [0.22, -20], [0.38, 6], [0.9, 0]], rise: [[0, 0], [0.22, 0.12], [0.38, -0.08], [0.9, 0]], strike: [[0, 0], [0.22, 0.35], [0.36, 1], [0.48, 0.9], [0.72, 0], [0.9, 0]], jaw: [[0, 0], [0.2, 0.8], [0.6, 0.5], [0.9, 0]], ears: [[0, 0], [0.2, 1], [0.9, 0]], tail: [[0, 0], [0.22, 12], [0.9, 0]] },
};
const THREAT: CreatureAct = { seconds: 1.7, contact: 0.6, keys: { pitch: [[0, 0], [0.4, -26], [1.25, -24], [1.7, 0]], rise: [[0, 0], [0.4, 0.22], [1.25, 0.2], [1.7, 0]], strike: [[0, 0], [0.4, 0.35], [1.25, 0.33], [1.7, 0]], jaw: [[0, 0], [0.4, 1], [0.7, 0.6], [0.95, 1], [1.25, 0.8], [1.7, 0]], ears: [[0, 0], [0.4, 1], [1.25, 1], [1.7, 0]], roll: [[0, 0], [0.6, 4], [0.85, -4], [1.1, 3], [1.7, 0]] } };
const MULTILEG: Partial<Record<ActName, CreatureAct>> = {
  chop: POUNCE, throw: POUNCE, shoot: POUNCE, punch: POUNCE, slash: RAKE, cut: RAKE, bash: RAKE, cast: THREAT, cheer: THREAT, threat: THREAT, rage: THREAT, dance: THREAT,
  // Перекидається на спину, ноги повільно стискаються над черевом.
  fall: { seconds: 1.5, contact: 0.62, stays: true, keys: { rise: [[0, 0], [0.12, -0.2], [0.32, 0.5], [0.62, -0.6], [0.74, -0.52], [0.9, -0.62], [1.5, -0.62]], roll: [[0, 0], [0.12, -8], [0.62, 178], [0.76, 168], [0.92, 174], [1.5, 174]], side: [[0, 0], [0.62, -0.5], [1.5, -0.5]], limp: [[0, 0], [0.16, 0], [0.62, 0.72], [0.95, 0.8], [1.5, 1]], jaw: [[0, 0], [0.15, 1], [1.5, 0.25]], ears: [[0, 0], [0.15, 1], [1.5, 0.3]], tail: [[0, 0], [0.3, 10], [0.7, 4], [1.5, 9]] } },
  rise: { seconds: 1.2, contact: 0.7, keys: { rise: [[0, -0.62], [0.3, -0.5], [0.5, 0.3], [0.78, -0.25], [1.2, 0]], roll: [[0, 174], [0.25, 168], [0.7, 0], [1.2, 0]], side: [[0, -0.5], [0.7, 0]], limp: [[0, 1], [0.25, 0.8], [0.7, 0]], tail: [[0, 9], [0.7, 0]] } },
};
const SMASH: CreatureAct = {
  seconds: 1.45, contact: 0.56,
  keys: {
    strike: [[0, 0], [0.32, 1], [0.92, 1], [1.45, 0]], swing: [[0, 0], [0.42, 0], [0.56, 1], [1.45, 1]], ahead: [[0, 0], [0.34, -0.08], [0.56, 0.36], [0.9, 0.34], [1.45, 0]], rise: [[0, 0], [0.36, 0.03], [0.58, -0.17], [0.9, -0.13], [1.45, 0]], pitch: [[0, 0], [0.36, -9], [0.57, 17], [0.9, 14], [1.45, 0]], arch: [[0, 0], [0.36, -14], [0.57, 26], [0.9, 22], [1.45, 0]],
    yaw: [[0, 0], [0.36, -14], [0.57, 12], [1.45, 0]], neck: [[0, 0], [0.36, 12], [0.57, -22], [0.9, -14], [1.45, 0]], jaw: [[0, 0], [0.3, 0.3], [0.5, 1], [0.85, 0.7], [1.45, 0]], ears: [[0, 0], [0.3, 1], [1.45, 0]],
  },
};
const SWEEP: CreatureAct = {
  seconds: 1.35, contact: 0.5,
  keys: {
    strike: [[0, 0], [0.3, 1], [0.86, 1], [1.35, 0]], swing: [[0, 0], [0.38, 0], [0.62, 1], [1.35, 1]], sweep: [[0, 1], [1.35, 1]], yaw: [[0, 0], [0.34, -34], [0.62, 36], [0.86, 32], [1.35, 0]], ahead: [[0, 0], [0.34, -0.05], [0.55, 0.28], [0.86, 0.26], [1.35, 0]], rise: [[0, 0], [0.34, -0.06], [0.6, -0.12], [1.35, 0]], pitch: [[0, 0], [0.34, -3], [0.6, 9], [1.35, 0]], arch: [[0, 0], [0.34, -4], [0.6, 12], [1.35, 0]],
    neckYaw: [[0, 0], [0.34, 26], [0.62, -28], [1.35, 0]], jaw: [[0, 0], [0.4, 0.8], [0.8, 0.6], [1.35, 0]], ears: [[0, 0], [0.3, 1], [1.35, 0]],
  },
};
const ROAR: CreatureAct = { seconds: 1.8, contact: 0.6, keys: { roar: [[0, 0], [0.45, 1], [1.3, 1], [1.8, 0]], arch: [[0, 0], [0.25, 12], [0.6, -16], [1.3, -14], [1.8, 0]], neck: [[0, 0], [0.3, 10], [0.6, -26], [1.3, -24], [1.8, 0]], headRoll: [[0, 0], [0.7, 8], [0.95, -8], [1.2, 6], [1.8, 0]], jaw: [[0, 0], [0.4, 0.3], [0.6, 1], [1.3, 0.95], [1.8, 0]], rise: [[0, 0], [0.25, -0.08], [0.6, 0.02], [1.8, 0]], ears: [[0, 0], [0.5, 1], [1.8, 0]] } };
const STAGGER: CreatureAct = { seconds: 0.7, contact: 0.07, keys: { ahead: [[0, 0], [0.14, -0.2], [0.7, 0]], arch: [[0, 0], [0.12, 18], [0.7, 0]], yaw: [[0, 0], [0.12, 16], [0.7, 0]], rise: [[0, 0], [0.14, -0.08], [0.7, 0]], neckYaw: [[0, 0], [0.1, -24], [0.7, 0]], headRoll: [[0, 0], [0.1, 14], [0.7, 0]], jaw: [[0, 0], [0.08, 0.8], [0.7, 0]], guard: [[0, 0], [0.14, 0.35], [0.7, 0]] } };
const BIPED: Partial<Record<ActName, CreatureAct>> = {
  chop: SMASH, slash: SWEEP, cut: SWEEP, throw: SMASH, shoot: SMASH, punch: SWEEP, bash: SMASH, cast: ROAR, cheer: ROAR, threat: ROAR, rage: ROAR, dance: ROAR, hurt: STAGGER, hurtHead: STAGGER,
  block: { seconds: 0.7, contact: 0.13, keys: { guard: [[0, 0], [0.13, 1], [0.42, 0.95], [0.7, 0]], rise: [[0, 0], [0.13, -0.12], [0.42, -0.1], [0.7, 0]], arch: [[0, 0], [0.13, 12], [0.7, 0]], neck: [[0, 0], [0.13, 12], [0.7, 0]] } },
  // Коліна підламуються, тіло валиться на спину, руки розкидає вдаром об землю.
  fall: { seconds: 1.5, contact: 0.95, stays: true, keys: { rise: [[0, 0], [0.4, -0.2], [0.7, -0.5], [0.95, -1.06], [1.08, -1], [1.25, -1.06], [1.5, -1.06]], pitch: [[0, 0], [0.3, 6], [0.6, -26], [0.95, -90], [1.08, -85], [1.25, -88], [1.5, -88]], ahead: [[0, 0], [0.4, -0.1], [0.95, -0.75], [1.5, -0.75]], arch: [[0, 0], [0.25, 22], [0.7, 16], [0.95, -4], [1.5, 0]], neck: [[0, 0], [0.25, -20], [0.8, 32], [0.97, -56], [1.5, -52]], head: [[0, 0], [0.8, 0], [1.02, 26], [1.5, 44]], neckYaw: [[0, 0], [1, 0], [1.3, 18], [1.5, 20]], headYaw: [[0, 0], [1, 0], [1.35, 24], [1.5, 26]], jaw: [[0, 0], [0.2, 0.9], [0.9, 0.5], [1.5, 0.45]], roar: [[0, 0], [0.4, 0.5], [0.95, 0.4], [1.3, 0]], limp: [[0, 0], [0.45, 0], [0.95, 1], [1.5, 1]], ears: [[0, 0], [0.2, 1], [1.5, 0.4]] } },
  rise: { seconds: 1.7, contact: 1.1, keys: { rise: [[0, -1.06], [0.4, -0.86], [1, -0.4], [1.7, 0]], pitch: [[0, -88], [0.45, -46], [1, 10], [1.7, 0]], ahead: [[0, -0.75], [1, -0.1], [1.7, 0]], arch: [[0, 0], [0.4, 30], [1, 24], [1.7, 0]], neck: [[0, -52], [0.4, 20], [1.7, 0]], head: [[0, 44], [0.4, 0]], neckYaw: [[0, 20], [0.4, 0]], headYaw: [[0, 26], [0.4, 0]], limp: [[0, 1], [0.35, 0.9], [0.95, 0]], jaw: [[0, 0.45], [0.8, 0.3], [1.7, 0]] } },
};
/// Летюча куля: strike — стебла напружені й бʼють променями, bristle — сахається.
const LUNGE: CreatureAct = { seconds: 0.95, contact: 0.36, keys: { ahead: [[0, 0], [0.18, -0.2], [0.36, 0.45], [0.52, 0.38], [0.95, 0]], pitch: [[0, 0], [0.18, -12], [0.36, 16], [0.95, 0]], jaw: [[0, 0], [0.22, 1], [0.36, 0.05], [0.52, 0.1], [0.95, 0]] } };
const RAY: CreatureAct = { seconds: 1.4, contact: 0.62, keys: { strike: [[0, 0], [0.4, 1], [1, 1], [1.4, 0]], ahead: [[0, 0], [0.45, -0.1], [0.66, -0.22], [1.4, 0]], rise: [[0, 0], [0.45, 0.09], [1.4, 0]], jaw: [[0, 0], [0.45, 0.3], [0.64, 0.8], [1.05, 0.6], [1.4, 0]] } };
const REEL: CreatureAct = { seconds: 0.7, contact: 0.08, keys: { ahead: [[0, 0], [0.14, -0.26], [0.7, 0]], pitch: [[0, 0], [0.12, -18], [0.7, 0]], roll: [[0, 0], [0.14, 10], [0.7, 0]], bristle: [[0, 0], [0.1, 1], [0.7, 0]], jaw: [[0, 0], [0.1, 0.7], [0.7, 0]] } };
const FLOATER: Partial<Record<ActName, CreatureAct>> = {
  chop: LUNGE, slash: LUNGE, cut: LUNGE, punch: LUNGE, bash: LUNGE, throw: RAY, shoot: RAY, cast: RAY, cheer: RAY, threat: RAY, rage: RAY, dance: RAY, hurt: REEL, hurtHead: REEL, block: REEL, dodge: REEL,
  fall: { seconds: 1.5, contact: 0.85, stays: true, keys: { limp: [[0, 0], [0.3, 0.05], [0.85, 1], [1.5, 1]], rise: [[0, 0], [0.25, 0.14], [0.6, 0]], roll: [[0, 0], [0.35, -10], [0.85, 58], [1, 50], [1.5, 54]], pitch: [[0, 0], [0.5, -16], [0.9, 10], [1.5, 8]], jaw: [[0, 0], [0.2, 0.8], [0.8, 0.25], [1.5, 0.18]] } },
  rise: { seconds: 1.4, contact: 0.9, keys: { limp: [[0, 1], [0.4, 0.85], [1.1, 0]], roll: [[0, 54], [1, 0]], pitch: [[0, 8], [1, 0]], jaw: [[0, 0.18], [1, 0]] } },
};
const OWN: Partial<Record<CreatureFamily, Partial<Record<ActName, CreatureAct>>>> = { serpent: SERPENT, ooze: OOZE, floater: FLOATER, biped: BIPED, multileg: MULTILEG };

export const findAct = (family: CreatureFamily, name: ActName): CreatureAct => OWN[family]?.[name] ?? SHARED[name];

export function readKeys(keys: Keys, seconds: number): number {
  const after = keys.findIndex(([at]) => at > seconds);
  if (after === 0) return keys[0][1];
  if (after < 0) return keys[keys.length - 1][1];
  const [[from, a], [to, b]] = [keys[after - 1], keys[after]];
  const t = (seconds - from) / (to - from);
  return a + (b - a) * t * t * (3 - 2 * t);
}

/// Програє одну дію поверх стійки; нова дія підхоплює тіло там, де його лишила попередня.
export class ActPlayer {
  private act: CreatureAct | null = null;
  private seconds = 0;
  private readonly left: Partial<Channels> = {};
  private fade = 0;

  play(act: CreatureAct, isInstant = false): number {
    this.leave();
    [this.act, this.seconds, this.fade] = [act, isInstant ? act.seconds : 0, isInstant ? 0 : 1];
    return act.contact;
  }

  stop() {
    this.leave();
    [this.act, this.fade] = [null, 1];
  }

  step(seconds: number) {
    this.seconds += seconds;
    this.fade = Math.max(0, this.fade - seconds / 0.16);
    if (this.act && !this.act.stays && this.seconds > this.act.seconds) this.act = null;
  }

  private leave() {
    CHANNELS.forEach((channel) => { this.left[channel] = this.read(channel); });
  }

  read(channel: Channel): number {
    const keys = this.act?.keys[channel];
    const own = keys ? readKeys(keys, this.seconds) : 0;
    return own + ((this.left[channel] ?? 0) - own) * this.fade * this.fade;
  }

  get isActing() {
    return this.act !== null;
  }
}
