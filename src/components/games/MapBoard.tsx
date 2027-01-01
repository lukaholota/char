"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cancelAreaCast, castOnArea, placeAreaCast, registerReadyMapBoard, useAreaCastStore } from "@/lib/components/game/area-cast";
import { markOpenMapScene } from "@/lib/components/game/open-room-roll";
import { describeTargetSave, findPressedTargetSave } from "@/lib/components/dice/roll-contexts";
import { cancelMapTargeting, useMapTargetingStore } from "@/lib/components/game/map-targeting";
import { captureGameEvent } from "@/lib/monitoring/game-analytics";
import { cn } from "@/lib/utils";
import { isPointInArea, isTokenInArea, type AreaPlacement } from "@/rules/game-areas";
import { isPointHidden } from "@/rules/game-fog";
import { findFreeCellNear, snapToHalfCell, type MapFrame } from "@/rules/game-grid";
import { findPointSight, hasLight, isTokenSeen } from "@/rules/game-lighting";
import { findMapShareInRect, OFF_MAP_REACH } from "@/rules/game-map";
import type { TokenNameMode } from "@/rules/game-map-creatures";
import type { GameSessionView } from "@/server/db/game-sessions";
import { AreaControls, AreaPanel, type AreaStart } from "./AreaToolPanel";
import { HeroPlacementPanel, useHeroPlacement } from "./HeroPlacement";
import { useHeroTokens, type TokenMoves } from "./HeroTokens";
import { WaitingHeroTray } from "./HeroTokenTray";
import { OpenCreatureCardContext, useMapCreatureTokens } from "./MapCreatureTokens";
import { MapTargetingPanel, MapTargetPicks, MapTaskHint } from "./MapTargeting";
import { MapAreasLayer, MapFogLayer, MapGridLayer, MapLabel, MapMeasureLayer, type AreaLook } from "./MapOverlay";
import { findTappedTokenKey, type TokenLayout } from "./MapTokenSlot";
import { MapToolRow, MapZoomControls } from "./MapToolbar";
import { FogPanel, GridPanel, ViewPanel } from "./MapToolPanels";
import { MapRulers, RulerPanel } from "./MapRuler";
import { findMapDropPosition, MAP_BOARD_LAYOUT } from "./map-board-layout";
import { useDiceUIStore } from "@/lib/stores/diceUIStore";
import { useRollPreferences } from "@/lib/components/dice/useRollPreferences";
import { CompactCombatContext } from "./CombatTracker";
import { useMapCombat } from "./use-map-combat";
import { ChosenDrawingPanel, MapDrawingEditingLayer } from "./MapDrawingEditing";
import { DrawPanel, MapDrawingsLayer, TextPanel } from "./MapDrawings";
import { LightPanel, MapLightMarkers, MapSight, TokenLightRows } from "./MapLighting";
import { CharacterViewChip } from "./MapDarkvision";
import { MapGroupActions, MapGroupFrame, useGroupTurning } from "./MapGroupPanel";
import { MapObjectsLayer, ObjectsPanel } from "./MapObjects";
import { FloorsPanel, MapFloorSwitch } from "./MapFloors";
import { useMapFloors } from "./use-map-floors";
import { AtmospherePanel, MapTint, MapWeather, useSceneAtmosphere } from "./MapAtmosphere";
import { TOKEN_SIZE_PX, useWeatherShown } from "./use-token-scale";
import { SoundsPanel, SoundUnlockButton } from "./MapSounds";
import { SummonPanel, useSummonCastTool } from "./SummonPanel";
import { MapPings, pingMap } from "./MapPings";
import { MapOpeningButtons } from "./MapOpenings";
import { MapWallsLayer, WallsPanel } from "./MapWalls";
import { MapGround } from "./MapGround";
import { MapBuildingShadows } from "./MapShadows";
import { MapTerrainDraft, MapTerrainEditor } from "./MapTerrain";
import { TerrainPanel } from "./TerrainPanel";
import { useBoardTerrain } from "./use-board-terrain";
import { useToolPanelSlot } from "./room-tabs";
import { useSharedBoard } from "./shared-board";
import { useMapHistory } from "./map-history";
import { useMapClipboard } from "./map-clipboard";
import { useElementWidth } from "./use-element-width";
import { useDrawingEditing } from "./use-drawing-editing";
import { useMapDrawings } from "./use-map-drawings";
import { useMapLights, useTokenLights } from "./use-map-lights";
import { buildGroupShiftStyle, useBoardGroup } from "./use-map-group";
import { useMapObjects } from "./use-map-objects";
import { findHiddenPreviewHeroes, useCharacterView, usePartySight, useWallSight } from "./use-map-sight";
import { useMapWalls } from "./use-map-walls";
import { clampShare, findShownFog, isToolWorkingOnMap, useAreaTool, useFogTool, useGridTool, type MapTool } from "./use-map-tools";
import { findBoardHeight, useRulerGesture } from "./use-map-ruler";
import { CastEffectsLayer } from "./cast-effects/CastEffectsLayer";
import { ZoneEffectsLayer } from "./cast-effects/ZoneEffectsLayer";
import { useMapViewport } from "./use-map-viewport";
import { useGridDraft, useSceneTools } from "./use-scene-tools";
import { useTokenSelection } from "./TokenTransformControls";
import { SelectedTokenPanel } from "./SelectedTokenPanel";
import { TokenElevationRow, useTokenElevations } from "./TokenElevation";
import { MapHints } from "./MapHints";

