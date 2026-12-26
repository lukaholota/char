import { findEyePoint } from "../actor-body";
import type { WorldNode } from "../nodes";
import { BLOCKS_EFFECT } from "../solids";
import type { Body, WorldSpace } from "../space";
import { isThingInReach, type WorldThing } from "../things";
import { placeLocal, rotateFlat, type Vec3Mm } from "../units";

const FACE_GAP_MM = 60;
/// Ляда лежить у проймі товстішої підлоги: знизу дивимось і на саму ляду, і на пройму під нею.
const UNDER_HATCH_MM = 450;

/// Дотягтися можна лише до того боку речі, де стоїш: стіна й підлога руку спиняють, меблі — ні.
export function canTouchThing(space: Pick<WorldSpace, "findRayHit">, nodes: readonly WorldNode[], thing: WorldThing, from: Vec3Mm, body: Body): boolean {
  if (!isThingInReach(thing, from)) return false;
  const furniture = new Set(nodes.filter((node) => node.kind === "prop").map((node) => node.id));
  const eye = findEyePoint(from, body);
  return listTouchPoints(thing, eye).some((point) => space.findRayHit(eye, point, (id) => (furniture.has(id) ? -Infinity : Infinity), BLOCKS_EFFECT) === null);
}

function listTouchPoints({ kind, at, yaw, width, height, depth }: WorldThing, eye: Vec3Mm): Vec3Mm[] {
  if (kind === "light" || kind === "lever") return [at];
  if (kind === "hatch") return eye[1] > at[1] ? [[at[0], at[1] + FACE_GAP_MM, at[2]]] : [FACE_GAP_MM, UNDER_HATCH_MM].map((gap): Vec3Mm => [at[0], at[1] - height - gap, at[2]]);
  const side = rotateFlat(eye[0] - at[0], eye[2] - at[2], -yaw).z < 0 ? -1 : 1;
  return [0, -width / 3, width / 3].map((along) => placeLocal(at, yaw, [along, height / 2, side * (depth / 2 + FACE_GAP_MM)]));
}
