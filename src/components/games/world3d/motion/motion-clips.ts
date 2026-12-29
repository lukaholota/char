import { loadHeroPack } from "../hero/hero-pack";

export type ClipName =
  | "idle" | "guard" | "shieldGuard" | "walk" | "jog" | "sprint" | "sneak" | "crouch"
  | "jumpUp" | "jumpFly" | "jumpLand" | "swim" | "float" | "roll" | "slash" | "slashBack" | "cut" | "cutBack" | "chop" | "block" | "bash"
  | "throw" | "cross" | "castStart" | "castThrow" | "castEnd" | "hitChest" | "hitHead" | "death" | "standUp" | "drink" | "interact" | "nod" | "cheer"
  | "easy" | "handOnHip" | "post" | "heavy" | "study" | "clasp" | "nimble"
  | "greatReady" | "spearReady" | "staffReady" | "twinReady" | "bowReady" | "crossbowReady" | "fistsReady"
  | "cleave" | "thrust" | "staffStrike" | "invoke" | "twinSlash" | "loose" | "snapShot" | "shieldBlock" | "shieldOpen" | "drawHip" | "drawBack" | "drawBow" | "climb" | "glide" | "prone" | "onKnee" | "crawl" | "drop" | "getUp" | "flinch" | "slump"
  | "thumbsUp" | "threaten" | "despair" | "rage" | "dance" | "takeBow";
/// speed — у довжинах ноги за секунду; at -1 — тривалість відома, а кадри ще завантажуються.
export type Clip = { at: number; count: number; loops: boolean; speed: number };
/// parents — номер батьківської кістки; батьківські йдуть першими.
type MotionFacts = { rate: number; turnStep: number; spotStep: number; bones: string[]; parents: number[]; clips: Record<ClipName, Clip> };
export type MotionClips = Pick<MotionFacts, "rate" | "bones" | "parents" | "clips"> & { turns: Float32Array; moves: Float32Array; touches: ArrayLike<number> };

/// Повороти кісток у просторі моделі відносно пози спокою; move — зсув таза в довжинах ноги; touch — чи стоять ліва й права стопи.
export type Pose = { turns: Float32Array; move: Float32Array; touch: Float32Array; parents: readonly number[] };

/// Те, без чого герой не стоїть, не йде й не лежить.
export const loadMotionClips = (root: string, signal?: AbortSignal) => readClips(`${root}/motion.bin`, signal);

/// Дописує рухи дій у ті самі motion: їх одразу бачать і герої, що вже на полі.
export async function addActClips(motion: MotionClips, root: string, signal?: AbortSignal) {
  const more = await readClips(`${root}/motion-acts.bin`, signal);
  const from = motion.touches.length;
  const clips = Object.fromEntries(Object.entries(more.clips).map(([name, clip]) => [name, { ...clip, at: clip.at + from }]));
  Object.assign(motion, {
    clips: { ...motion.clips, ...clips },
    turns: join(motion.turns, more.turns),
    moves: join(motion.moves, more.moves),
    touches: join(motion.touches, more.touches),
  });
}

export const hasFrames = ({ clips }: MotionClips, names: readonly ClipName[]) => names.every((name) => clips[name].at >= 0);

const join = (first: ArrayLike<number>, second: ArrayLike<number>) => {
  const all = new Float32Array(first.length + second.length);
  all.set(first);
  all.set(second, first.length);
  return all;
};

async function readClips(url: string, signal?: AbortSignal): Promise<MotionClips> {
  const { rate, bones, parents, clips, turnStep, spotStep, read } = await loadHeroPack<MotionFacts>(url, signal);
  const packed = read("turns");
  const turns = new Float32Array((packed.length / 3) * 4);
  for (let from = 0, to = 0; from < packed.length; from += 3, to += 4) {
    const [x, y, z] = [packed[from] * turnStep, packed[from + 1] * turnStep, packed[from + 2] * turnStep];
    turns[to] = x;
    turns[to + 1] = y;
    turns[to + 2] = z;
    turns[to + 3] = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z));
  }
  return { rate, bones, parents, clips, turns, moves: Float32Array.from(read("moves"), (value) => value * spotStep), touches: read("contacts") };
}

export function createPose({ parents }: Pick<MotionClips, "parents">): Pose {
  const turns = new Float32Array(parents.length * 4);
  for (let at = 3; at < turns.length; at += 4) turns[at] = 1;
  return { turns, move: new Float32Array(3), touch: new Float32Array([1, 1]), parents };
}

export const findClipSeconds = ({ rate, clips }: MotionClips, name: ClipName) => (clips[name].count - 1) / rate;

export function readFrame(motion: MotionClips, name: ClipName, frame: number, into: Pose): Pose {
  const at = motion.clips[name].at + frame;
  const width = into.turns.length;
  into.turns.set(motion.turns.subarray(at * width, (at + 1) * width));
  into.move.set(motion.moves.subarray(at * 3, at * 3 + 3));
  for (const side of [0, 1]) into.touch[side] = (motion.touches[at] >> side) & 1;
  return into;
}

