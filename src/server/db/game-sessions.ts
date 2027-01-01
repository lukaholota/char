import { randomBytes } from "node:crypto";
import { Prisma, Ruleset } from "@prisma/client";
import { buildMediaImageUrl } from "@/lib/media-url";
import { prisma } from "@/lib/prisma";
import { findSheetDarkvisions } from "@/server/db/game-world-hero-sheets";
import { createSharedRead } from "@/server/db/shared-read";
import { buildRoomHeroState, COMBAT_STATE_SELECT, type RoomHeroState } from "@/server/db/hero-combat-state";
import { removeDefeatedCombatants } from "@/server/db/game-combat";
import { buildCombatView, type CombatHeroView, type CombatView } from "@/rules/game-combat";
import type { GameRollVisibility } from "@/rules/game-roll";
import { isOnMap, type TokenPosition } from "@/rules/game-map";
import { collectMapGroups } from "@/rules/map-group";
import { DEFAULT_TOKEN_TRANSFORM, readTokenTransform, type TokenTransform } from "@/rules/token-transform";
import { parseAreaPlacement, type SceneAreaView } from "@/rules/game-areas";
import { buildDrawingViews, type SceneDrawingView } from "@/rules/game-drawings";
import { parseSceneFog, type SceneFog } from "@/rules/game-fog";
import { parseSceneGrid, type SceneGrid } from "@/rules/game-grid";
import { findDefaultObjectHeight } from "@/lib/refs/object-heights";
import { dropFoggedEffects } from "@/rules/map-effects";
import { buildSceneObjectViews, type SceneObjectView } from "@/rules/game-objects";
import { buildSceneWallViews, type SceneWallView } from "@/rules/game-walls";
import { joinCampaignTracks, readSceneAtmosphere, type AmbienceLayer, type OwnSoundKey, type SceneAtmosphere, type SoundEffectKey } from "@/rules/game-atmosphere";
import { readSceneFloors, readShownFloor, type FloorId, type SceneFloor } from "@/rules/game-floors";
import { buildSceneLightViews, parseDarkvisionLook, parseSceneLighting, type DarkvisionLook, type SceneLighting, type SceneLightView, type TokenLight } from "@/rules/game-lighting";
import { isInActiveParty, selectPartyMembers } from "@/rules/game-room-heroes";
import { buildSceneListItems, findHeroSceneId, findViewedSceneId, type GameSceneListItem } from "@/rules/game-scenes";
import { buildMapCreatureViews, parseTokenNameMode, type MapCreatureView, type TokenNameMode } from "@/rules/game-map-creatures";
import { findCreatureLookId, parseTokenImages, type TokenArt, type TokenImages } from "@/rules/token-images";
import type { MapRuler } from "@/rules/map-ruler";
import type { LiveTokenDrag } from "@/rules/live-token-drag";
import { CONCENTRATION_EFFECT_KEY } from "@/rules/concentration";
import { findSpatialProfile } from "@/rules/world3d/spells/spatial-profile";
import { findSustainedLook } from "@/rules/world3d/spells/sustained-looks";
import { toEntitySlug } from "@/lib/slug-utils";
import { isTokenHiddenFromViewer, normalizeTokenConditions, type TokenConditions } from "@/rules/token-conditions";
import { findHeroLifeState, type HeroLifeState } from "@/rules/hero-life-state";
import { canEditPers } from "@/server/db/pers-actions";
import { findZoneKey } from "@/server/game-sessions/area-spells";
import { canBuildWorlds, isWorldEntryOpen, isWorldPartOn } from "@/server/game-sessions/world-access";
import { parseCampaignHouseRules, type CampaignHouseRules } from "@/rules/house-rules";
import { loadRoomCreatures, type RoomCreatureLookup } from "@/server/db/room-creatures";
import { CAMPAIGN_FEATURE_SELECT, CAMPAIGN_SKILL_SELECT, syncCampaignCopies, type CampaignFeatureView, type CampaignSkillView } from "@/server/db/campaign-custom-content";
export type { CampaignFeatureView, CampaignSkillView };

export const GAME_SESSION_LIMITS = { members: 12, heroesPerMember: 6, activeOwnedSessions: 30, name: 80, parties: 6 } as const;
const ONLINE_WINDOW_MS = 60_000;
export const DRAWING_ROW_SELECT = { id: true, userId: true, color: true, width: true, shape: true, isFilled: true, fillOpacity: true, points: true, text: true, font: true, textEffect: true, rotation: true, sortOrder: true, isHidden: true, widthScale: true, groupKey: true } as const;
export const GAME_SESSION_SIGNAL_CHANNEL = "game_session";

export type GameSessionRole = "GM" | "PLAYER";
export type GameSessionFailure = "not_found" | "forbidden" | "archived" | "full" | "too_many" | "bad_name" | "bad_pers" | "bad_image" | "copy_failed" | "bad_party" | "party_limit" | "no_map" | "bad_creature" | "creature_limit" | "creature_gone" | "no_hit_points" | "combat_active" | "no_combat" | "no_combatants" | "combatant_gone" | "turn_moved" | "bad_scene" | "no_worlds" | "no_flat_source" | "bad_world_size" | "world_too_big" | "bad_scene_name" | "scene_limit" | "scene_in_combat" | "scene_active" | "scene_changed" | "bad_target" | "already_undone" | "already_cancelled" | "already_confirmed" | "bad_damage" | "bad_grid" | "bad_fog" | "fog_limit" | "bad_area" | "area_limit" | "area_gone" | "bad_drawing" | "drawing_limit" | "drawing_gone" | "token_image_gone" | "hero_limit" | "bad_object" | "object_limit" | "object_gone" | "bad_wall" | "wall_limit" | "wall_gone" | "door_locked" | "bad_light" | "light_limit" | "light_gone" | "bad_atmosphere" | "bad_ambience" | "bad_floor" | "floor_limit" | "sound_gone" | "bad_terrain" | "terrain_limit";
export type GameSessionResult<T> = { ok: true; value: T } | { ok: false; error: GameSessionFailure };

