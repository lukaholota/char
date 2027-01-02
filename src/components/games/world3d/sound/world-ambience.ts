import { MathUtils, Vector3 } from "three";
import { toEntitySlug } from "@/lib/slug-utils";
import { AMBIENT_SOUNDS } from "@/rules/game-atmosphere";
import { findLitSettings, isLightOn, type WorldDocument, type WorldRuntime } from "@/rules/world3d/nodes";
import { BLOCKS_EFFECT } from "@/rules/world3d/solids";
import { EAR_MM, findHeardZones, hasEcho } from "@/rules/world3d/sound-zones";
import type { WorldSpace } from "@/rules/world3d/space";
import { findChoiceLook } from "@/rules/world3d/spells/choice-looks";
import { findSpellSound } from "@/rules/world3d/spells/spell-sounds";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { ZoneView } from "@/rules/world3d/zones";
import { findVolumeCenter } from "../effects/effect-stage";
import { isRunningWater } from "./find-step-sound";
import { LOOPS, type LoopName } from "./sound-catalog";
import { findGain } from "./sound-levels";
import type { AmbienceName, SoundMixer } from "./sound-mixer";

type Source = { loop: LoopName; gain: number; reach: number; at: Vector3; findNearest?: (ear: Vector3) => Vector3 };
type Wanted = { gain: number; at: Vector3 | null };

const EAR_METERS = EAR_MM / 1000;
const SKY_METERS = 40;
const FLOOR_GAP_MM = 1200;
/// Крізь перекриття дощ по даху доходить удвічі тихіше на кожен поверх.
const FLOOR_SHARE = 0.55;
const WALL_SHARE = 0.4;
const FIRE_GAINS = { hearth: 0.9, torch: 0.3 } as const;
const INDOOR_ECHO = 0.35;
/// Зона «Відлуння» — печера: голоси й удари відлунюють удвічі сильніше, ніж у кімнаті.
const CAVE_ECHO = 0.7;
const AMBIENCE_NAMES: readonly AmbienceName[] = [...(Object.keys(LOOPS) as LoopName[]), ...AMBIENT_SOUNDS.map((key) => `zone-${key}` as const)];

/// Звуки місця: вода, вогонь і млин стоять там, де вони у світі; дощ і вітер — скрізь, де над головою небо.
export function listAmbientSources({ nodes }: WorldDocument, runtime: WorldRuntime): Source[] {
  return nodes.flatMap((node): Source[] => {
    const at = toMeters(node.at);
    if (isRunningWater(node)) return [{ loop: "water", gain: node.style === "fall" ? 1 : 0.6, reach: 30, at, findNearest: (ear) => findNearestInBox(node, at, ear) }];
    if (node.kind === "light" && (node.style === "hearth" || node.style === "torch") && isLightOn(node, runtime)) return [{ loop: "fire", gain: FIRE_GAINS[node.style], reach: 14, at }];
    return node.kind === "prop" && node.model === "millWheel" ? [{ loop: "mill", gain: 0.8, reach: 26, at }] : [];
  });
}

export function playAmbience(mixer: SoundMixer, sources: readonly Source[], { settings: worldSettings, nodes }: WorldDocument, runtime: WorldRuntime, space: WorldSpace, target: Vector3, hasRoomRain: boolean, castZones: ReturnType<typeof listCastZoneSounds>) {
  const settings = findLitSettings(worldSettings, runtime);
  const ear = target.clone().setY(target.y + EAR_METERS);
  const cover = findCover(space, ear);
  const wanted = new Map<AmbienceName, Wanted>([...findPlaceSounds(space, sources, ear), ...findZoneSounds(space, nodes, target), ...castZones]);
  const isRaining = settings.weather === "rain" && !settings.isUnderground && !hasRoomRain;
  if (isRaining) wanted.set("rain", { gain: cover === null ? 0.8 : 0.18 * FLOOR_SHARE ** cover, at: null });
  if (isRaining && cover !== null) wanted.set("roof", { gain: 0.75 * FLOOR_SHARE ** cover, at: null });
  if (!settings.isUnderground) wanted.set("wind", { gain: (settings.windPercent / 100) * (cover === null ? 0.7 : 0.15), at: null });
  new Set([...AMBIENCE_NAMES, ...wanted.keys(), ...mixer.listLoopNames()]).forEach((name) => mixer.setLoop(name, wanted.get(name) ?? null));
  mixer.setEcho(hasEcho(nodes, toMm(target)) ? CAVE_ECHO : cover !== null || settings.isUnderground ? INDOOR_ECHO : 0);
}

