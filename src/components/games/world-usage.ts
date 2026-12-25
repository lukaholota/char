import { captureGameEvent, type WorldFailure } from "@/lib/monitoring/game-analytics";
import type { WorldProfile } from "./world-client";

type Visit = { startedAt: number; after: WorldFailure | null; isShown: boolean; hasActed: boolean; hasWalked: boolean };

/// Відкритий світ завжди один, тож і відвідування одне.
let visit: Visit | null = null;
let lastFailure: WorldFailure | null = null;

export function startWorldVisit() {
  visit = { startedAt: performance.now(), after: lastFailure, isShown: false, hasActed: false, hasWalked: false };
  lastFailure = null;
}

/// Зміна якості збирає світ наново в межах того самого відвідування — вдруге це не «відкрито».
export function noteWorldShown(quality: WorldProfile) {
  if (!visit || visit.isShown) return;
  visit.isShown = true;
  captureGameEvent("game_world_opened", { seconds: readSeconds(visit), device: findDevice(), quality, after: visit.after });
}

export function noteWorldAction() {
  if (!visit?.isShown || visit.hasActed) return;
  visit.hasActed = true;
  captureGameEvent("game_world_first_action", { seconds: readSeconds(visit) });
}

export function noteWorldRoute() {
  if (!visit || visit.hasWalked) return;
  visit.hasWalked = true;
  captureGameEvent("game_world_first_route", { seconds: readSeconds(visit) });
}

export function noteWorldFailure(reason: WorldFailure) {
  lastFailure = reason;
  captureGameEvent("game_world_failed", { reason, device: findDevice() });
}

const readSeconds = ({ startedAt }: Visit) => Math.round((performance.now() - startedAt) / 100) / 10;

function findDevice(): "phone" | "tablet" | "computer" {
  if (!window.matchMedia("(pointer: coarse)").matches) return "computer";
  return Math.min(screen.width, screen.height) < 600 ? "phone" : "tablet";
}