export type GameSessionMemberView = {
  heroId: number;
  heroSlot: number;
  userId: number;
  name: string;
  role: GameSessionRole;
  persId: number | null;
  persName: string | null;
  avatarUrl: string | null;
  isOnline: boolean;
  token: TokenPosition | null;
  tokenTransform: TokenTransform;
  isCutout: boolean;
  tokenArt?: TokenArt;
  tokenImages?: TokenImages;
  conditions: TokenConditions;
  lifeState: HeroLifeState;
  /// Хіти й натхнення для відкритого листа; лише майстру й гравцеві цього героя.
  heroState: RoomHeroState | null;
  light: TokenLight;
  darkvisionFeet: number;
  floor: FloorId;
  elevationFeet: number;
  /// Сцена, яку бачить гравець цього героя; лише для майстра.
  sceneId: number | null;
  beastForm: { name: string; imageUrl: string | null } | null;
  /// Аура заклинання, на якому герой концентрується; невидимого героя вона не видає.
  lasting: LastingAura | null;
};

export type LastingAura = { spell: string; ruleset: Ruleset; choice?: string };

export type GamePartyView = { id: number; name: string; isActive: boolean };
export type PartyHeroView = { heroId: number; name: string | null; playerName: string; partyId: number | null };

export type GameSessionView = {
  id: number;
  name: string;
  isArchived: boolean;
  myUserId: number;
  myRole: GameSessionRole;
  myPersId: number | null;
  myPersIds: number[];
  inviteToken: string | null;
  mapImageUrl: string | null;
  viewedSceneId: number | null;
  activeSceneId: number | null;
  scenes: GameSceneListItem[];
  /// Лише ті, хто грає в активній партії.
  members: GameSessionMemberView[];
  /// Партії й розподіл героїв між ними бачить лише майстер.
  parties: GamePartyView[];
  partyHeroes: PartyHeroView[];
  creatures: MapCreatureView[];
  creatureNameMode: TokenNameMode;
  darkvisionLook: DarkvisionLook;
  houseRules: CampaignHouseRules;
  campaignSkills: CampaignSkillView[];
  campaignFeatures: CampaignFeatureView[];
  combat: CombatView | null;
  grid: SceneGrid | null;
  fog: SceneFog | null;
  areas: SceneAreaView[];
  drawings: SceneDrawingView[];
  objects: SceneObjectView[];
  /// Сталі групи сцени ключами вибору; бачить лише майстер.
  mapGroups: string[][];
  /// Таємні двері гравцям приходять звичайною стіною.
  walls: SceneWallView[];
  lighting: SceneLighting;
  /// Гравцям — лише увімкнені джерела.
  lights: SceneLightView[];
  atmosphere: SceneAtmosphere;
  ambience: AmbienceLayer[];
  /// Поверхи згори донизу; показаний поверх перемикає майстер для всієї сцени.
  terrainRevision: number;
  floors: SceneFloor[];
  shownFloor: FloorId;
  /// Сцена має 3D-світ; сам світ вантажиться окремо, після входу.
  world: { isOpen: boolean; hasFullEffects: boolean } | null;
  canBuildWorlds: boolean;
};

export type GameSessionListItem = { id: number; name: string; isArchived: boolean; myRole: GameSessionRole; memberCount: number; updatedAt: string };

export type GameSessionSignal = "roll" | "members" | "session";

/// Рядки учасників, які грають зараз: без партії або в активній.
export const IN_ACTIVE_PARTY = { OR: [{ partyId: null }, { party: { activeIn: { some: {} } } }] } satisfies Prisma.GameSessionMemberWhereInput;

const fail = (error: GameSessionFailure) => ({ ok: false as const, error });
const succeed = <T,>(value: T) => ({ ok: true as const, value });

export function buildAvatarUrl(portraitKey: string | null | undefined, userImage: string | null | undefined): string | null {
  return portraitKey ? buildMediaImageUrl(portraitKey, "thumbnail") : userImage || null;
}

export function buildHeroAvatarUrl(tokenImages: unknown, portraitKey: string | null | undefined, userImage: string | null | undefined): string | null {
  return buildAvatarUrl(parseTokenImages(tokenImages)?.portrait ?? portraitKey, userImage);
}

export function buildMemberName(user: { id: number; displayName: string | null; name: string | null }): string {
  return user.displayName?.trim() || user.name?.trim() || `Гравець #${user.id}`;
}

function generateInviteToken(): string {
  return randomBytes(24).toString("base64url");
}

export function normalizeSessionName(name: unknown): string | null {
  if (typeof name !== "string") return null;
  const trimmed = name.replace(/\s+/g, " ").trim();
  return trimmed && trimmed.length <= GAME_SESSION_LIMITS.name ? trimmed : null;
}

/// Сигнал «кидає» живе лише в NOTIFY: у базу не пишеться, а потік сам вирішує, кому його показати.
export async function signalGameRollStart(sessionId: number, userId: number, visibility: GameRollVisibility): Promise<void> {
  await prisma.$executeRaw`SELECT pg_notify(${GAME_SESSION_SIGNAL_CHANNEL}, ${JSON.stringify({ s: sessionId, k: "rolling", u: userId, v: visibility })})`;
}

/// Пінг на мапі теж живе лише в NOTIFY: потік показує його тим, хто дивиться ту саму сцену.
export async function signalMapPing(sessionId: number, userId: number, sceneId: number, at: TokenPosition): Promise<void> {
  await prisma.$executeRaw`SELECT pg_notify(${GAME_SESSION_SIGNAL_CHANNEL}, ${JSON.stringify({ s: sessionId, k: "ping", u: userId, c: sceneId, x: at.x, y: at.y })})`;
}

