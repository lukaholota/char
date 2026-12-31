import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase, resetUserData } from "../user-data";

const stored = vi.hoisted(() => new Map<string, Uint8Array>());

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({
  isMediaStoreConfigured: () => true,
  putMediaObject: async (key: string, bytes: Uint8Array) => void stored.set(key, bytes),
  deleteMediaObject: async (key: string) => void stored.delete(key),
  copyMediaObject: async (fromKey: string, toKey: string) => {
    const bytes = stored.get(fromKey);
    if (!bytes) throw new Error(`немає ${fromKey}`);
    stored.set(toKey, bytes);
  },
}));

import { copyGameSession, copySceneToCampaign, listScenesOfOtherCampaigns } from "@/server/db/game-campaign-copy";
import { addMapCreatures } from "@/server/db/game-map-creatures";
import { createGameScene, deleteGameScene } from "@/server/db/game-scenes";
import { createGameSession, findGameSessionView, joinGameSessionByToken } from "@/server/db/game-sessions";
import { createMill } from "./game-world-setup";
import { putNodes } from "./game-world-table";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(async () => {
  stored.clear();
  await resetUserData();
});
afterAll(disconnectDatabase);

async function createUser(label: string) {
  return prisma.user.create({ data: { email: `${label}-${randomUUID()}@copy.test`, name: `${label} Тестовий` } });
}

async function createCampaign(gmId: number, name: string) {
  const created = await createGameSession(gmId, name);
  if (!created.ok) throw new Error(created.error);
  return created.value.id;
}

const TOKEN_IMAGES = { map: ["token-images/1/kruk"], portrait: "token-images/1/face", lying: null, fallen: null };
const readTokenSets = (sessionId: number) => prisma.gameCreatureTokenImages.findMany({ where: { gameSessionId: sessionId }, select: { customName: true, images: true } });

/// Сцена, на якій є по одному рядку кожного виду вмісту.
async function createFullScene(sessionId: number, gmId: number) {
  const bytes = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#335522" } }).png().toBuffer();
  const created = await createGameScene(sessionId, gmId, "Склеп", { kind: "upload", file: new Blob([new Uint8Array(bytes)], { type: "image/png" }) });
  if (!created.ok) throw new Error(created.error);
  const sceneId = created.value.id;
  await prisma.gameScene.update({ where: { id: sceneId }, data: { lighting: "dark", gridColumns: 14, weather: "rain", terrainRevision: 3, terrain: [{ id: "room01", kind: "erase", z: 0, target: "both", points: [] }] } });
  await prisma.gameSceneArea.create({ data: { sceneId, userId: gmId, shape: "circle", sizeFeet: 20, originX: 0.5, originY: 0.5 } });
  await prisma.gameSceneDrawing.create({ data: { sceneId, userId: gmId, color: "red", width: "medium", points: [[0, 0], [1, 1]], text: "fire:4:2:45" } });
  await prisma.gameSceneLight.create({ data: { sceneId, x: -0.2, y: 0.3, brightFeet: 20, dimFeet: 40, sun: "low" } });
  await prisma.gameSceneObject.create({ data: { sceneId, imageKey: "library/objects/table", name: "Стіл", x: 0.1, y: 0.1, widthCells: 2, heightFeet: 12 } });
  await prisma.gameSceneWall.create({ data: { sceneId, kind: "wall", points: [[0, 0], [1, 0]] } });
  expect(await addMapCreatures(sessionId, gmId, { creatureKey: "goblin", ruleset: "RULES_2014", count: 1, customName: "Крук" })).toMatchObject({ ok: true });
  await prisma.gameCreatureTokenImages.create({ data: { gameSessionId: sessionId, creatureKey: "goblin", ruleset: "RULES_2014", customName: "Крук", images: TOKEN_IMAGES } });
  await prisma.gameMapCreature.updateMany({ where: { gameSceneId: sceneId }, data: { resources: [{ id: randomUUID(), name: "Стріли", max: 3, remaining: 1 }] } });
  return sceneId;
}

async function createFullCampaign() {
  const gm = await createUser("gm");
  const player = await createUser("player");
  const sessionId = await createCampaign(gm.id, "Печера");
  const { inviteToken } = await prisma.gameSession.findUniqueOrThrow({ where: { id: sessionId }, select: { inviteToken: true } });
  await joinGameSessionByToken(inviteToken, player.id);
  const sceneId = await createFullScene(sessionId, gm.id);
  return { gm, player, sessionId, sceneId };
}

const OWN_FIELDS = new Set(["id", "createdAt", "sceneId", "sessionId", "gameSceneId", "gameSessionId", "mapImageKey"]);
const dropOwnFields = (row: object) => Object.fromEntries(Object.entries(row).filter(([field]) => !OWN_FIELDS.has(field)));

