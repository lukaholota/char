import { readWorldSnapshot, WorldRequestError, type WorldRef } from "./world-client";
import { WORLDS_CLOSED } from "./world-profile";
import { noteWorldFailure, startWorldVisit } from "./world-usage";

/// Їде поруч із рушієм після «Увійти в 3D», а не з кожною кімнатою.
export { canLightenGraphics, lightenGraphics } from "./world-client";
export { rememberForcedReload } from "./world-return-mark";

export function readFirstSnapshot(world: WorldRef, startedAt: number, signal: AbortSignal) {
  startWorldVisit(startedAt);
  return readWorldSnapshot(world, null, signal);
}

/// Повертає пояснення, коли відмовив сервер, а не звʼязок.
export function noteRefusal(error: unknown, outage: "server" | "offline"): string | null {
  const isClosed = error instanceof WorldRequestError && error.status === 404;
  noteWorldFailure(isClosed ? "closed" : outage);
  if (error instanceof WorldRequestError && error.areWorldsClosed) return WORLDS_CLOSED;
  return isClosed ? "Ця сцена вам зараз недоступна. Можливо, майстер перейшов до іншої." : null;
}
