"use client";

import { useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { moveGameTokenAction, transformHeroTokenAction } from "@/lib/actions/game-sessions";
import { captureGameEvent } from "@/lib/monitoring/game-analytics";
import { cn } from "@/lib/utils";
import { OFF_MAP_REACH, shiftTokenPosition, type TokenPosition } from "@/rules/game-map";
import type { FloorId } from "@/rules/game-floors";
import type { TokenNameMode } from "@/rules/game-map-creatures";
import type { GameSessionMemberView, GameSessionView } from "@/server/db/game-sessions";
import { GameAvatar } from "./GameAvatar";
import { ContentImage } from "@/components/no-ai/ContentImage";
import { buildFullSizeMediaUrl, isMediaImageUrl } from "@/lib/media-url";
import { findCutoutOutlineClass, findHeroCutoutKey, useCutoutImage } from "./token-cutout";
import { HeroConditionToggles, HeroConditionsDialog, HeroTokenLook } from "./HeroConditionsDialog";
import { useRoomHeroSheetOpener } from "./use-room-hero-sheet";
import { listSheetPersIds } from "@/rules/game-room-heroes";
import { HIGHLIGHT_RING_CLASS, MapTokenSlot, OFF_FLOOR_CLASS, buildTokenSizeStyle, findArrowKeyStep, focusOnMousePress, isAboveThumbnail, findLabelWidth, hasTokenNames, snapTokenPosition, type GroupTokenLook, type PlacedToken, type TokenDrag, type TokenGroupBinding, type TokenLayout, type TokenOnBoard } from "./MapTokenSlot";
import { useShareTokenDrag } from "./use-share-token-drag";
import { SpotlightAura, findSpotlightRingClass, useIsHeroTurn } from "./combat-turn";
import { TokenConditionMarks } from "./TokenConditionMarks";
import { useIsTokenInvisible, useShownConditions, useSpotlightStyle, useSpotlightControl } from "./use-token-conditions";
import { buildPlainTokenArt, pickTokenArt } from "@/rules/token-images";
import { NO_TOKEN_CONDITIONS, isTokenHiddenFromViewer } from "@/rules/token-conditions";
import { TokenName } from "./TokenName";
import { TokenShadowLayer, findPlacedTokenShadow } from "./TokenShadowLayer";
import type { ShadowScene } from "@/rules/object-shadow";
import { holdValueBefore, rememberUndo } from "./map-history";
import { showOptimistic, sendOptimistic, sendOptimisticMany, useOptimistic, useOptimisticReader } from "./optimistic-values";
import { useTokenDrag, type TokenGhost } from "./use-token-drag";
import { TOKEN_SIZE_PX } from "./use-token-scale";
import { DownMark } from "./MapCreatureHitPoints";
import { describeHeroLifeState, type HeroLifeState } from "@/rules/hero-life-state";
import type { TokenTransform } from "@/rules/token-transform";
import { GroupedTokenFrame, TokenTransformHandles, findShownTokenSize, findTokenRotationStyle, type SelectedToken, type TokenSelection } from "./TokenTransformControls";

type Point = { clientX: number; clientY: number };
const HERO_CELLS = 1;

type HeroTokensInput = { view: GameSessionView; moves: TokenMoves; layout: TokenLayout; nameMode: TokenNameMode; selection: TokenSelection; group: TokenGroupBinding; findDropPosition: (point: Point) => TokenPosition | null; isTurned: () => boolean; blocksMove: ((from: TokenPosition, to: TokenPosition) => boolean) | null };
type Walk = { ghost: TokenGhost<number>; at: TokenPosition | null; isBlocked: boolean };

/// Свого героя рухає гравець, усіх — майстер; дотик без руху вибирає токен на мапі, а наступний відкриває стани героя.
export function useHeroTokens({ view, moves, layout, nameMode, selection, group, findDropPosition, isTurned, blocksMove }: HeroTokensInput) {
  const [conditionsHeroId, setConditionsHeroId] = useState<number | null>(null);
  const transforms = useHeroTransforms(view);
  const canMove = (member: GameSessionMemberView) => !view.isArchived && (view.myRole === "GM" || member.userId === view.myUserId);
  const findKey = (heroId: number) => `hero-${heroId}`;
  const tapHero = (heroId: number) => {
    const member = view.members.find((candidate) => candidate.heroId === heroId);
    const open = () => setConditionsHeroId(heroId);
    if (member && moves.findPosition(member)) selection.tap(findKey(heroId), open);
    else open();
  };
  const findSnappedDrop = (point: Point) => {
    const position = findDropPosition(point);
    return position ? snapTokenPosition(position, layout, HERO_CELLS) : null;
  };
  const [walk, setWalk] = useState<Walk | null>(null);
  /// Гравець не проводить героя крізь стіну: токен лишається в останній точці, куди дійшов.
  const findAllowedStep = (from: TokenPosition | null, to: TokenPosition | null) => (from && to && blocksMove?.(from, to) ? { at: from, isBlocked: true } : { at: to, isBlocked: false });
  const findWalkStart = (heroId: number, member: GameSessionMemberView) => (walk?.ghost.id === heroId && walk.at ? walk.at : moves.findPosition(member));
  const { ghost, bindToken } = useTokenDrag(
    (heroId, point) => {
      const member = view.members.find((candidate) => candidate.heroId === heroId);
      if (!member) return;
      const position = findAllowedStep(findWalkStart(heroId, member), findSnappedDrop(point)).at;
      if (position && group.moveWith(findKey(heroId), position)) return;
      if (position || moves.findPosition(member)) void moves.sendPosition(member, position, findLandingFloor(member, position));
    },
    (point) => findDropPosition(point) !== null,
    tapHero,
  );
  const isOffFloor = (member: GameSessionMemberView) => {
    const at = moves.findPosition(member);
    return at !== null && layout.floors.isOffFloor({ at, floor: moves.findFloor(member) });
  };
  /// Блідий токен з іншого поверху лишається на своєму поверсі, хоч куди його посунуть.
  const findLandingFloor = (member: GameSessionMemberView, to: TokenPosition | null) => (to && !isOffFloor(member) ? layout.floors.findLanding(to) : undefined);
  const heroes = view.members.filter((member) => member.persId !== null && !isTokenHiddenFromViewer({ userId: view.myUserId, isGm: view.myRole === "GM" }, member, member.conditions.conditions));
  const myWaitingHero = heroes.find((member) => member.userId === view.myUserId && !moves.findPosition(member));
  const dragged = ghost ? heroes.find((member) => member.heroId === ghost.id) : undefined;
  if (ghost !== (walk?.ghost ?? null)) setWalk(ghost && dragged ? { ghost, ...findAllowedStep(findWalkStart(ghost.id, dragged), findSnappedDrop(ghost)) } : null);
  const showsNames = hasTokenNames(layout);

  const selectedMember = heroes.find((member) => findKey(member.heroId) === selection.key && canMove(member) && moves.findPosition(member));
  const spotlight = useSpotlightControl(view.id, view.viewedSceneId, selectedMember ? { kind: "hero", id: selectedMember.heroId } : null, selectedMember?.conditions ?? NO_TOKEN_CONDITIONS);
  const openHeroSheet = useRoomHeroSheetOpener(view);
  const sheetPersId = selectedMember?.persId ?? null;
  const selected: SelectedToken | null = selectedMember
    ? {
        key: findKey(selectedMember.heroId),
        name: selectedMember.persName ?? selectedMember.name,
        transform: transforms.find(selectedMember),
        openLabel: "Стани героя",
        onOpen: () => setConditionsHeroId(selectedMember.heroId),
        onPreview: (transform) => transforms.show(selectedMember, transform),
        onChange: (transform) => void transforms.send(selectedMember, transform),
        lightTarget: { kind: "hero", member: selectedMember },
        spotlight,
        sheetLabel: "Лист",
        sheet: null,
        remove: () => void moves.sendPosition(selectedMember, null),
        showRoomSheet: sheetPersId !== null && listSheetPersIds(view).includes(sheetPersId) ? () => void openHeroSheet(sheetPersId) : null,
        settings: (
          <>
            <HeroConditionToggles sessionId={view.id} sceneId={view.viewedSceneId} hero={selectedMember} />
            <HeroTokenLook key={selectedMember.heroId} sessionId={view.id} sceneId={view.viewedSceneId} hero={selectedMember} />
          </>
        ),
      }
    : null;

  const renderToken = (member: GameSessionMemberView, size: string | number, onBoard: TokenOnBoard | null, handles: ReactNode = null) => {
    const isPlaced = moves.findPosition(member) !== null;
    const onKeyDown = (event: KeyboardEvent) => {
      const step = findArrowKeyStep(event, layout.frame, isTurned());
      const position = moves.findPosition(member);
      if (step && position) {
        const to = shiftTokenPosition(position, step, view.myRole === "GM" ? OFF_MAP_REACH : 0);
        moves.showPosition(member, findAllowedStep(position, to).at);
      }
      else if ((event.key === "Enter" || event.key === " ") && !isPlaced) {
        const spot = layout.findFreeSpot();
        void moves.sendPosition(member, spot, findLandingFloor(member, spot));
      }
      else if (event.key === "Enter" || event.key === " ") tapHero(member.heroId);
      else if (event.key === "Escape" && handles) selection.select(null);
      else if ((event.key === "Delete" || event.key === "Backspace") && isPlaced) void moves.sendPosition(member, null);
      else return;
      event.preventDefault();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      const position = moves.findPosition(member);
      if (findArrowKeyStep(event, layout.frame, false) && position) void moves.sendPosition(member, snapTokenPosition(position, layout, HERO_CELLS));
    };
    return (
      <TokenFace member={member} isMine={member.userId === view.myUserId} isDimmed={ghost?.id === member.heroId} size={size} nameMode={onBoard && !showsNames ? null : nameMode} onBoard={onBoard}>
        {canMove(member) ? (
          <>
            <button
              type="button"
              aria-label={`Токен «${member.persName ?? member.name}»${describeBeastSuffix(member)}${describeLifeSuffix(member.lifeState)}. ${isPlaced ? "Дотик — вибрати для повороту й розміру, ще дотик — стани героя; тягніть або рухайте стрілками; Delete — прибрати з мапи" : "Перетягніть на мапу або натисніть Enter"}`}
              className="absolute inset-0 cursor-grab touch-none rounded-full active:cursor-grabbing"
              data-token-tap={onBoard ? findKey(member.heroId) : undefined}
              onKeyDown={onKeyDown}
              onKeyUp={onKeyUp}
              {...(onBoard ? focusOnMousePress(bindToken(member.heroId)) : bindToken(member.heroId))}
            />
            {handles}
          </>
        ) : null}
      </TokenFace>
    );
  };

  const placed: PlacedToken[] = heroes.flatMap((member) => {
    const position = moves.findPosition(member);
    return position ? [{ key: `hero-${member.heroId}`, name: member.persName ?? member.name, position, cells: HERO_CELLS, elevationFeet: layout.elevations.find({ kind: "hero", member }), ...findShownTokenSize(layout, HERO_CELLS, 1, transforms.find(member)), ...(member.persId !== null ? { persId: member.persId } : {}) }] : [];
  });
  const draggedFrom = dragged ? moves.findPosition(dragged) : null;
  const walking = ghost && walk?.ghost === ghost ? walk : null;
  const isBlocked = Boolean(walking?.isBlocked);
  const drag: TokenDrag | null = ghost && dragged ? { key: findKey(dragged.heroId), from: draggedFrom, to: walking ? walking.at : findSnappedDrop(ghost), at: isBlocked ? null : findDropPosition(ghost), cells: HERO_CELLS, ghostPx: findShownTokenSize(layout, HERO_CELLS, 1, transforms.find(dragged)).screenPx, isBlocked } : null;
  useShareTokenDrag(view.id, drag, group);

  return {
    ghost,
    drag,
    placed,
    selected,
    heroes,
    findGroupLook: (key: string): GroupTokenLook | null => {
      const member = heroes.find((candidate) => findKey(candidate.heroId) === key);
      return member ? { token: { kind: "hero", id: member.heroId }, conditions: member.conditions, transform: transforms.find(member), showTransform: (transform) => transforms.show(member, transform), sendTransform: (transform) => void transforms.send(member, transform) } : null;
    },
    waitingCount: heroes.filter((member) => member.sceneId !== null && member.sceneId === view.viewedSceneId && !moves.findPosition(member)).length,
    myWaitingToken: myWaitingHero && canMove(myWaitingHero) ? renderToken(myWaitingHero, TOKEN_SIZE_PX, null) : null,
    renderMapTokens: (isHidden: (member: GameSessionMemberView, position: TokenPosition) => boolean, shadowScene: ShadowScene | null) => heroes.map((member) => {
      const position = moves.findPosition(member);
      if (!position || isHidden(member, position)) return null;
      const isSelected = selected?.key === findKey(member.heroId);
      const groundZIndex = member.userId === view.myUserId ? 32 : canMove(member) ? 31 : 30;
      const transform = transforms.find(member);
      const { size, screenPx } = findShownTokenSize(layout, HERO_CELLS, 1, transform);
      const isGrouped = group.isGrouped(findKey(member.heroId));
      const handles = isSelected && selected ? <TokenTransformHandles token={selected} onDeselect={() => selection.select(null)} /> : isGrouped ? <GroupedTokenFrame rotation={transform.rotation} /> : null;
      return (
        <MapTokenSlot key={`${view.viewedSceneId}:${member.heroId}`} position={position} size={size} hasLight={layout.hasLight?.({ kind: "hero", member })} isGroupFollower={isGrouped && ghost?.id !== member.heroId} motion={{ liveKey: findKey(member.heroId), isMovedLocally: moves.isMovedLocally(member) }} {...layout.elevations.findSlotLook({ kind: "hero", member }, groundZIndex, isSelected)} className={cn(isOffFloor(member) && OFF_FLOOR_CLASS)}>
          {renderToken(member, size, { screenPx, labelWidth: findLabelWidth(layout, 1), isHighlighted: layout.isHighlighted(position, HERO_CELLS), isOutlined: layout.isCutoutOutlined, rotation: transform.rotation, shadow: findPlacedTokenShadow({ at: position, cells: HERO_CELLS, screenPx, elevationFeet: layout.elevations.find({ kind: "hero", member }) }, layout, shadowScene) }, handles)}
        </MapTokenSlot>
      );
    }),
    overlay: (
      <>
        {ghost && dragged ? <DraggedToken ghost={ghost} member={dragged} size={drag?.ghostPx ?? 0} rotation={transforms.find(dragged).rotation} isOutlined={layout.isCutoutOutlined} isMine={dragged.userId === view.myUserId} isTurned={isTurned()} isLeavingMap={!ghost.isOverTarget && draggedFrom !== null} /> : null}
        <HeroConditionsDialog view={view} hero={view.members.find((member) => member.heroId === conditionsHeroId) ?? null} onClose={() => setConditionsHeroId(null)} />
      </>
    ),
  };
}

type TokenFaceProps = {
  member: GameSessionMemberView;
  isMine: boolean;
  isDimmed?: boolean;
  size?: string | number;
  nameMode?: TokenNameMode | null;
  onBoard?: TokenOnBoard | null;
  children?: ReactNode;
};

function TokenFace({ member, isMine, isDimmed, size = TOKEN_SIZE_PX, nameMode = "short", onBoard = null, children }: TokenFaceProps) {
  const name = member.persName ?? member.name;
  const isTurn = useIsHeroTurn(member.persId);
  const spotlight = useSpotlightStyle({ kind: "hero", id: member.heroId }, member.conditions);
  const isInvisible = useIsTokenInvisible({ kind: "hero", id: member.heroId }, member.conditions);
  const { lifeState } = member;
  const screenPx = onBoard?.screenPx ?? TOKEN_SIZE_PX;
  const image = useHeroImage(member, onBoard !== null, screenPx);
  return (
    <div className={cn("flex flex-col items-center", !children && "pointer-events-none", isInvisible && "opacity-50", isDimmed && "opacity-40")} title={name + describeBeastSuffix(member)}>
      <div className={cn("relative isolate rounded-full", onBoard?.isHighlighted && HIGHLIGHT_RING_CLASS)} style={buildTokenSizeStyle(size)}>
        <TokenShadowLayer shadow={onBoard?.shadow} cutout={image.isCutout && image.pictureSrc ? { src: image.pictureSrc, sizes: `${Math.round(screenPx)}px` } : null} rotation={onBoard?.rotation ?? 0} />
        <SpotlightAura style={spotlight} />
        <div className="h-full w-full" style={findTokenRotationStyle(onBoard?.rotation ?? 0)}>
          <HeroPortrait image={image} name={name} screenPx={screenPx} frameClass={cn(lifeState.kind === "dead" && !image.isStateArt && "opacity-50 grayscale", findSpotlightRingClass(isTurn, spotlight))} borderClass={(lifeState.kind === "dying" || lifeState.kind === "down") ? "border-rose-500" : isMine ? "border-arcane-300" : "border-white/70"} outlineClass={findCutoutOutlineClass((lifeState.kind === "dying" || lifeState.kind === "down") ? "dying" : isMine ? "mine" : "other", Boolean(onBoard?.isOutlined))} />
        </div>
        {lifeState.kind === "dead" ? <DownMark /> : null}
        {children}
      </div>
      <div className="flex flex-col items-center">
        {lifeState.kind === "dying" ? <DeathSaveMarks successes={lifeState.successes} failures={lifeState.failures} /> : null}
        {!children && lifeState.kind !== "up" ? <span className="sr-only">{describeHeroLifeState(lifeState)}</span> : null}
        {spotlight ? <span className="sr-only">Підсвічено</span> : null}
        <TokenConditionMarks token={{ kind: "hero", id: member.heroId }} conditions={member.conditions} />
        {nameMode ? <TokenName name={name} mode={nameMode} tokenSize={onBoard?.labelWidth ?? (typeof size === "number" ? size : TOKEN_SIZE_PX)} /> : null}
      </div>
    </div>
  );
}

const describeBeastSuffix = (member: GameSessionMemberView) => (member.beastForm ? ` у формі «${member.beastForm.name}»` : "");

type HeroPortraitProps = { image: HeroImage; name: string; screenPx: number; frameClass: string; borderClass: string; outlineClass: string };

const ROUND_FRAME = "border-2 shadow-lg shadow-black/50 ring-2 ring-slate-950/80";

/// У лотку токен завжди круглий; на мапі й під пальцем прозорий герой лишається прозорим.
function useHeroImage(member: GameSessionMemberView, isOnBoard: boolean, screenPx: number) {
  const isCutoutChosen = useOptimistic(findHeroCutoutKey(member.heroId), member.isCutout);
  const { conditions } = useShownConditions({ kind: "hero", id: member.heroId }, member.conditions);
  const art = pickTokenArt(member.tokenArt ?? buildPlainTokenArt(member.avatarUrl), { isDown: member.lifeState.kind !== "up", conditions });
  const beastImageUrl = member.beastForm?.imageUrl ?? null;
  const isStateArt = art.isState && !beastImageUrl;
  const avatarUrl = beastImageUrl ?? (isAboveThumbnail(screenPx) && isMediaImageUrl(art.url) ? buildFullSizeMediaUrl(art.url) : art.url);
  const canBeCutout = isCutoutChosen && isOnBoard;
  const pictureSrc = !beastImageUrl && (canBeCutout || isStateArt) && isMediaImageUrl(avatarUrl) ? avatarUrl : null;
  const { isCutout, inspectImage } = useCutoutImage(pictureSrc);
  return { avatarUrl, pictureSrc, isStateArt, isCutout: isCutout && canBeCutout, inspectImage };
}

type HeroImage = ReturnType<typeof useHeroImage>;

function HeroPortrait({ image: { avatarUrl, pictureSrc, isStateArt, isCutout, inspectImage }, name, screenPx, frameClass, borderClass, outlineClass }: HeroPortraitProps) {
  if (!pictureSrc) return <GameAvatar src={avatarUrl} name={name} className={cn("h-full w-full", ROUND_FRAME, borderClass, frameClass)} />;
  return (
    <div className={cn("relative h-full w-full rounded-full", isCutout ? outlineClass : cn("overflow-hidden bg-slate-900", ROUND_FRAME, borderClass), frameClass)}>
      <ContentImage src={pictureSrc} alt="" provenance="manual" fill sizes={`${Math.round(screenPx)}px`} draggable={false} onLoad={(event) => inspectImage(event.currentTarget)} className={isCutout || isStateArt ? "object-contain" : "object-cover"} />
    </div>
  );
}

function describeLifeSuffix(state: HeroLifeState): string {
  const text = describeHeroLifeState(state);
  return text ? `, ${text}` : "";
}

function DeathSaveMarks({ successes, failures }: { successes: number; failures: number }) {
  const dots = (filled: number, filledClass: string) => [0, 1, 2].map((index) => <span key={index} className={cn("h-2 w-2 rounded-full ring-1", index < filled ? filledClass : "bg-transparent ring-slate-500")} />);
  return (
    <span aria-hidden title={`Кидки смерті: успіхів ${successes}, провалів ${failures}`} className="mt-0.5 flex items-center gap-1 rounded bg-slate-950/90 px-1 py-0.5 ring-1 ring-rose-400/60">
      {dots(successes, "bg-emerald-400 ring-emerald-300")}
      <span className="h-2.5 w-px bg-slate-600" />
      {dots(failures, "bg-rose-500 ring-rose-300")}
    </span>
  );
}

type DraggedTokenProps = { ghost: TokenGhost; member: GameSessionMemberView; size: number; rotation: number; isOutlined: boolean; isMine: boolean; isTurned: boolean; isLeavingMap: boolean };

function DraggedToken({ ghost, member, size, rotation, isOutlined, isMine, isTurned, isLeavingMap }: DraggedTokenProps) {
  return createPortal(
    <div className="pointer-events-none fixed z-[10000] flex flex-col items-center" style={{ left: ghost.clientX, top: ghost.clientY, transform: `translate(-50%, ${-size / 2}px)${isTurned ? " rotate(90deg)" : ""}`, transformOrigin: `50% ${size / 2}px` }} aria-hidden>
      <TokenFace member={member} isMine={isMine} size={size} nameMode={null} onBoard={{ screenPx: size, labelWidth: size, isHighlighted: false, isOutlined, rotation }} />
      {isLeavingMap ? <span className="mt-1 whitespace-nowrap rounded-full bg-rose-950/90 px-2 py-0.5 text-xs text-rose-100 shadow-lg shadow-black/50">Прибрати з мапи</span> : null}
    </div>,
    document.body,
  );
}

export type TokenMoves = ReturnType<typeof useTokenMoves>;

export const findHeroPositionKey = (sceneId: number | null, heroId: number) => `hero-position:${sceneId}:${heroId}`;

/// Рух видно одразу й по всій кімнаті; правдою знову стає сервер, щойно прийде вигляд після відповіді.
export function useTokenMoves(view: GameSessionView) {
  const read = useOptimisticReader();
  const findKey = (member: GameSessionMemberView) => findHeroPositionKey(view.viewedSceneId, member.heroId);
  const findPosition = (member: GameSessionMemberView) => read(findKey(member), member.token);
  const isMovedLocally = (member: GameSessionMemberView) => read.has(findKey(member));
  const findFloorKey = (member: GameSessionMemberView) => `hero-floor:${view.viewedSceneId}:${member.heroId}`;
  const findFloor = (member: GameSessionMemberView): FloorId => read(findFloorKey(member), member.floor);
  const showPosition = (member: GameSessionMemberView, position: TokenPosition | null) => {
    holdValueBefore(findKey(member), findPosition(member));
    showOptimistic(findKey(member), position);
  };

  /// floor undefined — токен лишається на своєму поверсі.
  const sendPosition = async (member: GameSessionMemberView, position: TokenPosition | null, floor?: FloorId) => {
    const sceneId = view.viewedSceneId;
    if (sceneId === null) return;
    rememberUndo(sceneId, findKey(member), findPosition(member), position, (before) => sendPosition(member, before));
    const shown = floor === undefined ? { [findKey(member)]: position } : { [findKey(member)]: position, [findFloorKey(member)]: floor };
    const result = await sendOptimisticMany(shown, () => moveGameTokenAction(view.id, sceneId, member.heroId, position, floor));
    if (result.ok) captureGameEvent("game_token_moved", { is_own: member.userId === view.myUserId, is_on_map: position !== null });
  };

  return { findPosition, isMovedLocally, findFloor, showPosition, sendPosition };
}

/// Поворот і розмір героя належать сцені: на іншій сцені той самий герой стоїть як звичайно.
function useHeroTransforms(view: GameSessionView) {
  const read = useOptimisticReader();
  const findKey = (member: GameSessionMemberView) => `hero-transform:${view.viewedSceneId}:${member.heroId}`;
  const find = (member: GameSessionMemberView) => read(findKey(member), member.tokenTransform);
  const show = (member: GameSessionMemberView, transform: TokenTransform) => {
    holdValueBefore(findKey(member), find(member));
    showOptimistic(findKey(member), transform);
  };
  const send = async (member: GameSessionMemberView, transform: TokenTransform) => {
    const sceneId = view.viewedSceneId;
    rememberUndo(sceneId, findKey(member), find(member), transform, (before) => send(member, before));
    if (sceneId !== null) await sendOptimistic(findKey(member), transform, () => transformHeroTokenAction(view.id, sceneId, member.heroId, transform));
  };
  return { find, show, send };
}