type Point = { clientX: number; clientY: number };
export type MapBoardProps = {
  view: GameSessionView;
  moves: TokenMoves;
  tokenScale: number;
  onTokenScaleChange: (scale: number) => void;
  heroNames: { mode: TokenNameMode; onChange: (mode: TokenNameMode) => void };
  cutoutOutline: { isOn: boolean; onChange: (isOn: boolean) => void };
  partyPortraits: { isOn: boolean; onChange: (isOn: boolean) => void };
  mapImageUrl: string;
  stageTop?: ReactNode;
  combat?: ReactNode;
  isCombatOverMap: boolean;
  onFullscreen?: () => void;
  isFullscreen?: boolean;
  turn?: { isTurned: boolean; toggle: () => void };
};

/// Мапа забирає все місце свого контейнера; керування сценою, лоток і масштаб лежать поверх неї.
export function MapBoard({ view, moves, tokenScale, onTokenScaleChange, heroNames, cutoutOutline, partyPortraits, mapImageUrl, stageTop, combat, isCombatOverMap, onFullscreen, isFullscreen, turn }: MapBoardProps) {
  const boardRef = useRef<HTMLDivElement>(null);
  const [aspect, setAspect] = useState<number | null>(null);
  const [isBroken, setIsBroken] = useState(false);
  const { tool, setTool, ruler, setRuler, area: areaStore, skippedKeys, setSkippedKeys, replacedAreaId } = useSharedBoard();
  const [isFogPreview, setIsFogPreview] = useState(false);
  const targeting = useMapTargetingStore((state) => (state.targeting?.sessionId === view.id ? state.targeting : null));
  const canEditScene = view.myRole === "GM" && !view.isArchived;
  const scene = useSceneTools(view);
  const gridDraft = useGridDraft(view);
  const grid = gridDraft.grid;
  const frame: MapFrame | null = aspect && grid ? { aspect, grid } : null;
  const boardWidth = useElementWidth(boardRef);
  const isQuarterTurned = () => Boolean(turn?.isTurned) && window.matchMedia("(orientation: portrait)").matches;
  const toShare = (point: Point) => {
    const rect = boardRef.current?.getBoundingClientRect();
    return rect ? findMapShareInRect(point, rect, isQuarterTurned()) : null;
  };
  const rulerGesture = useRulerGesture({ drawn: ruler, draw: setRuler, toShare, frame, findHeight: (at) => (frame ? findBoardHeight(at, [...visibleHeroes, ...creatures.placed], objects, frame) : 0) });
  const fogTool = useFogTool(toShare, frame, aspect, (change) => void scene.changeFog(change));
  const fog = findShownFog(scene.fog, fogTool.stroke);
  const history = useMapHistory(view.viewedSceneId);
  const gridTool = useGridTool(toShare, aspect, grid, gridDraft.changeGrid);
  const area = useAreaTool(areaStore, toShare, frame, scene.saveArea);
  const drawings = useMapDrawings(view, toShare, aspect, frame, () => drawingEditing.dropChoice());
  const [isEditingWalls, isEditingTerrain, isEditingObjects] = [tool === "walls" && canEditScene, tool === "terrain" && canEditScene, tool === "objects" && canEditScene];
  const walls = useMapWalls({ view, toShare, frame, aspect, isEditing: isEditingWalls, snapOpening: (from, to) => terrain.snapOpening(from, to) });
  const terrain = useBoardTerrain({ view, toShare, frame, aspect, isEditing: isEditingTerrain, openings: walls.shown, placeOpenings: walls.placeOpenings });
  const gesture = tool === "walls" ? walls.gesture : tool === "terrain" ? terrain.editor.gesture : tool === "ruler" ? rulerGesture : tool === "draw" ? drawings.gesture : tool === "text" ? drawings.textGesture : tool === "fog" ? fogTool.gesture : tool === "grid" ? gridTool.gesture : tool === "area" ? area.gesture : null;

  const panelSlot = useToolPanelSlot(isFullscreen, () => { cancelMapTargeting(); changeTool(null); });
  const selection = useTokenSelection(!targeting && tool !== "area", tool === null ? null : () => changeTool(null), panelSlot !== null);
  const { group, moveTokenGroup, tokenSelection, findGrouping } = useBoardGroup({ view, toShare, selection, isEditingObjects, findObjects: () => objects, findDrawings: () => drawingEditing, findTokens: () => [...visibleHeroes, ...creatures.placed] });
  const clearChoices = () => { group.clear(); selection.select(null); objects.choose(null); drawingEditing.choose(null); lights.choose(null); };
  const openTappedArea = (point: Point) => {
    if (isEditingWalls && walls.mode === "edit") return walls.chooseAt(point);
    if (isEditingTerrain) return terrain.editor.tap(point);
    if (placement.isAiming) return placement.placeAt(toShare(point));
    clearChoices();
    if (targeting) return;
    const at = toShare(point);
    const hit = frame && at ? [...scene.areas].reverse().find((candidate) => isPointInArea(at, candidate, frame)) : undefined;
    if (hit) {
      area.open(hit, canEditScene || (!view.isArchived && hit.userId === view.myUserId));
      setTool("area");
    } else if ((tool === null || isEditingObjects) && drawingEditing.chooseAt(at, () => canEditScene && tool === null && objects.chooseTapped(boardRef.current, point))) {
      if (canEditScene) setTool("objects");
    } else if (area.draft && !area.draft.canEdit) area.close();
  };
  const pingHeldPoint = (point: Point) => {
    const at = toShare(point);
    if (at && !view.isArchived && at.x >= 0 && at.x <= 1 && at.y >= 0 && at.y <= 1) pingMap(view, at);
  };
  const maxZoom = grid ? Math.min(12, Math.max(5, grid.columns / 6)) : 5;
  const viewport = useMapViewport({ boardRef, isTurned: isQuarterTurned, maxZoom, gesture, boxGesture: canEditScene && ((tool === null && !targeting) || isEditingObjects) ? group.boxGesture : null, onTap: openTappedArea, onToolTap: tool === "walls" || tool === "terrain" || tool === "area" ? null : (point) => selection.pick(findTappedTokenKey(boardRef.current, point)), onHold: pingHeldPoint });

  const findDropPosition = (point: Point, reach = 0) => findMapDropPosition(point, boardRef.current, viewport.viewportRef.current, isQuarterTurned, reach);
  const atmosphere = useSceneAtmosphere(view);
  const [isWeatherShown, changeWeatherShown] = useWeatherShown(view.id);
  const floors = useMapFloors({ view, aspect, gridColumns: grid?.columns ?? null, findViewCentre: () => findViewCentre() });
  const isEditingLights = tool === "light" && canEditScene;
  const lights = useMapLights({ view, isEditing: isEditingLights, findDropPosition: (point) => findDropPosition(point, OFF_MAP_REACH), findViewCentre: () => findViewCentre() });
  const tokenLights = useTokenLights(view);
  const wallSight = useWallSight([...walls.shown, ...terrain.lines], aspect);
  const characterView = useCharacterView({ view, scope: boardRef, findSelected: () => heroes.selected, findPosition: moves.findPosition, onStart: () => selection.select(null) });
  const seesAsPlayer = view.myRole !== "GM" || (isFogPreview && tool === "fog") || characterView.hero !== null;
  const hidesForMe = fog !== null && seesAsPlayer;
  const { isMoveGridOutsideCombat } = useRollPreferences(view.houseRules);
  const isOnGrid = view.viewedSceneId === view.combat?.sceneId || isMoveGridOutsideCombat;
  const activeArea = tool === "area" ? (area.draft?.placement ?? null) : null;
  const layout: TokenLayout = {
    cellPx: grid && boardWidth ? boardWidth / grid.columns : null,
    scale: tokenScale, zoom: viewport.zoom, frame, floors, boardPx: boardWidth, elevations: useTokenElevations(view, grid),
    isSnappedToGrid: isOnGrid,
    hasLight: lights.lighting === "off" ? undefined : (target) => hasLight(tokenLights.findLight(target)),
    isHidden: (position) => hidesForMe && isPointHidden(position, fog, aspect ?? 1),
    isHighlighted: (position, cells) => Boolean(frame && activeArea && isTokenInArea(position, cells, activeArea, frame)),
    isCutoutOutlined: cutoutOutline.isOn,
    findFreeSpot: () => findFreeCellNear(findViewCentre(), [...heroes.placed, ...creatures.placed].map((token) => token.position), frame),
  };
  const tokenReach = canEditScene ? OFF_MAP_REACH : 0;
  const heroes = useHeroTokens({ view, moves, layout, nameMode: heroNames.mode, selection: tokenSelection, group, findDropPosition: (point) => findDropPosition(point, tokenReach), isTurned: isQuarterTurned, blocksMove: view.myRole !== "GM" && lights.lighting !== "off" ? wallSight.blocksMove : null });
  const { sight, shadowScene, fading: fadingSight, eyes } = usePartySight({ view, heroes, moves, lights, tokenLights, frame, aspect, walls: wallSight, viewerHeroId: characterView.hero?.heroId ?? null });
  const sightHidesForMe = sight !== null && seesAsPlayer;
  const creatureLayout: TokenLayout = {
    ...layout, shadowScene,
    isHidden: (position, cells) => layout.isHidden(position, cells) || (sightHidesForMe && !isTokenSeen(position, cells, sight, frame)),
    revealClassName: sightHidesForMe ? "map-sight-reveal" : undefined,
  };
  const creatures = useMapCreatureTokens({ view, layout: creatureLayout, selection: tokenSelection, group, findDropPosition: (point) => findDropPosition(point, tokenReach), isTurned: isQuarterTurned, hasSidePanel: panelSlot !== null });
  const placement = useHeroPlacement({ view, frame, aspect, findTokens: () => [...heroes.placed, ...creatures.placed], findLanding: floors.findLanding });
  const hiddenHeroKeys = findHiddenPreviewHeroes({ viewer: characterView.hero, members: heroes.heroes, moves, layout: creatureLayout });
  const visibleHeroes = hiddenHeroKeys.size ? heroes.placed.filter((hero) => !hiddenHeroKeys.has(hero.key)) : heroes.placed;
  const objects = useMapObjects({ view, shownFloor: floors.shown, editing: isEditingObjects ? "all" : tool === "floors" && canEditScene ? "shownFloor" : null, gridColumns: grid?.columns ?? null, findDropPosition: (point) => findDropPosition(point, OFF_MAP_REACH), findViewCentre: () => findViewCentre(), group });
  const selectedToken = heroes.selected ?? creatures.selected;
  const drawingEditing = useDrawingEditing({ view, store: drawings.store, aspect, toShare, isEditingAll: isEditingObjects, isEditingText: tool === "text", isActive: isEditingObjects ? !objects.chosen : (tool === null || tool === "text") && !selectedToken, group, onChoose: () => objects.choose(null) });
  useMapCombat({ view, heroes: visibleHeroes, creatures: creatures.placed, canPick: canEditScene && tool === null, canOpenActions: canEditScene && !tool && !targeting, selected: selection.key, group: group.findMembers(), openActions: (key) => { group.clear(); selection.select(key, "sheet"); }, centerOn: viewport.centerOn });
  const clipboard = useMapClipboard({ view, canEdit: canEditScene, scope: boardRef, toShare, objects, lights, drawings: drawingEditing, token: selectedToken, group });
  const changeTool = (next: MapTool | null) => {
    if (next !== "area") area.close();
    if (cast) cancelAreaCast();
    if (tool === "ruler") setRuler(null); else if (tool === "grid") gridDraft.dropDraft();
    setIsFogPreview(false); clearChoices();
    walls.reset(); terrain.editor.reset(); drawings.reset(); placement.setChoice(null);
    if (next !== null && next !== tool) captureGameEvent("game_map_tool_opened", { tool: next });
    setTool(next);
  };
  const findViewCentre = () => {
    const rect = viewport.viewportRef.current?.getBoundingClientRect();
    const at = rect?.width ? toShare({ clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }) : null;
    return at ? clampShare(at) : { x: 0.5, y: 0.5 };
  };
  const startArea = (start: AreaStart, earlier?: AreaPlacement) => {
    const myHero = view.members.find((member) => member.userId === view.myUserId && member.persId !== null);
    const heroAt = myHero ? moves.findPosition(myHero) : null;
    const origin = earlier?.origin ?? (start.shape !== "circle" && heroAt ? heroAt : findViewCentre());
    area.setDraft({ id: null, canEdit: true, placement: { ...start, origin: frame ? snapToHalfCell(origin, frame) : origin, angle: earlier?.angle ?? 0 } });
  };
  /// Гравець часто ставить зону інструментом ще до касту: каст бере її місце, а не скидає в центр.
  const findMyEarlierArea = (start: AreaStart): { id: number | null; placement: AreaPlacement } | null => {
    const isSameArea = (placement: AreaPlacement) => placement.shape === start.shape && placement.sizeFeet === start.sizeFeet;
    if (area.draft && isSameArea(area.draft.placement)) return area.draft;
    const saved = [...scene.areas].reverse().find((candidate) => candidate.userId === view.myUserId && isSameArea(candidate));
    return saved ? { id: saved.id, placement: saved } : null;
  };
  const removeArea = (areaId: number | null) => {
    void scene.removeAreas(areaId);
    if (areaId === null || areaId === area.draft?.id) area.close();
  };

  const castState = useAreaCastStore((state) => state.cast);
  const isDiceTrayOpen = useDiceUIStore((state) => state.isOpen);
  const cast = castState?.isPlaced && castState.sessionId === view.id && tool === "area" && area.draft?.id === null ? castState : null;
  const [hasFrame, hasImage] = [frame !== null, aspect !== null];
  useEffect(() => (hasImage ? registerReadyMapBoard(view.id, hasFrame) : undefined), [hasImage, hasFrame, view.id]);
  useEffect(() => (hasImage && view.viewedSceneId ? markOpenMapScene(view.viewedSceneId) : undefined), [hasImage, view.viewedSceneId]);
  useEffect(() => {
    const placed = hasFrame && castState && !castState.isPlaced ? placeAreaCast(view.id) : null;
    if (!placed) return;
    setSkippedKeys([]);
    changeTool("area");
    const start = { shape: placed.area.shape, sizeFeet: placed.area.sizeFeet, label: placed.area.name };
    const earlier = findMyEarlierArea(start);
    replacedAreaId.current = earlier?.id ?? null;
    startArea(start, earlier?.placement);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- зону ставить лише новий каст, а не кожен рендер мапи
  }, [castState, hasFrame, view.id]);
  useSummonCastTool(view.id, tool, changeTool);
  const isTargeting = targeting !== null;
  useEffect(() => {
    if (isTargeting) changeTool(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- інструмент закриває лише початок вибору цілі
  }, [isTargeting]);

  const anyGhost = heroes.ghost ?? creatures.ghost;
  const drag = heroes.drag ?? creatures.drag;
  const move = frame && drag?.from && drag.to ? { from: drag.from, to: drag.to, sizeCells: drag.cells } : null;
  const tokensInArea = [...visibleHeroes, ...creatures.placed].filter((token) => layout.isHighlighted(token.position, token.cells));
  const castSave = cast ? findPressedTargetSave(cast.roll) : undefined;
  const castTokens = tokensInArea.filter((token) => !skippedKeys.includes(token.key));
  const castTargets = { creatureIds: castTokens.flatMap((token) => (token.creatureId === undefined ? [] : [token.creatureId])), persIds: castTokens.flatMap((token) => (token.persId === undefined ? [] : [token.persId])) };
  const toggleCastTarget = (key: string) => setSkippedKeys((keys) => (keys.includes(key) ? keys.filter((skipped) => skipped !== key) : [...keys, key]));
  const castSpell = () => {
    if (!cast) return;
    /// Поки зону ставили, кінець концентрації міг уже прибрати давню зону.
    if (scene.areas.some((saved) => saved.id === replacedAreaId.current)) void scene.removeAreas(replacedAreaId.current);
    replacedAreaId.current = null;
    void area.share();
    castOnArea(cast, castTargets, area.draft?.placement);
    setTool(null);
    area.close();
  };
  const isShiftingGrid = tool === "grid" && gridTool.mode === "shift";
  const areTokensBlocked = (gesture !== null && !isShiftingGrid) || placement.isAiming;
  const leaveGridOnToken = isShiftingGrid ? () => changeTool(null) : undefined;
  const canTurn = turn && (turn.isTurned || (aspect ?? 0) > 1) ? turn : null;
  const areaLooks: Array<{ key: string | number; area: AreaPlacement; look: AreaLook }> = scene.areas.filter((saved) => saved.id !== area.draft?.id || tool !== "area").map((saved) => ({ key: saved.id, area: saved, look: "saved" }));
  if (tool === "area" && area.draft) areaLooks.push({ key: "active", area: area.draft.placement, look: area.draft.id === null ? "draft" : "selected" });

  const groupTurning = useGroupTurning({ view, group, objects: isEditingObjects ? objects : null, drawings: drawingEditing, aspect: aspect ?? 1, findLook: (key) => heroes.findGroupLook(key) ?? creatures.findGroupLook(key) });
  const grouping = groupTurning.members.length > 1 ? findGrouping() : null;
  const groupPanel = groupTurning.members.length > 1 ? <MapGroupActions view={view} group={group} objects={isEditingObjects ? objects : null} drawings={drawingEditing} turning={groupTurning} moveTokenGroup={moveTokenGroup} removeCreature={creatures.remove} onCopy={clipboard.duplicateChosen} grouping={grouping} /> : null;
  const drawingPanel = drawingEditing.chosen ? <ChosenDrawingPanel key={drawingEditing.chosen.id} drawing={drawingEditing.chosen} editing={drawingEditing} isGm={view.myRole === "GM"} history={history} /> : null;
  const panel =
    tool === "ruler" ? <RulerPanel frame={frame} ruler={ruler} isGm={canEditScene} onClose={() => changeTool(null)} />
    : tool === "area" ? (
      <AreaPanel
        sessionId={view.id}
        hasGrid={frame !== null}
        isGm={canEditScene}
        draft={area.draft}
        targets={tokensInArea}
        savedCount={scene.areas.length}
        onStart={startArea}
        onChange={(placement) => area.change(placement, true)}
        onShare={() => void area.share()}
        onRemove={removeArea}
        onDone={() => changeTool(null)}
        onClose={() => changeTool(null)}
        cast={castSave || cast?.show ? { save: castSave ? describeTargetSave(castSave) : null, skippedKeys, onToggle: toggleCastTarget, onCast: castSpell } : undefined}
      />
    )
    : isEditingWalls ? <WallsPanel walls={walls} history={history} onClose={() => changeTool(null)} />
    : isEditingTerrain ? <TerrainPanel terrain={terrain.editor} history={history} onClose={() => changeTool(null)} />
    : isEditingLights ? <LightPanel view={view} lights={lights} hasGrid={frame !== null} characterView={characterView} history={history} onClose={() => changeTool(null)} />
    : isEditingObjects ? (groupPanel ?? drawingPanel ?? <ObjectsPanel objects={objects} history={history} onClose={() => changeTool(null)} />)
    : tool === "draw" ? <DrawPanel drawings={drawings} isGm={view.myRole === "GM"} history={history} onClose={() => changeTool(null)} />
    : tool === "text" ? (drawingPanel ?? <TextPanel drawings={drawings} isGm={view.myRole === "GM"} history={history} onClose={() => changeTool(null)} />)
    : tool === "fog" ? <FogPanel fog={scene.fog} tool={fogTool} history={history} onChange={(change) => void scene.changeFog(change)} isPreview={isFogPreview} onPreviewChange={setIsFogPreview} onClose={() => changeTool(null)} />
    : tool === "floors" && canEditScene ? <FloorsPanel floors={floors} objects={objects} history={history} onClose={() => changeTool(null)} />
    : tool === "atmosphere" && canEditScene ? <AtmospherePanel view={view} onClose={() => changeTool(null)} />
    : tool === "summon" ? <SummonPanel sessionId={view.id} findPosition={findViewCentre} onClose={() => changeTool(null)} />
    : tool === "place" && canEditScene ? <HeroPlacementPanel view={view} placement={placement} creatures={creatures.tray} findViewCentre={findViewCentre} onClose={() => changeTool(null)} />
    : tool === "sounds" && canEditScene ? <SoundsPanel view={view} onClose={() => changeTool(null)} />
    : tool === "grid" ? <GridPanel grid={grid} aspect={aspect} isSaving={gridDraft.isSaving} onChange={gridDraft.changeGrid} tool={gridTool} onClose={() => changeTool(null)} />
    : tool === "view" ? <ViewPanel hasGrid={grid !== null} tokenScale={tokenScale} onTokenScaleChange={onTokenScaleChange} heroNames={heroNames} creatureNames={creatures.names} cutoutOutline={cutoutOutline} partyPortraits={partyPortraits} weather={atmosphere.weather === "none" ? null : { isOn: isWeatherShown, onChange: changeWeatherShown }} waterMotion={terrain.waterMotion} onClose={() => changeTool(null)} />
    : groupPanel ? groupPanel
    : selectedToken ? <SelectedTokenPanel token={selectedToken} selection={selection} isSide={panelSlot !== null} scope={boardRef} lights={<><TokenElevationRow key={selectedToken.key} target={selectedToken.lightTarget} elevations={layout.elevations} grid={grid} />{lights.lighting !== "off" ? <TokenLightRows target={selectedToken.lightTarget} tokenLights={tokenLights} characterView={canEditScene ? characterView : null} /> : null}</>} />
    : (drawingPanel ?? creatures.sidePanel);
  const shownPanel = targeting ? <MapTargetingPanel view={view} targeting={targeting} /> : panel;
  const localPanel = panelSlot ? null : shownPanel;

  const isFocused = Boolean((panel && !panelSlot) || targeting || isDiceTrayOpen);
  const isTaskShown = isTargeting || castState?.sessionId === view.id;
  /// Без картинки мапи портретам нема на чому лежати; увімкнений інструмент стискає їх, щоб не закривали місце, де малюють.
  const isPortraitRowOverMap = isCombatOverMap && !isBroken;
  const portraitRow = (
    <CompactCombatContext.Provider value={isFocused || (isPortraitRowOverMap && (isToolWorkingOnMap(tool) || isTaskShown))}>
      <OpenCreatureCardContext.Provider value={creatures.openStatblock}>{combat}</OpenCreatureCardContext.Provider>
    </CompactCombatContext.Provider>
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col [container-type:inline-size]">
      <div className={MAP_BOARD_LAYOUT.root}>
        {combat && !isPortraitRowOverMap ? <div className={MAP_BOARD_LAYOUT.combat}>{portraitRow}</div> : null}
        {localPanel ? (
          <div className={MAP_BOARD_LAYOUT.side}>
            <div data-map-statblock-scroll className={cn(MAP_BOARD_LAYOUT.panel, "shrink-0")}>{localPanel}</div>
          </div>
        ) : null}
        {shownPanel && panelSlot ? createPortal(shownPanel, panelSlot) : null}
        {isBroken ? (
          <p role="alert" className={cn(MAP_BOARD_LAYOUT.stage, "m-2 rounded-xl border border-rose-400/30 bg-rose-500/10 p-4 text-sm text-rose-100")}>Не вдалося показати мапу. Оновіть сторінку або попросіть майстра завантажити її ще раз.</p>
        ) : (
          <div className={MAP_BOARD_LAYOUT.stage}>
            <div
              ref={viewport.viewportRef}
              className={cn("absolute inset-0 isolate grid touch-none select-none [-webkit-touch-callout:none] items-center justify-items-center overflow-hidden bg-slate-950/40 [container-type:size] [@container(min-width:40rem)]:rounded-xl", !viewport.isFitted && gesture === null && "cursor-grab active:cursor-grabbing")}
              {...viewport.bindViewport}
            >
              <div
                ref={boardRef}
                data-map-board
                className={cn("relative mx-auto select-none rounded-xl", !aspect && "bg-white/5", anyGhost && "ring-2", anyGhost && (anyGhost.isOverTarget ? "ring-arcane-300" : "ring-white/20"))}
                style={{ aspectRatio: aspect ?? 4 / 3, width: `min(100%, calc(100cqh * ${aspect ?? 4 / 3}))`, transformOrigin: "0 0" }}
              >
                <MapGround src={mapImageUrl} aspect={aspect} fog={hidesForMe ? fog : null} sight={sightHidesForMe ? sight : null} terrain={terrain} onAspect={setAspect} onBroken={() => setIsBroken(true)} />
                {aspect ? (
                  <>
                    {isEditingTerrain ? <MapTerrainDraft terrain={terrain.editor} aspect={aspect} cellUnits={terrain.cellUnits} /> : null}
                    {frame && (frame.grid.isVisible || tool === "grid") ? <MapGridLayer frame={frame} /> : null}
                    {frame && areaLooks.length ? <MapAreasLayer frame={frame} areas={areaLooks} /> : null}
                    {shadowScene && !isEditingTerrain ? <MapBuildingShadows scene={shadowScene} /> : null}
                    {objects.shown.length ? <MapObjectsLayer objects={objects} shadowScene={shadowScene} isGrouped={(id) => group.isGrouped(`object-${id}`)} /> : null}
                    <MapDrawingsLayer drawings={drawings.preview ? [...drawingEditing.shown, drawings.preview] : drawingEditing.shown} aspect={aspect} isClipped={view.myRole !== "GM"} />
                    <MapDrawingEditingLayer editing={drawingEditing} aspect={aspect} isGrouped={(id) => group.isGrouped(`drawing-${id}`)} />
                    {isEditingTerrain ? null : <MapTint atmosphere={atmosphere} />}
                    <ZoneEffectsLayer key={`zones-${view.viewedSceneId}`} areas={scene.areas} members={view.members} heroes={visibleHeroes} aspect={aspect} columns={grid?.columns ?? null} plainTokenPx={TOKEN_SIZE_PX * tokenScale} boardRef={boardRef} viewportRef={viewport.viewportRef} toShare={toShare} />
          <CastEffectsLayer key={view.viewedSceneId} view={view} aspect={aspect} columns={grid?.columns ?? null} plainTokenPx={TOKEN_SIZE_PX * tokenScale} tokens={[...visibleHeroes, ...creatures.placed.filter(({ position, cells }) => !creatureLayout.isHidden(position, cells))]} boardRef={boardRef} viewportRef={viewport.viewportRef} toShare={toShare} />
                    {fog && !hidesForMe && !isEditingTerrain ? <MapFogLayer fog={fog} aspect={aspect} isVeil /> : null}
                    {sight && !sightHidesForMe && !isEditingTerrain ? <MapSight sight={sight} fading={fadingSight} isVeil darkvisionLook={lights.darkvisionLook} /> : null}
                    {isEditingWalls ? <MapWallsLayer walls={walls} terrainLines={terrain.lines} aspect={aspect} /> : null}
                    {isEditingTerrain ? <MapTerrainEditor terrain={terrain.editor} aspect={aspect} /> : null}
                  </>
                ) : null}
                <div onPointerDownCapture={leaveGridOnToken} style={buildGroupShiftStyle(group, drag)} className={cn("pointer-events-none absolute inset-0", areTokensBlocked && "[&>*]:!pointer-events-none")}>{creatures.mapTokens}</div>
                {aspect && fog && hidesForMe ? <MapFogLayer fog={fog} aspect={aspect} isVeil={false} className="z-20" /> : null}
                {sight && sightHidesForMe ? <MapSight sight={sight} fading={fadingSight} isVeil={false} darkvisionLook={lights.darkvisionLook} /> : null}
                {aspect && !isEditingWalls && !view.isArchived ? <MapOpeningButtons walls={walls} isGm={canEditScene} isActive={gesture === null} isSeen={(at) => !layout.isHidden(at, 1) && !(sightHidesForMe && findPointSight(at, sight) === "hidden")} aspect={aspect} /> : null}
                {sightHidesForMe && !eyes.length ? <p className="pointer-events-none absolute inset-x-4 top-1/2 z-20 -translate-y-1/2 text-center text-sm text-slate-300">{characterView.hero ? `${characterView.hero.persName ?? characterView.hero.name} не на мапі` : view.myRole === "GM" ? "На сцені немає героїв — гравцям нічого не видно. Поставте їх інструментом «Розмістити»." : "Поставте героя на мапу, щоб бачити"}</p> : null}
                <div onPointerDownCapture={leaveGridOnToken} style={buildGroupShiftStyle(group, drag)} className={cn("pointer-events-none absolute inset-0", areTokensBlocked && "[&>*]:!pointer-events-none")}>{heroes.renderMapTokens((member) => hiddenHeroKeys.has(`hero-${member.heroId}`), shadowScene)}</div>
                {groupPanel && shownPanel === groupPanel && !buildGroupShiftStyle(group, drag) ? <MapGroupFrame turning={groupTurning} onDeselect={group.clear} /> : null}
                {targeting ? <MapTargetPicks tokens={[...visibleHeroes, ...creatures.placed]} targeting={targeting} /> : null}
                {aspect && isEditingLights ? <MapLightMarkers lights={lights} frame={frame} aspect={aspect} /> : null}
                {aspect ? <MapMeasureLayer frame={frame} aspect={aspect} move={isOnGrid ? move : null} rect={tool === "walls" ? walls.rect : tool === "fog" ? fogTool.rect : tool === "grid" ? gridTool.rect : group.rect} /> : null}
                {frame ? <MapRulers view={view} frame={frame} mine={tool === "ruler" ? ruler : null} /> : null}
                {move && frame && (isOnGrid || drag?.isBlocked) ? <MapLabel at={move.to} liftPx={(drag?.ghostPx ?? 0) / 2}>{drag?.isBlocked ? "Стіна" : terrain.describeMove(move.from, move.to, frame, creatureLayout.isHidden(move.to, 1))}</MapLabel> : null}
                {frame && tool === "area" && area.draft ? <AreaControls draft={area.draft} frame={frame} area={area} /> : null}
                <MapPings view={view} />
              </div>
            </div>
            {isWeatherShown ? <MapWeather atmosphere={atmosphere} mapRef={boardRef} /> : null}
            <div className={cn("pointer-events-none absolute bottom-2 right-2 z-[60] flex flex-col items-end gap-2 [&>*]:pointer-events-auto", isFullscreen ? "top-14" : "top-2")}>
              {targeting || cast ? null : <MapToolRow tool={tool} onToolChange={changeTool} canEditScene={canEditScene} canDraw={!view.isArchived} characterView={view.myRole === "GM" ? characterView : null} waitingCount={creatures.waitingCount + heroes.waitingCount} />}
              <MapZoomControls zoom={viewport.zoom} minZoom={viewport.minZoom} maxZoom={maxZoom} isFitted={viewport.isFitted} onZoomIn={viewport.zoomIn} onZoomOut={viewport.zoomOut} onFit={viewport.fit} turn={canTurn} history={history} onFullscreen={onFullscreen} />
            </div>
            {/* Поверх мапи, але не всередині неї: тут працюють звичайні дотики й прокрутка, а не жести мапи. */}
            <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-start gap-2 p-2 pr-16 [&>*]:pointer-events-auto [@container(min-width:40rem)]:pr-[5.5rem]">
              <CharacterViewChip characterView={characterView} />{isTaskShown || tool ? null : <>{stageTop}<MapFloorSwitch floors={floors} canEdit={canEditScene} />{view.ambience.length ? <SoundUnlockButton /> : null}</>}
              <MapTaskHint view={view} className="max-w-full bg-slate-950/90 shadow-xl shadow-black/50 [@container(min-width:40rem)]:hidden" />
              {combat && isPortraitRowOverMap ? <div className="!pointer-events-none min-w-0 grow basis-[22rem]">{portraitRow}</div> : null}
            </div>
            {canEditScene || tool === "draw" ? null : <WaitingHeroTray>{heroes.myWaitingToken}</WaitingHeroTray>}
          </div>
        )}
      </div>
      <MapHints isGm={canEditScene} isArchived={view.isArchived} tool={tool} isGroup={groupPanel !== null} grouping={grouping} token={selectedToken} tab={selection.tab} isSide={panelSlot !== null} isFullscreen={isFullscreen} />
      {heroes.overlay}
      {creatures.overlay}
    </div>
  );
}