export async function signalTokenDrag(sessionId: number, userId: number, sceneId: number, drags: LiveTokenDrag[]): Promise<void> {
  await prisma.$executeRaw`SELECT pg_notify(${GAME_SESSION_SIGNAL_CHANNEL}, ${JSON.stringify({ s: sessionId, k: "drag", u: userId, c: sceneId, t: drags })})`;
}

export async function signalMapRuler(sessionId: number, userId: number, sceneId: number, ruler: MapRuler | null): Promise<void> {
  await prisma.$executeRaw`SELECT pg_notify(${GAME_SESSION_SIGNAL_CHANNEL}, ${JSON.stringify({ s: sessionId, k: "ruler", u: userId, c: sceneId, r: ruler })})`;
}

/// Уже записаний кидок змінився (повернуто шкоду): нової події немає, тож відкриті журнали перечитують саме його.
export async function signalRollChanged(sessionId: number, seq: number): Promise<void> {
  await prisma.$executeRaw`SELECT pg_notify(${GAME_SESSION_SIGNAL_CHANNEL}, ${JSON.stringify({ s: sessionId, k: "changed", q: seq })})`;
}

export async function signalSceneSound(sessionId: number, userId: number, sceneId: number, key: SoundEffectKey | OwnSoundKey): Promise<void> {
  await prisma.$executeRaw`SELECT pg_notify(${GAME_SESSION_SIGNAL_CHANNEL}, ${JSON.stringify({ s: sessionId, k: "sound", u: userId, c: sceneId, n: key })})`;
}

export async function signalGameSession(sessionId: number, signal: GameSessionSignal): Promise<void> {
  await prisma.$executeRaw`SELECT pg_notify(${GAME_SESSION_SIGNAL_CHANNEL}, ${JSON.stringify({ s: sessionId, k: signal })})`;
}

/// Лист героя живе поза кімнатою: його хіти й кидки смерті будять кожну кімнату, де героя обрано.
export async function signalPersRooms(persId: number): Promise<void> {
  const rooms = await prisma.gameSessionMember.findMany({ where: { persId, gameSession: { archivedAt: null } }, select: { gameSessionId: true } });
  await Promise.all(rooms.map((room) => signalGameSession(room.gameSessionId, "members")));
}

export async function findMembership(sessionId: number, userId: number, db: Prisma.TransactionClient = prisma) {
  return db.gameSessionMember.findUnique({
    where: { gameSessionId_userId_heroSlot: { gameSessionId: sessionId, userId, heroSlot: 0 } },
    select: { role: true, persId: true, openSceneId: true, gameSession: { select: { archivedAt: true, name: true, activeSceneId: true } } },
  });
}

export async function createGameSession(ownerUserId: number, rawName: unknown): Promise<GameSessionResult<{ id: number }>> {
  const name = normalizeSessionName(rawName);
  if (!name) return fail("bad_name");
  const activeOwned = await prisma.gameSession.count({ where: { ownerUserId, archivedAt: null } });
  if (activeOwned >= GAME_SESSION_LIMITS.activeOwnedSessions) return fail("too_many");
  const session = await prisma.gameSession.create({
    data: { ownerUserId, name, inviteToken: generateInviteToken(), members: { create: { userId: ownerUserId, role: "GM" } } },
    select: { id: true },
  });
  return succeed(session);
}

export async function listGameSessionsForUser(userId: number): Promise<GameSessionListItem[]> {
  const memberships = await prisma.gameSessionMember.findMany({
    where: { userId, heroSlot: 0 },
    select: { role: true, gameSession: { select: { id: true, name: true, archivedAt: true, updatedAt: true, _count: { select: { members: { where: { heroSlot: 0 } } } } } } },
    orderBy: { gameSession: { updatedAt: "desc" } },
  });
  return memberships.map(({ role, gameSession }) => ({
    id: gameSession.id,
    name: gameSession.name,
    isArchived: gameSession.archivedAt !== null,
    myRole: role as GameSessionRole,
    memberCount: gameSession._count.members,
    updatedAt: gameSession.updatedAt.toISOString(),
  }));
}

export async function findGameSessionView(sessionId: number, viewerUserId: number): Promise<GameSessionView | null> {
  const facts = await readRoomFacts(sessionId);
  return facts && buildSessionView(facts, viewerUserId);
}

/// Уся кімната для всіх глядачів одразу, зі схованим: назовні вона йде лише через buildSessionView.
const readRoomFacts = createSharedRead(async (sessionId: number) => {
  const [session, heroTokens, sceneTools, creatureTokenImages] = await Promise.all([findSessionWithMembers(sessionId), findSceneHeroTokens(sessionId), findShownSceneTools(sessionId), prisma.gameCreatureTokenImages.findMany({ where: { gameSessionId: sessionId } })]);
  if (!session) return null;
  const beastForms = session.members.flatMap((member) => member.pers?.wildshapes ?? []);
  const [findCreature, darkvisions] = await Promise.all([
    loadRoomCreatures([...session.mapCreatures, ...beastForms]),
    findSheetDarkvisions(session.members.flatMap((member) => member.persId ?? [])),
  ]);
  return { session, heroTokens, sceneTools, findCreature, darkvisions, tokenSets: collectTokenSets(creatureTokenImages) };
});
type RoomFacts = NonNullable<Awaited<ReturnType<typeof readRoomFacts>>>;

function collectTokenSets(rows: { creatureKey: string; ruleset: Ruleset; customName: string; images: unknown }[]): Map<string, TokenImages> {
  return new Map(rows.flatMap((row) => {
    const images = parseTokenImages(row.images);
    return images ? [[findCreatureLookId(row), images] as const] : [];
  }));
}