async function readSceneContent(sceneId: number) {
  const { areas, drawings, lights, objects, walls, mapCreatures, ...scene } = await prisma.gameScene.findUniqueOrThrow({
    where: { id: sceneId },
    include: { areas: true, drawings: true, lights: true, objects: true, walls: true, mapCreatures: true },
  });
  const content = { areas, drawings, lights, objects, walls, mapCreatures };
  return { scene: dropOwnFields(scene), ...Object.fromEntries(Object.entries(content).map(([kind, rows]) => [kind, rows.map(dropOwnFields)])) };
}

const SOUND_TRACKS = [{ key: "own:0b6f3c1e-8a2d-4c4e-9f00-1234567890ab", volume: 60, track: { onEnd: "loop", startedAt: 1_000, pausedAt: null, duration: 90 } }];

describe("копіювання кампанії", () => {
  it("переносить сцени з усім вмістом, правила й показану сцену, але не гравців", async () => {
    const { gm, sessionId, sceneId } = await createFullCampaign();
    await prisma.gameSession.update({ where: { id: sessionId }, data: { darkvisionLook: "heat", soundTracks: SOUND_TRACKS } });
    await prisma.gameSessionCustomSkill.create({ data: { gameSessionId: sessionId, name: "Мореплавство", ability: "WIS" } });
    const copied = await copyGameSession(sessionId, gm.id);
    if (!copied.ok) throw new Error(copied.error);
    expect(copied.value.name).toBe("Печера (копія)");

    const copy = await prisma.gameSession.findUniqueOrThrow({ where: { id: copied.value.id }, include: { scenes: true, members: true, customSkills: true } });
    expect(copy).toMatchObject({ darkvisionLook: "heat", soundTracks: SOUND_TRACKS, activeSceneId: copy.scenes[0].id, customSkills: [{ name: "Мореплавство", ability: "WIS" }] });
    expect(copy.members.map((member) => member.userId)).toEqual([gm.id]);
    const original = await readSceneContent(sceneId);
    expect(Object.values(original).every((rows) => !Array.isArray(rows) || rows.length === 1)).toBe(true);
    expect(await readSceneContent(copy.scenes[0].id)).toEqual(original);
    expect((await findGameSessionView(copied.value.id, gm.id))!.drawings).toMatchObject([{ effect: { kind: "fire", power: 4, speed: 2, heading: 45 } }]);
    expect(await readTokenSets(copy.id)).toEqual([{ customName: "Крук", images: TOKEN_IMAGES }]);
  });

  it("дозволені 3D-моделі майстра йдуть у копію, моделі гравця й видалені — ні", async () => {
    const { gm, player, sessionId } = await createFullCampaign();
    const grantModel = async (ownerUserId: number, name: string, deletedAt: Date | null = null) => {
      const asset = await prisma.worldAsset.create({ data: { ownerUserId, purpose: "prop", name, author: name, license: "own", rightsConfirmedAt: new Date(), deletedAt } });
      await prisma.gameSessionAsset.create({ data: { sessionId, assetId: asset.id, grantedByUserId: ownerUserId } });
      return asset.id;
    };
    const own = await grantModel(gm.id, "Вівтар");
    await grantModel(player.id, "Плащ гравця");
    await grantModel(gm.id, "Видалений стіл", new Date());

    const copied = await copyGameSession(sessionId, gm.id);
    if (!copied.ok) throw new Error(copied.error);
    expect(await prisma.gameSessionAsset.findMany({ where: { sessionId: copied.value.id }, select: { assetId: true, grantedByUserId: true } })).toEqual([{ assetId: own, grantedByUserId: gm.id }]);
  });

  it("зона звуку, ворота з вибраними стулками й блок із картинкою йдуть у копію 3D-світу й чернеткою, і показаною версією", async () => {
    vi.stubEnv("WORLD_3D_ACCESS", "all");
    const mill = await createMill();
    const zone = { id: "tavern-noise", kind: "zone" as const, use: "sound" as const, at: [0, 0, 0] as [number, number, number], yaw: 0, size: [4000, 3000, 4000] as [number, number, number], sound: { key: "tavern" as const, volume: 70, reachMm: 6096 } };
    const gate = { id: "yard-gate", kind: "wall" as const, at: [0, 0, 20_000] as [number, number, number], yaw: 0, size: [6000, 3500, 300] as [number, number, number], material: "timber" as const, openings: [{ id: "gate", kind: "door" as const, at: 0, width: 2600, height: 2900, sill: 0, swing: "in" as const, leaves: 2 as const }] };
    const crate = { id: "yard-crate", kind: "block" as const, at: [3000, 0, 20_000] as [number, number, number], yaw: 0, size: [900, 600, 900] as [number, number, number], material: "planks" as const, shape: "box" as const, picture: "library/objects/crate-wood-ashen-vegetables-a1", pictureFrame: [100, 200, 500, 600] as [number, number, number, number] };
    await putNodes(mill, [zone, gate, crate]);
    const copied = await copyGameSession(mill.sessionId, mill.gm.id);
    if (!copied.ok) throw new Error(copied.error);
    const world = await prisma.gameWorld.findFirstOrThrow({ where: { scene: { sessionId: copied.value.id } }, include: { nodes: true, versions: true } });
    expect(world.nodes.find(({ nodeId }) => nodeId === zone.id)?.doc).toEqual(zone);
    expect(world.versions).toHaveLength(1);
    expect(world.versions[0].nodes).toContainEqual(zone);
    expect(world.nodes.find(({ nodeId }) => nodeId === gate.id)?.doc).toEqual(gate);
    expect(world.versions[0].nodes).toContainEqual(gate);
    expect(world.nodes.find(({ nodeId }) => nodeId === crate.id)?.doc).toEqual(crate);
    expect(world.versions[0].nodes).toContainEqual(crate);
  });

  it("мапа копії має власний файл і переживає видалення оригіналу", async () => {
    const { gm, sessionId, sceneId } = await createFullCampaign();
    const copied = await copyGameSession(sessionId, gm.id);
    if (!copied.ok) throw new Error(copied.error);
    const isCopyStored = () => [...stored.keys()].some((key) => key.startsWith(`games/${copied.value.id}/map/`));
    expect(isCopyStored()).toBe(true);
    await prisma.gameSession.update({ where: { id: sessionId }, data: { activeSceneId: null } });
    expect(await deleteGameScene(sessionId, gm.id, sceneId)).toMatchObject({ ok: true });
    expect([...stored.keys()].some((key) => key.startsWith(`games/${sessionId}/map/`))).toBe(false);
    expect(isCopyStored()).toBe(true);
  });

  it("без файлу мапи не лишає напівпорожньої кампанії", async () => {
    const { gm, sessionId } = await createFullCampaign();
    stored.clear();
    expect(await copyGameSession(sessionId, gm.id)).toEqual({ ok: false, error: "copy_failed" });
    expect(await prisma.gameSession.count({ where: { ownerUserId: gm.id } })).toBe(1);
  });
});