export function copyPose(from: Pose, into: Pose): Pose {
  into.turns.set(from.turns);
  into.move.set(from.move);
  into.touch.set(from.touch);
  return into;
}

export function sampleClip(motion: MotionClips, name: ClipName, seconds: number, into: Pose): Pose {
  const { at, count, loops } = motion.clips[name];
  const last = count - 1;
  const frame = seconds * motion.rate;
  const place = loops ? ((frame % last) + last) % last : Math.min(last, Math.max(0, frame));
  const low = Math.min(last - 1, Math.floor(place));
  const share = place - low;
  const width = into.turns.length;
  for (let bone = 0; bone < width; bone += 4) mixTurn(motion.turns, (at + low) * width + bone, motion.turns, (at + low + 1) * width + bone, share, into.turns, bone);
  for (let axis = 0; axis < 3; axis += 1) into.move[axis] = mix(motion.moves[(at + low) * 3 + axis], motion.moves[(at + low + 1) * 3 + axis], share);
  for (const side of [0, 1]) into.touch[side] = mix((motion.touches[at + low] >> side) & 1, (motion.touches[at + low + 1] >> side) & 1, share);
  return into;
}

/// Домішує другу позу; mask зменшує частку для окремих кісток. Змішуються згини суглобів, а не напрямки кісток:
/// передпліччя буває повернуте на пів оберта від спокою, і навпростець воно б стрибнуло.
export function mixPose(into: Pose, other: Pose, share: number, mask?: Float32Array): Pose {
  if (share <= 0) return into;
  before.set(into.turns);
  for (let bone = 0; bone < into.parents.length; bone += 1) {
    const at = bone * 4;
    const parent = into.parents[bone] * 4;
    const part = mask ? share * mask[bone] : share;
    if (parent < 0) mixTurn(before, at, other.turns, at, part, into.turns, at);
    else {
      findBend(before, parent, at, bends, 0);
      findBend(other.turns, parent, at, bends, 4);
      mixTurn(bends, 0, bends, 4, part, bends, 8);
      multiply(into.turns, parent, bends, 8, into.turns, at);
    }
  }
  const body = mask ? share * mask[1] : share;
  for (let axis = 0; axis < 3; axis += 1) into.move[axis] = mix(into.move[axis], other.move[axis], body);
  for (const side of [0, 1]) into.touch[side] = mix(into.touch[side], other.touch[side], body);
  return into;
}

/// Жодна з кісток маски не повертається від попередньої пози далі за limit радіанів.
export function limitTurns(into: Pose, last: Pose, limit: number, mask: Float32Array) {
  for (let bone = 0; bone < into.parents.length; bone += 1) {
    if (!mask[bone]) continue;
    const at = bone * 4;
    const [a, b] = [last.turns, into.turns];
    const angle = 2 * Math.acos(Math.min(1, Math.abs(a[at] * b[at] + a[at + 1] * b[at + 1] + a[at + 2] * b[at + 2] + a[at + 3] * b[at + 3])));
    if (angle > limit) mixTurn(a, at, b, at, limit / angle, b, at);
  }
}

const mix = (from: number, to: number, share: number) => from + (to - from) * share;

const before = new Float32Array(512);
const bends = new Float32Array(12);

function mixTurn(from: Float32Array, a: number, to: Float32Array, b: number, share: number, into: Float32Array, at: number) {
  const far = from[a] * to[b] + from[a + 1] * to[b + 1] + from[a + 2] * to[b + 2] + from[a + 3] * to[b + 3];
  const toShare = far < 0 ? -share : share;
  const x = from[a] * (1 - share) + to[b] * toShare;
  const y = from[a + 1] * (1 - share) + to[b + 1] * toShare;
  const z = from[a + 2] * (1 - share) + to[b + 2] * toShare;
  const w = from[a + 3] * (1 - share) + to[b + 3] * toShare;
  const length = Math.sqrt(x * x + y * y + z * z + w * w) || 1;
  into[at] = x / length;
  into[at + 1] = y / length;
  into[at + 2] = z / length;
  into[at + 3] = w / length;
}

/// Поворот кістки відносно батьківської.
function findBend(turns: Float32Array, parent: number, at: number, into: Float32Array, to: number) {
  const [x, y, z, w] = [-turns[parent], -turns[parent + 1], -turns[parent + 2], turns[parent + 3]];
  put(into, to, x, y, z, w, turns[at], turns[at + 1], turns[at + 2], turns[at + 3]);
}

const multiply = (a: Float32Array, i: number, b: Float32Array, j: number, into: Float32Array, to: number) =>
  put(into, to, a[i], a[i + 1], a[i + 2], a[i + 3], b[j], b[j + 1], b[j + 2], b[j + 3]);

function put(into: Float32Array, to: number, ax: number, ay: number, az: number, aw: number, bx: number, by: number, bz: number, bw: number) {
  into[to] = aw * bx + ax * bw + ay * bz - az * by;
  into[to + 1] = aw * by - ax * bz + ay * bw + az * bx;
  into[to + 2] = aw * bz + ax * by - ay * bx + az * bw;
  into[to + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