function buildSessionView({ session, heroTokens, sceneTools, findCreature, darkvisions, tokenSets }: RoomFacts, viewerUserId: number): GameSessionView | null {
  const me = session.members.find((member) => member.userId === viewerUserId && member.heroSlot === 0);
  if (!me) return null;
  const members = selectPartyMembers(session.members, session.activePartyId, viewerUserId);
  const myPersIds = members.flatMap((member) => (member.userId === viewerUserId && member.persId !== null ? [member.persId] : []));
  const myHeroIds = session.members.flatMap((member) => (member.userId === viewerUserId ? [member.id] : []));
  const now = Date.now();
  const isGm = me.role === "GM";
  const viewedSceneId = findViewedSceneId({ activeSceneId: session.activeSceneId, openSceneId: me.openSceneId });
  const buildSceneCreatures = (sceneId: number | null) =>
    buildMapCreatureViews(session.mapCreatures.filter((creature) => creature.gameSceneId === sceneId), findCreature, isGm, myHeroIds, (creature) => tokenSets.get(findCreatureLookId(creature)) ?? null);
  const creatures = buildSceneCreatures(viewedSceneId);
  const combatSceneId = session.combatSceneId ?? session.activeSceneId;
  /// Бій на сцені, якої гравець не бачить, для нього не існує.
  const isCombatShown = isGm || viewedSceneId === combatSceneId;
  const openSceneIds = new Map(session.members.flatMap((member) => (member.heroSlot === 0 ? [[member.userId, member.openSceneId] as const] : [])));
  const houseRules = parseCampaignHouseRules(session.houseRules);
  const viewedScene = session.scenes.find((scene) => scene.id === viewedSceneId);
  /// Картинку 3D-сцени віддає лише сам світ: він знає, чи дозволив її майстер.
  const viewedMapKey = viewedScene?.world ? null : (viewedScene?.mapImageKey ?? null);
  const viewedTools = sceneTools.find((scene) => scene.id === viewedSceneId);
  const floors = readSceneFloors(viewedTools?.floors);
  const fog = viewedTools ? parseSceneFog(viewedTools.fog) : null;
  const tokenByHeroId = new Map(heroTokens.filter((token) => token.sceneId === viewedSceneId).map((token) => [token.memberId, token]));
  return {
    id: session.id,
    name: session.name,
    isArchived: session.archivedAt !== null,
    myUserId: viewerUserId,
    myRole: me.role as GameSessionRole,
    myPersId: myPersIds[0] ?? null,
    myPersIds,
    inviteToken: isGm ? session.inviteToken : null,
    mapImageUrl: viewedMapKey ? buildMediaImageUrl(viewedMapKey, "full") : null,
    viewedSceneId,
    activeSceneId: isGm ? session.activeSceneId : null,
    scenes: isGm ? buildSceneListItems(session.scenes, session.activeSceneId) : [],
    parties: isGm ? session.parties.map((party) => ({ ...party, isActive: party.id === session.activePartyId })) : [],
    partyHeroes: isGm && session.parties.length > 0 ? buildPartyHeroes(session.members) : [],
    members: members.map((member) => ({
      heroId: member.id,
      heroSlot: member.heroSlot,
      userId: member.userId,
      name: buildMemberName(member.user),
      role: member.role as GameSessionRole,
      persId: member.persId,
      persName: member.pers?.name ?? null,
      avatarUrl: buildHeroAvatarUrl(member.tokenImages, member.pers?.portraitKey, member.user.image),
      ...buildHeroImages(member, isGm || member.userId === viewerUserId),
      isOnline: member.lastSeenAt !== null && now - member.lastSeenAt.getTime() < ONLINE_WINDOW_MS,
      token: member.persId !== null && !isTokenHiddenFromViewer({ userId: viewerUserId, isGm }, member, member.conditions) ? findHeroTokenPosition(tokenByHeroId.get(member.id), isGm) : null,
      tokenTransform: member.persId !== null ? findHeroTokenTransform(tokenByHeroId.get(member.id)) : DEFAULT_TOKEN_TRANSFORM,
      isCutout: member.isCutout,
      conditions: normalizeTokenConditions(member),
      lifeState: findHeroLifeState(member.pers, houseRules.deathHpThreshold),
      heroState: member.pers && (isGm || member.userId === viewerUserId) ? buildRoomHeroState(member.pers) : null,
      ...findHeroSight(tokenByHeroId.get(member.id), member.persId === null ? undefined : darkvisions.get(member.persId)),
      floor: tokenByHeroId.get(member.id)?.floor ?? null,
      elevationFeet: tokenByHeroId.get(member.id)?.elevationFeet ?? 0,
      sceneId: isGm ? findHeroSceneId({ role: member.role, openSceneId: openSceneIds.get(member.userId) ?? null }, session.activeSceneId) : null,
      beastForm: findBeastForm(member.pers?.wildshapes[0], findCreature),
      lasting: isTokenHiddenFromViewer({ userId: viewerUserId, isGm }, member, member.conditions) ? null : findLastingAura(member.pers),
    })),
    creatures,
    creatureNameMode: parseTokenNameMode(session.creatureNameMode) ?? "short",
    darkvisionLook: parseDarkvisionLook(session.darkvisionLook) ?? "grey",
    houseRules,
    campaignSkills: isGm ? session.customSkills : [],
    campaignFeatures: isGm ? session.customFeatures : [],
    combat: isCombatShown ? buildCombatView({
      state: { round: session.combatRound, turn: session.combatTurn, currentCombatantId: session.combatCurrentCombatantId, sceneId: combatSceneId },
      rows: session.combatants,
      heroesByPersId: buildCombatHeroes(members),
      creatures: viewedSceneId === combatSceneId ? creatures : buildSceneCreatures(combatSceneId),
      placedCreatureIds: new Set(session.mapCreatures.filter((creature) => creature.gameSceneId === combatSceneId && creature.tokenX !== null).map((creature) => creature.id)),
    }) : null,
    grid: viewedTools ? parseSceneGrid({ columns: viewedTools.gridColumns, offsetX: viewedTools.gridOffsetX, offsetY: viewedTools.gridOffsetY, isVisible: viewedTools.isGridVisible, opacity: viewedTools.gridOpacity, scale: { distance: viewedTools.cellDistance, unit: viewedTools.distanceUnit } }) : null,
    fog,
    areas: viewedTools ? viewedTools.areas.flatMap(buildAreaView) : [],
    drawings: viewedTools ? dropFoggedEffects(buildDrawingViews(viewedTools.drawings, isGm), isGm ? null : fog) : [],
    objects: viewedTools ? buildSceneObjectViews(viewedTools.objects, isGm, findDefaultObjectHeight) : [],
    mapGroups: isGm && viewedTools ? collectMapGroups({ objects: viewedTools.objects, drawings: viewedTools.drawings, creatures: session.mapCreatures.filter((creature) => creature.gameSceneId === viewedSceneId) }) : [],
    walls: viewedTools ? buildSceneWallViews(viewedTools.walls, isGm) : [],
    lighting: (viewedTools && parseSceneLighting(viewedTools.lighting)) || "off",
    lights: viewedTools ? buildSceneLightViews(viewedTools.lights, isGm) : [],
    atmosphere: readSceneAtmosphere(viewedTools),
    ambience: joinCampaignTracks(viewedTools?.ambience, session.soundTracks),
    terrainRevision: viewedTools?.terrainRevision ?? 0,
    floors,
    shownFloor: readShownFloor(viewedTools?.shownFloor, floors),
    world: viewedScene?.world ? { isOpen: isWorldEntryOpen(), hasFullEffects: isWorldPartOn("effects") } : null,
    canBuildWorlds: isGm && canBuildWorlds(viewerUserId),
  };
}