const CAST_ZONE_GAIN = 0.7;

/// Закляття, що лишилось на полі, гуде з середини своєї зони, поки стоїть.
export function listCastZoneSounds(zones: readonly Pick<ZoneView, "spell" | "choice" | "ruleset" | "volume">[]): [AmbienceName, Wanted][] {
  return zones.flatMap(({ spell, choice, ruleset, volume }): [AmbienceName, Wanted][] => {
    const slug = toEntitySlug(spell);
    const sound = findSpellSound(slug, "sustain", findChoiceLook(ruleset, slug, choice)?.damageType);
    return sound ? [[`spell:${sound}`, { gain: CAST_ZONE_GAIN, at: findVolumeCenter(volume) }]] : [];
  });
}

/// null — просто неба; інакше скільки перекриттів між вухом і дахом.
export function findCover(space: WorldSpace, ear: Vector3): number | null {
  const from = toMm(ear);
  if (space.isRayClear(from, [from[0], from[1] + SKY_METERS * 1000, from[2]], BLOCKS_EFFECT)) return null;
  return space.listSurfaces(from[0], from[2]).filter(({ y }) => y > from[1] + FLOOR_GAP_MM).length;
}

/// На кожну петлю одне джерело — те, що зараз чутно найкраще.
function findPlaceSounds(space: WorldSpace, sources: readonly Source[], ear: Vector3): Map<LoopName, Wanted> {
  const loudest = new Map<LoopName, Wanted>();
  const loudness = new Map<LoopName, number>();
  for (const { loop, gain, reach, at, findNearest } of sources) {
    const spot = findNearest?.(ear) ?? at;
    const meters = spot.distanceTo(ear);
    if (meters > reach) continue;
    const isOpen = space.isRayClear(toMm(ear), toMm(spot.clone().setY(spot.y + 0.4)), BLOCKS_EFFECT);
    const heard = gain * (isOpen ? 1 : WALL_SHARE) * Math.min(1, (reach - meters) / 4);
    if (heard / (1 + meters) <= (loudness.get(loop) ?? 0)) continue;
    loudness.set(loop, heard / (1 + meters));
    loudest.set(loop, { gain: heard, at: spot });
  }
  return loudest;
}

/// shortcut: дві зони з тим самим звуком грають одним голосом із місця гучнішої; окремі голоси — коли майстри почнуть ставити їх поруч.
function findZoneSounds(space: WorldSpace, nodes: WorldDocument["nodes"], target: Vector3): Map<AmbienceName, Wanted> {
  const heard = new Map<AmbienceName, Wanted & { loudest: number }>();
  const ear = toMm(target.clone().setY(target.y + EAR_METERS));
  for (const { zone: { sound }, share, at } of findHeardZones(nodes, toMm(target))) {
    const gain = findGain(sound.volume) * share * (at && !space.isRayClear(ear, at, BLOCKS_EFFECT) ? WALL_SHARE : 1);
    const same = heard.get(`zone-${sound.key}`);
    const isLoudest = gain > (same?.loudest ?? 0);
    heard.set(`zone-${sound.key}`, { gain: Math.min(1, gain + (same?.gain ?? 0)), at: isLoudest ? at && toMeters(at) : (same?.at ?? null), loudest: Math.max(gain, same?.loudest ?? 0) });
  }
  return heard;
}

function findNearestInBox({ size, yaw }: { size: Vec3Mm; yaw: number }, at: Vector3, ear: Vector3): Vector3 {
  const local = ear.clone().sub(at).applyAxisAngle(UP, -MathUtils.degToRad(yaw));
  const [halfX, halfZ] = [size[0] / 2000, size[2] / 2000];
  local.set(MathUtils.clamp(local.x, -halfX, halfX), MathUtils.clamp(local.y, 0, size[1] / 1000), MathUtils.clamp(local.z, -halfZ, halfZ));
  return local.applyAxisAngle(UP, MathUtils.degToRad(yaw)).add(at);
}

const UP = new Vector3(0, 1, 0);
const toMeters = ([x, y, z]: Vec3Mm) => new Vector3(x, y, z).divideScalar(1000);
const toMm = ({ x, y, z }: Vector3): Vec3Mm => [Math.round(x * 1000), Math.round(y * 1000), Math.round(z * 1000)];