describe("сцена з іншої кампанії", () => {
  it("копіюється з усім вмістом у поточну", async () => {
    const { gm, sessionId, sceneId } = await createFullCampaign();
    const targetId = await createCampaign(gm.id, "Нова");
    expect(await listScenesOfOtherCampaigns(targetId, gm.id)).toEqual({ ok: true, value: [{ id: sessionId, name: "Печера", scenes: [{ id: sceneId, name: "Склеп" }] }] });
    const copied = await copySceneToCampaign(targetId, gm.id, sceneId);
    if (!copied.ok) throw new Error(copied.error);
    expect(await readSceneContent(copied.value.id)).toEqual(await readSceneContent(sceneId));
    expect(await readTokenSets(targetId)).toEqual([{ customName: "Крук", images: TOKEN_IMAGES }]);
  });

  it("гравець не копіює кампанію майстра й не бере з неї сцен", async () => {
    const { player, sessionId, sceneId } = await createFullCampaign();
    const ownId = await createCampaign(player.id, "Моя");
    expect(await copyGameSession(sessionId, player.id)).toEqual({ ok: false, error: "not_found" });
    expect(await listScenesOfOtherCampaigns(ownId, player.id)).toEqual({ ok: true, value: [] });
    expect(await copySceneToCampaign(ownId, player.id, sceneId)).toEqual({ ok: false, error: "bad_scene" });
  });
});

/// Новий стовпець чи таблиця кампанії впаде тут: додайте їх у game-campaign-copy.ts або сюди, якщо копії вони не потрібні.
describe("копія нічого не забуває", () => {
  const COPIED_TABLES = ["game_creature_token_images", "game_map_creature", "game_scene", "game_scene_area", "game_scene_drawing", "game_scene_light", "game_scene_object", "game_scene_wall", "game_session_asset", "game_session_custom_feature", "game_session_custom_skill", "game_world"];
  const PLAYERS_AND_PLAY_TABLES = ["game_combatant", "game_party", "game_roll_event", "game_scene_hero_token", "game_scene_token", "game_session", "game_session_member"];
  const COPIED_SETTINGS = ["active_scene_id", "creature_name_mode", "darkvision_look", "house_rules", "name", "sound_tracks"];
  const OWN_SETTINGS = ["active_party_id", "archived_at", "combat_current_combatant_id", "combat_round", "combat_scene_id", "combat_turn", "created_at", "game_session_id", "invite_token", "last_event_seq", "owner_user_id", "updated_at"];

  it("усі таблиці кампанії й сцени враховано", async () => {
    const tables = await prisma.$queryRaw<{ table_name: string }[]>`
      SELECT DISTINCT table_name::text FROM information_schema.columns WHERE table_schema = 'public' AND column_name IN ('game_session_id', 'game_scene_id')`;
    expect(tables.map((table) => table.table_name).sort()).toEqual([...COPIED_TABLES, ...PLAYERS_AND_PLAY_TABLES].sort());
  });

  it("усі налаштування кампанії враховано", async () => {
    const columns = await prisma.$queryRaw<{ column_name: string }[]>`
      SELECT column_name::text FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'game_session'`;
    expect(columns.map((column) => column.column_name).sort()).toEqual([...COPIED_SETTINGS, ...OWN_SETTINGS].sort());
  });
});