type SessionMembers = RoomFacts["session"]["members"];

function buildHeroImages(member: SessionMembers[number], canEdit: boolean) {
  const images = member.persId === null ? null : parseTokenImages(member.tokenImages);
  if (!images) return {};
  const buildUrl = (key: string | null | undefined) => (key ? buildMediaImageUrl(key, "thumbnail") : null);
  return {
    tokenArt: { url: buildUrl(images.map[0]) ?? buildAvatarUrl(member.pers?.portraitKey, member.user.image), isRound: false, lyingUrl: buildUrl(images.lying), fallenUrl: buildUrl(images.fallen) },
    ...(canEdit ? { tokenImages: images } : {}),
  };
}

/// Партії ділять персонажів; гравець без жодного героя йде з `name: null`, щоб майстер бачив, хто ще не обрав.
function buildPartyHeroes(members: SessionMembers): PartyHeroView[] {
  const usersWithHeroes = new Set(members.flatMap((member) => (member.persId === null ? [] : [member.userId])));
  return members.flatMap((member) => {
    if (member.persId === null && (member.role === "GM" || usersWithHeroes.has(member.userId))) return [];
    const playerName = buildMemberName(member.user);
    return [{ heroId: member.id, name: member.pers?.name ?? null, playerName, partyId: member.partyId }];
  });
}

function buildCombatHeroes(members: SessionMembers): Map<number, CombatHeroView> {
  const heroes = new Map<number, CombatHeroView>();
  for (const member of members) {
    if (member.persId === null) continue;
    heroes.set(member.persId, { persId: member.persId, userId: member.userId, name: member.pers?.name ?? buildMemberName(member.user), avatarUrl: buildHeroAvatarUrl(member.tokenImages, member.pers?.portraitKey, member.user.image) });
  }
  return heroes;
}

function findBeastForm(form: { creatureKey: string; ruleset: Ruleset } | undefined, findCreature: RoomCreatureLookup): GameSessionMemberView["beastForm"] {
  if (!form) return null;
  const creature = findCreature(form.creatureKey, form.ruleset);
  return { name: creature?.name ?? form.creatureKey, imageUrl: creature?.imageUrl ?? null };
}

function findLastingAura(pers: SessionMembers[number]["pers"]): LastingAura | null {
  const { spell, spellChoice } = pers?.effects[0] ?? {};
  if (!pers || !spell) return null;
  const aura = findSpatialProfile(pers.ruleset, toEntitySlug(spell.engName));
  /// Виявлення магії й подібне бачить лише сам заклинач, тож назви закляття кімната не отримує.
  return aura && findSustainedLook(aura.ruleset, aura.key) ? { spell: aura.key, ruleset: aura.ruleset, ...(spellChoice ? { choice: spellChoice } : {}) } : null;
}

function findSessionWithMembers(sessionId: number) {
  return prisma.gameSession.findUnique({
    where: { id: sessionId },
    select: {
      id: true,
      name: true,
      archivedAt: true,
      inviteToken: true,
      activeSceneId: true,
      activePartyId: true,
      parties: { orderBy: { id: "asc" }, select: { id: true, name: true } },
      creatureNameMode: true,
      darkvisionLook: true,
      soundTracks: true,
      houseRules: true,
      customSkills: { orderBy: { name: "asc" }, select: CAMPAIGN_SKILL_SELECT },
      customFeatures: { orderBy: { id: "asc" }, select: CAMPAIGN_FEATURE_SELECT },
      combatRound: true,
      combatSceneId: true,
      combatTurn: true,
      combatCurrentCombatantId: true,
      scenes: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, name: true, folder: true, mapImageKey: true, world: { select: { id: true } } } },
      combatants: { select: { id: true, persId: true, gameMapCreatureId: true, initiative: true, initiativeBonus: true, sortTiebreak: true } },
      members: {
        orderBy: [{ joinedAt: "asc" }, { userId: "asc" }, { heroSlot: "asc" }],
        select: {
          id: true,
          heroSlot: true,
          isCutout: true,
          tokenImages: true,
          userId: true,
          role: true,
          persId: true,
          partyId: true,
          lastSeenAt: true,
          openSceneId: true,
          conditions: true,
          exhaustionLevel: true,
          pers: { select: { name: true, ruleset: true, portraitKey: true, effects: { where: { effectKey: CONCENTRATION_EFFECT_KEY }, take: 1, select: { spellId: true, spellChoice: true, spell: { select: { engName: true } } } }, ...COMBAT_STATE_SELECT, wildshapes: { where: { isActive: true }, take: 1, select: { persWildshapeId: true, currentHp: true, creatureKey: true, ruleset: true } } } },
          user: { select: { id: true, displayName: true, name: true, image: true } },
        },
      },
      mapCreatures: {
        where: { scene: { OR: [...sceneShownInRoom(sessionId).OR, { combatIn: { some: { id: sessionId } } }] } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true, gameSceneId: true, creatureKey: true, ruleset: true, number: true, borderColor: true, customName: true, tokenSize: true, isCutout: true, customImageKey: true, tokenX: true, tokenY: true, tokenRotation: true, tokenScalePercent: true, hpMax: true, hpCurrent: true, hpTemp: true, resources: true, conditions: true, exhaustionLevel: true, lightBrightFeet: true, lightDimFeet: true, floor: true, elevationFeet: true, isNameHidden: true, controllerMemberId: true, groupKey: true },
      },
    },
  });
}

