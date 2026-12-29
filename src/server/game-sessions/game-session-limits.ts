const ROLL_WINDOW_MS = 10_000;
const ROLLS_PER_WINDOW = 30;
const STREAMS_PER_USER = 8;

const rollTimesByUser = new Map<number, number[]>();
const rollStartTimesByUser = new Map<number, number[]>();
const tokenMoveTimesByUser = new Map<number, number[]>();
const mapPingTimesByUser = new Map<number, number[]>();
const actorEmoteTimesByUser = new Map<number, number[]>();
const tokenDragTimesByUser = new Map<number, number[]>();
const mapRulerTimesByUser = new Map<number, number[]>();
const worldCommandTimesByUser = new Map<number, number[]>();
const worldDraftTimesByUser = new Map<number, number[]>();
const worldReadTimesByUser = new Map<number, number[]>();
const worldExplorationTimesByUser = new Map<number, number[]>();
const worldFloorTimesByUser = new Map<number, number[]>();
const worldFloorTileTimesByUser = new Map<number, number[]>();
const LIVE_FRAMES_PER_WINDOW = 160;
/// Перший вхід бере до 64 шматків картинки одразу, а кілька вкладок — утричі більше.
const FLOOR_TILES_PER_WINDOW = 200;
const WORLD_READS_PER_WINDOW = 120;
const sceneSoundTimesByUser = new Map<number, number[]>();
const openStreamsByUser = new Map<number, number>();

// shortcut: limits live in process memory, so blue/green slots count separately; move to Postgres if abuse shows up.
export function tryTakeRollSlot(userId: number, now = Date.now()): boolean {
  return tryTakeSlot(rollTimesByUser, userId, now);
}

export function tryTakeRollStartSlot(userId: number, now = Date.now()): boolean {
  return tryTakeSlot(rollStartTimesByUser, userId, now);
}

export function tryTakeTokenMoveSlot(userId: number, now = Date.now()): boolean {
  return tryTakeSlot(tokenMoveTimesByUser, userId, now);
}

export function tryTakeMapPingSlot(userId: number, now = Date.now()): boolean {
  return tryTakeSlot(mapPingTimesByUser, userId, now);
}

export function tryTakeActorEmoteSlot(userId: number, now = Date.now()): boolean {
  return tryTakeSlot(actorEmoteTimesByUser, userId, now);
}

export function tryTakeTokenDragSlot(userId: number, now = Date.now()): boolean {
  return tryTakeSlot(tokenDragTimesByUser, userId, now, LIVE_FRAMES_PER_WINDOW);
}

export function tryTakeMapRulerSlot(userId: number, now = Date.now()): boolean {
  return tryTakeSlot(mapRulerTimesByUser, userId, now, LIVE_FRAMES_PER_WINDOW);
}

export function tryTakeSceneSoundSlot(userId: number, now = Date.now()): boolean {
  return tryTakeSlot(sceneSoundTimesByUser, userId, now);
}

export function tryTakeWorldCommandSlot(userId: number, now = Date.now()): boolean {
  return tryTakeSlot(worldCommandTimesByUser, userId, now);
}

export function tryTakeWorldDraftSlot(userId: number, now = Date.now()): boolean {
  return tryTakeSlot(worldDraftTimesByUser, userId, now);
}

/// Кожен рух за столом змушує всіх перечитати світ, тож читань законно більше, ніж команд.
export function tryTakeWorldReadSlot(userId: number, now = Date.now()): boolean {
  return tryTakeSlot(worldReadTimesByUser, userId, now, WORLD_READS_PER_WINDOW);
}

export function tryTakeWorldExplorationSlot(userId: number, now = Date.now()): boolean {
  return tryTakeSlot(worldExplorationTimesByUser, userId, now);
}

export function tryTakeWorldFloorSlot(userId: number, now = Date.now()): boolean {
  return tryTakeSlot(worldFloorTimesByUser, userId, now);
}

export function tryTakeWorldFloorTileSlot(userId: number, now = Date.now()): boolean {
  return tryTakeSlot(worldFloorTileTimesByUser, userId, now, FLOOR_TILES_PER_WINDOW);
}

function tryTakeSlot(timesByUser: Map<number, number[]>, userId: number, now: number, limit = ROLLS_PER_WINDOW): boolean {
  const recent = (timesByUser.get(userId) ?? []).filter((time) => now - time < ROLL_WINDOW_MS);
  if (recent.length >= limit) {
    timesByUser.set(userId, recent);
    return false;
  }
  recent.push(now);
  timesByUser.set(userId, recent);
  return true;
}

export function tryOpenStreamSlot(userId: number): (() => void) | null {
  const open = openStreamsByUser.get(userId) ?? 0;
  if (open >= STREAMS_PER_USER) return null;
  openStreamsByUser.set(userId, open + 1);
  let isReleased = false;
  return () => {
    if (isReleased) return;
    isReleased = true;
    const left = (openStreamsByUser.get(userId) ?? 1) - 1;
    if (left > 0) openStreamsByUser.set(userId, left);
    else openStreamsByUser.delete(userId);
  };
}
