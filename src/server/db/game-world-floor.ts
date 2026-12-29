import { finishStepsWithRests } from "@/rules/world3d/movement/steps";
import type { WorldUnderlay } from "@/rules/world3d/nodes";
import { findFloorFrame, findFloorTile, listFloorTiles, parseFloorTile, readSeenFloor, spotFloorSteps, type FloorSide, type FloorTileCells, type FloorView } from "@/rules/world3d/sight/floor";
import type { WorldActor } from "@/server/db/game-world-actors";
import { digest, remember } from "@/server/db/game-world-documents";
import { findHeroUserId, findMainMember, findStored, pickFloor, saveSeenFloor } from "@/server/db/game-world-exploration";
import { readSharedScene, type SceneFacts } from "@/server/db/game-world-shared-read";
import { buildLookSight, describeLook, findEyeDarkvisions, listEyeActors, splitSteps } from "@/server/db/game-world-sight";
import { canControlZone } from "@/server/db/game-world-zones";
import { isActorShown, toViewer, type StoredMove } from "@/server/db/game-worlds";

/// Чию памʼять дивимось: свою чи героя, у чиї очі ввійшов майстер.
type FloorRequest = { sessionId: number; sceneId: number; userId: number; heroId: number | null; side: FloorSide };
type SeenPicture = { imageKey: string; place: WorldUnderlay; cells: Uint8Array };
/// Старіший хід герой уже оглянув, коли робив його.
const FRESH_MOVE_MS = 60_000;
const KEPT_SPOTS = 32;
const SLICE_MS = 5;
const letOthersWork = () => new Promise<unknown>((resolve) => setImmediate(resolve));
const spots = new Map<string, Promise<Uint8Array>>();
const NO_FLOOR: FloorView = { frame: [0, 0], tiles: [] };

/// Шматки картинки, які бачили герої. null — глядачеві ця сцена закрита.
export async function findSeenFloor({ side, ...request }: FloorRequest): Promise<FloorView | null> {
  const picture = await findSeenPicture(request, true);
  if (picture === null || picture === "none") return picture && NO_FLOOR;
  const { place, cells } = picture;
  return { frame: findFloorFrame(place, side), tiles: listFloorTiles(place, side, cells).map((tile) => ({ id: tile.id, hash: hashTile(picture, side, tile) })) };
}

export type FloorTileSource = { imageKey: string; place: WorldUnderlay; tile: FloorTileCells; hash: string };

/// null — шматка немає або з нього ще нічого не бачили: це та сама відповідь.
export async function findSeenTile({ side, ...request }: FloorRequest, rawTile: string): Promise<FloorTileSource | null> {
  const picture = await findSeenPicture(request, false);
  if (picture === null || picture === "none") return null;
  const at = parseFloorTile(rawTile, picture.place, side);
  const tile = at && findFloorTile(picture.place, side, picture.cells, at);
  return tile?.isSeen.includes(true) ? { imageKey: picture.imageKey, place: picture.place, tile, hash: hashTile(picture, side, tile) } : null;
}

const hashTile = ({ imageKey, place }: SeenPicture, side: FloorSide, { id, isSeen }: FloorTileCells) => digest([imageKey, place.size, side, id, isSeen.map(Number).join("")]);

/// Право дивитися звіряємо за місцями зі спільного читання, як і знімок світу.
async function findSeenPicture({ sessionId, sceneId, userId, heroId }: Omit<FloorRequest, "side">, isLooking: boolean): Promise<SeenPicture | "none" | null> {
  const facts = await readSharedScene(sessionId, sceneId);
  const seat = facts?.seats.find((candidate) => candidate.userId === userId);
  const viewer = seat && toViewer(seat, sceneId);
  if (!facts || !viewer) return null;
  const ownerId = heroId === null ? userId : await findHeroUserId(sessionId, viewer, heroId);
  const member = ownerId === null ? null : await findMainMember(sessionId, ownerId);
  if (ownerId === null || !member) return null;
  const { world, whole: { settings: { underlay } } } = facts;
  const imageKey = world.scene.mapImageKey;
  /// Майстер без героя дивиться на цілу картинку, памʼяті в нього немає.
  if (!imageKey || underlay?.shownTo !== "seen" || (viewer.isGm && heroId === null)) return "none";
  const known = readSeenFloor(pickFloor(await findStored(world.id, member.id)).floor, underlay);
  const show = (cells: Uint8Array): SeenPicture => ({ imageKey, place: underlay, cells });
  /// Шматок гравця — лише із записаного: перелік уже все записав, а архів нового не памʼятає.
  if (!viewer.isGm && (!isLooking || viewer.isArchived)) return show(known);
  const spotted = await spotFloor(facts, ownerId, member.id, underlay, known);
  return show(viewer.isGm ? spotted : ((await saveSeenFloor(world, member.id, underlay, spotted)) ?? known));
}

/// Очі всіх героїв людини: де вони стоять зараз і де щойно пройшли.
async function spotFloor({ world, whole, everyone, everyZone, stamps }: SceneFacts, ownerId: number, memberId: number, place: WorldUnderlay, known: Uint8Array): Promise<Uint8Array> {
  const owner = { userId: ownerId, isGm: false, isArchived: false };
  const actors = everyone.filter((actor) => isActorShown(actor, owner));
  const zones = everyZone.filter((zone) => !zone.isHidden || canControlZone(zone, owner));
  const eyes = listEyeActors(actors, ownerId);
  if (!eyes.length) return known;
  const darkvision = await findEyeDarkvisions(eyes, stamps);
  const looks = [
    describeLook(world, eyes, actors, zones, darkvision),
    ...eyes.flatMap((eye) => listPassedPlaces(eye, ownerId).map((at) => {
      const passing = { ...eye, at };
      return describeLook(world, [passing], actors.map((actor) => (actor === eye ? passing : actor)), zones, darkvision);
    })),
  ];
  const key = digest([memberId, world.scene.mapImageKey, place, looks]);
  const spotted = remember(spots, key, async () => {
    const cells = known.slice();
    for (const look of looks) await finishStepsWithRests(spotFloorSteps(place, buildLookSight(world, whole, look), cells), letOthersWork, SLICE_MS);
    return cells;
  }, KEPT_SPOTS);
  spotted.catch(() => spots.delete(key));
  const cells = await spotted;
  return known.map((isSeen, cell) => isSeen | cells[cell]);
}

/// Чужого прихованого ходу не видає і картинка.
function listPassedPlaces({ row, ownerUserId }: WorldActor, ownerId: number): [number, number, number][] {
  const move = row.lastMove as StoredMove | null;
  if (!move || Date.now() - move.at > FRESH_MOVE_MS || (move.isHidden && ownerUserId !== ownerId)) return [];
  return splitSteps(move.points).slice(0, -1).map(([x, y, z]) => [x, y, z]);
}