export function sceneVisibleTo(sessionId: number, viewerUserId: number) {
  return { OR: [{ activeIn: { some: { id: sessionId } } }, { openedBy: { some: { gameSessionId: sessionId, userId: viewerUserId } } }] };
}

/// Спільна сцена й усі, що їх хтось за столом відкрив окремо.
function sceneShownInRoom(sessionId: number) {
  return { OR: [{ activeIn: { some: { id: sessionId } } }, { openedBy: { some: { gameSessionId: sessionId } } }] };
}

function buildAreaView(row: { id: number; userId: number; shape: string; sizeFeet: number; originX: number; originY: number; angle: number; label: string | null }): SceneAreaView[] {
  const placement = parseAreaPlacement({ shape: row.shape, sizeFeet: row.sizeFeet, origin: { x: row.originX, y: row.originY }, angle: row.angle, label: row.label });
  if (!placement) return [];
  const zone = placement.label ? findZoneKey(placement.label) : null;
  return [{ ...placement, id: row.id, userId: row.userId, ...(zone ? { zone } : {}) }];
}

function findShownSceneTools(sessionId: number) {
  return prisma.gameScene.findMany({
    where: { sessionId, ...sceneShownInRoom(sessionId) },
    select: {
      id: true,
      gridColumns: true,
      gridOffsetX: true,
      gridOffsetY: true,
      isGridVisible: true,
      gridOpacity: true,
      cellDistance: true,
      distanceUnit: true,
      fog: true,
      areas: { orderBy: { id: "asc" }, select: { id: true, userId: true, shape: true, sizeFeet: true, originX: true, originY: true, angle: true, label: true } },
      drawings: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: DRAWING_ROW_SELECT },
      objects: { select: { id: true, imageKey: true, name: true, x: true, y: true, widthCells: true, heightScale: true, rotation: true, isHidden: true, sortOrder: true, floor: true, aspect: true, heightFeet: true, appearance: true, groupKey: true } },
      walls: { orderBy: { id: "asc" }, select: { id: true, kind: true, isOpen: true, doorLock: true, isCurtained: true, points: true } },
      lighting: true,
      lights: { orderBy: { id: "asc" }, select: { id: true, x: true, y: true, brightFeet: true, dimFeet: true, isOn: true, color: true, coneDegrees: true, directionDegrees: true, effect: true, flickerSpeed: true, sun: true } },
      weather: true,
      weatherSpeed: true,
      weatherColor: true,
      tint: true,
      tintColor: true,
      tintStrength: true,
      ambience: true,
      floors: true,
      shownFloor: true,
      terrainRevision: true,
    },
  });
}

function findSceneHeroTokens(sessionId: number) {
  return prisma.gameSceneHeroToken.findMany({
    where: { scene: { sessionId, ...sceneShownInRoom(sessionId) } },
    select: { sceneId: true, memberId: true, tokenX: true, tokenY: true, tokenRotation: true, tokenScalePercent: true, lightBrightFeet: true, lightDimFeet: true, darkvisionFeet: true, floor: true, elevationFeet: true },
  });
}

type SceneHeroToken = Awaited<ReturnType<typeof findSceneHeroTokens>>[number];

/// Поправка майстра на токені переважає зір з листа.
function findHeroSight(token: SceneHeroToken | undefined, sheetDarkvision = 0): { light: TokenLight; darkvisionFeet: number } {
  return { light: { brightFeet: token?.lightBrightFeet ?? 0, dimFeet: token?.lightDimFeet ?? 0 }, darkvisionFeet: token?.darkvisionFeet ?? sheetDarkvision };
}

/// Чорне поле довкола мапи — запасник майстра: гравці бачать героя там як непоставленого.
function findHeroTokenPosition(token: SceneHeroToken | undefined, isGm: boolean): TokenPosition | null {
  const at = token ? { x: token.tokenX, y: token.tokenY } : null;
  return at && (isGm || isOnMap(at)) ? at : null;
}

function findHeroTokenTransform(token: SceneHeroToken | undefined): TokenTransform {
  return token ? readTokenTransform(token) : DEFAULT_TOKEN_TRANSFORM;
}

async function findGmSession(sessionId: number, userId: number) {
  const membership = await findMembership(sessionId, userId);
  if (!membership) return fail("not_found");
  if (membership.role !== "GM") return fail("forbidden");
  return succeed(membership);
}

export async function findActiveGmSession(sessionId: number, userId: number) {
  const gm = await findGmSession(sessionId, userId);
  if (gm.ok && gm.value.gameSession.archivedAt) return fail("archived");
  return gm;
}

export async function renameGameSession(sessionId: number, userId: number, rawName: unknown): Promise<GameSessionResult<null>> {
  const name = normalizeSessionName(rawName);
  if (!name) return fail("bad_name");
  const gm = await findGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  await prisma.gameSession.update({ where: { id: sessionId }, data: { name, updatedAt: new Date() } });
  await signalGameSession(sessionId, "session");
  return succeed(null);
}

export async function saveGameSessionHouseRules(sessionId: number, userId: number, raw: unknown): Promise<GameSessionResult<null>> {
  const gm = await findGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const houseRules = parseCampaignHouseRules(raw);
  await prisma.$transaction(async (tx) => {
    await tx.gameSession.update({ where: { id: sessionId }, data: { houseRules, updatedAt: new Date() } });
    if (houseRules.isDefeatedAutoRemoved) await removeDefeatedCombatants(tx, sessionId);
  });
  await signalGameSession(sessionId, "session");
  return succeed(null);
}

export async function setGameSessionArchived(sessionId: number, userId: number, isArchived: boolean): Promise<GameSessionResult<null>> {
  const gm = await findGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  if (!isArchived) {
    const activeOwned = await prisma.gameSession.count({ where: { ownerUserId: userId, archivedAt: null } });
    if (activeOwned >= GAME_SESSION_LIMITS.activeOwnedSessions) return fail("too_many");
  }
  await prisma.gameSession.update({ where: { id: sessionId }, data: { archivedAt: isArchived ? new Date() : null, updatedAt: new Date() } });
  await syncCampaignCopies(sessionId);
  await signalGameSession(sessionId, "session");
  return succeed(null);
}

export async function rotateInviteToken(sessionId: number, userId: number): Promise<GameSessionResult<{ inviteToken: string }>> {
  const gm = await findGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const inviteToken = generateInviteToken();
  await prisma.gameSession.update({ where: { id: sessionId }, data: { inviteToken } });
  await signalGameSession(sessionId, "session");
  return succeed({ inviteToken });
}

export async function findInvite(token: string, viewerUserId: number | null) {
  if (!isPlausibleToken(token)) return null;
  const session = await prisma.gameSession.findUnique({
    where: { inviteToken: token },
    select: { id: true, name: true, archivedAt: true, _count: { select: { members: { where: { heroSlot: 0, ...IN_ACTIVE_PARTY } } } } },
  });
  if (!session) return null;
  const isMember = viewerUserId !== null && (await findMembership(session.id, viewerUserId)) !== null;
  return { sessionId: session.id, name: session.name, isArchived: session.archivedAt !== null, isFull: session._count.members >= GAME_SESSION_LIMITS.members, isMember };
}

function isPlausibleToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{20,64}$/.test(token);
}

export async function joinGameSessionByToken(token: string, userId: number): Promise<GameSessionResult<{ sessionId: number }>> {
  if (!isPlausibleToken(token)) return fail("not_found");
  const joined = await prisma.$transaction(async (tx) => {
    const [session] = await tx.$queryRaw<{ game_session_id: number; archived_at: Date | null; active_party_id: number | null }[]>`
      SELECT game_session_id, archived_at, active_party_id FROM game_session WHERE invite_token = ${token} FOR UPDATE`;
    if (!session) return fail("not_found");
    const sessionId = session.game_session_id;
    const existing = await tx.gameSessionMember.findUnique({ where: { gameSessionId_userId_heroSlot: { gameSessionId: sessionId, userId, heroSlot: 0 } }, select: { id: true } });
    if (existing) return succeed({ sessionId, isNew: false });
    if (session.archived_at) return fail("archived");
    const memberCount = await tx.gameSessionMember.count({ where: { gameSessionId: sessionId, heroSlot: 0, ...IN_ACTIVE_PARTY } });
    if (memberCount >= GAME_SESSION_LIMITS.members) return fail("full");
    await tx.gameSessionMember.create({ data: { gameSessionId: sessionId, userId, role: "PLAYER", partyId: session.active_party_id } });
    return succeed({ sessionId, isNew: true });
  });
  if (!joined.ok) return joined;
  if (joined.value.isNew) await signalGameSession(joined.value.sessionId, "members");
  return succeed({ sessionId: joined.value.sessionId });
}

export async function leaveGameSession(sessionId: number, userId: number): Promise<GameSessionResult<null>> {
  const membership = await findMembership(sessionId, userId);
  if (!membership) return fail("not_found");
  if (membership.role === "GM") return fail("forbidden");
  await prisma.gameSessionMember.deleteMany({ where: { gameSessionId: sessionId, userId } });
  await announceHeroesChanged(sessionId);
  return succeed(null);
}

export async function removeGameSessionMember(sessionId: number, gmUserId: number, memberUserId: number): Promise<GameSessionResult<null>> {
  const gm = await findGmSession(sessionId, gmUserId);
  if (!gm.ok) return gm;
  if (memberUserId === gmUserId) return fail("forbidden");
  const removed = await prisma.gameSessionMember.deleteMany({ where: { gameSessionId: sessionId, userId: memberUserId } });
  if (!removed.count) return fail("not_found");
  await announceHeroesChanged(sessionId);
  return succeed(null);
}

export async function bindMemberPers(sessionId: number, userId: number, persId: number | null): Promise<GameSessionResult<null>> {
  const membership = await findMembership(sessionId, userId);
  if (!membership) return fail("not_found");
  if (persId !== null && !(await isBindablePers(persId, userId))) return fail("bad_pers");
  if (persId === null) {
    await prisma.$transaction([
      prisma.gameSessionMember.deleteMany({ where: { gameSessionId: sessionId, userId, heroSlot: { gt: 0 }, ...IN_ACTIVE_PARTY } }),
      prisma.gameSessionMember.updateMany({ where: { gameSessionId: sessionId, userId, heroSlot: 0, ...IN_ACTIVE_PARTY }, data: { persId, tokenImages: Prisma.DbNull } }),
    ]);
  } else {
    await prisma.gameSessionMember.update({ where: { gameSessionId_userId_heroSlot: { gameSessionId: sessionId, userId, heroSlot: 0 } }, data: { persId, ...(persId === membership.persId ? {} : { tokenImages: Prisma.DbNull }) } });
  }
  await announceHeroesChanged(sessionId);
  return succeed(null);
}

async function announceHeroesChanged(sessionId: number) {
  await syncCampaignCopies(sessionId);
  await signalGameSession(sessionId, "members");
}

type HeroRow = { id: number; userId: number; heroSlot: number; persId: number | null; partyId: number | null };

/// Герой іншої партії, обраний зараз, гратиме в усіх: у своїй він лишається. Обраний герой знімається, новий займає вільний слот; той самий лист двічі в одній кімнаті бути не може.
export async function toggleRoomHero(sessionId: number, userId: number, persId: number): Promise<GameSessionResult<null>> {
  const [membership, isBindable] = await Promise.all([findMembership(sessionId, userId), isBindablePers(persId, userId)]);
  if (!membership) return fail("not_found");
  if (membership.gameSession.archivedAt) return fail("archived");
  const toggled = await prisma.$transaction(async (tx) => {
    const [session] = await tx.$queryRaw<{ active_party_id: number | null }[]>`SELECT active_party_id FROM game_session WHERE game_session_id = ${sessionId} FOR UPDATE`;
    const activePartyId = session?.active_party_id ?? null;
    const rows = await tx.gameSessionMember.findMany({ where: { gameSessionId: sessionId, OR: [{ userId }, { persId }] }, select: { id: true, userId: true, heroSlot: true, persId: true, partyId: true } });
    const mine = rows.filter((row) => row.userId === userId);
    const chosen = mine.find((row) => row.persId === persId);
    if (chosen) return isInActiveParty(chosen.partyId, activePartyId) ? removeRoomHero(tx, chosen) : shareHeroWithAllParties(tx, chosen);
    if (!isBindable || rows.some((row) => row.persId === persId)) return fail("bad_pers");
    return addRoomHero(tx, mine, { persId, role: membership.role, partyId: activePartyId });
  });
  if (toggled.ok) await announceHeroesChanged(sessionId);
  return toggled;
}

async function shareHeroWithAllParties(tx: Prisma.TransactionClient, hero: HeroRow) {
  await tx.gameSessionMember.update({ where: { id: hero.id }, data: { partyId: null } });
  return succeed(null);
}

async function removeRoomHero(tx: Prisma.TransactionClient, hero: HeroRow) {
  if (hero.heroSlot > 0) {
    await tx.gameSessionMember.delete({ where: { id: hero.id } });
    return succeed(null);
  }
  await tx.gameSceneHeroToken.deleteMany({ where: { memberId: hero.id } });
  await tx.gameSessionMember.update({ where: { id: hero.id }, data: { persId: null, isCutout: false, conditions: [], exhaustionLevel: 0, tokenImages: Prisma.DbNull } });
  return succeed(null);
}

async function addRoomHero(tx: Prisma.TransactionClient, mine: HeroRow[], hero: { persId: number; role: string; partyId: number | null }) {
  const firstRow = mine.find((row) => row.heroSlot === 0 && row.persId === null);
  if (firstRow) {
    await tx.gameSessionMember.update({ where: { id: firstRow.id }, data: { persId: hero.persId, partyId: hero.partyId, tokenImages: Prisma.DbNull } });
    return succeed(null);
  }
  const usedSlots = new Set(mine.map((row) => row.heroSlot));
  const heroSlot = Array.from({ length: GAME_SESSION_LIMITS.heroesPerMember }, (_, slot) => slot).find((slot) => !usedSlots.has(slot));
  if (heroSlot === undefined) return fail("hero_limit");
  const owner = await tx.gameSessionMember.findFirstOrThrow({ where: { id: mine[0].id }, select: { gameSessionId: true, userId: true, joinedAt: true } });
  await tx.gameSessionMember.create({ data: { ...owner, ...hero, heroSlot, lastSeenAt: new Date() } });
  return succeed(null);
}

export function findRoomHero(sessionId: number, heroId: number) {
  return prisma.gameSessionMember.findFirst({ where: { id: heroId, gameSessionId: sessionId }, select: { userId: true, persId: true } });
}

export async function setRoomHeroCutout(sessionId: number, userId: number, heroId: number, isCutout: boolean): Promise<GameSessionResult<null>> {
  const [membership, hero] = await Promise.all([findMembership(sessionId, userId), findRoomHero(sessionId, heroId)]);
  if (!membership) return fail("not_found");
  if (membership.gameSession.archivedAt) return fail("archived");
  if (!hero || hero.persId === null) return fail("no_map");
  if (hero.userId !== userId && membership.role !== "GM") return fail("forbidden");
  await prisma.gameSessionMember.update({ where: { id: heroId }, data: { isCutout } });
  await signalGameSession(sessionId, "members");
  return succeed(null);
}

export async function isBindablePers(persId: number, userId: number): Promise<boolean> {
  const pers = await prisma.pers.findUnique({ where: { persId }, select: { isSnapshot: true } });
  if (!pers || pers.isSnapshot) return false;
  return canEditPers(persId, userId);
}

export type BindablePers = Awaited<ReturnType<typeof listBindablePers>>[number];

export async function listBindablePers(userId: number) {
  return prisma.pers.findMany({
    where: { isSnapshot: false, OR: [{ userId }, { additionalUsers: { some: { userId } } }] },
    select: { persId: true, name: true, level: true, portraitKey: true, ruleset: true, isPinned: true, race: { select: { name: true } }, class: { select: { name: true } } },
    orderBy: { updatedAt: "desc" },
    take: 100,
  });
}

export async function touchMemberPresence(sessionId: number, userId: number): Promise<boolean> {
  const touched = await prisma.gameSessionMember.updateMany({ where: { gameSessionId: sessionId, userId }, data: { lastSeenAt: new Date() } });
  return touched.count > 0;
}
