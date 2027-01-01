import { METERS_PER_FOOT, type Spot } from "@/rules/cast-show";
import type { SceneAreaView } from "@/rules/game-areas";
import type { TokenPosition } from "@/rules/game-map";
import { chooseSteps } from "@/rules/world3d/spells/find-presentation";
import { findSustainedLook } from "@/rules/world3d/spells/sustained-looks";
import { buildZoneShows } from "@/rules/zone-show";
import type { LastingAura } from "@/server/db/game-sessions";
import { MAP_VIEW_CHANGE_EVENT } from "../map-viewport-paint";
import { paintAura } from "./aura-painter";
import { PAINT_LAYERS, type Painting } from "./painting";
import { createStageCanvases, findSeenPart, measureMetersWide, type StageHosts } from "./stage-canvases";
import { paintShow } from "./step-painters";

export type SceneAura = LastingAura & { position: TokenPosition };
export interface ZoneScene {
  areas: readonly SceneAreaView[]; auras: readonly SceneAura[]; aspect: number; columns: number | null; plainTokenPx: number;
  board: HTMLElement; viewport: HTMLElement; toShare: (point: { clientX: number; clientY: number }) => TokenPosition | null;
}
interface Part { painting: Painting; isRecurring: boolean; swellsFrom: Spot | null }
interface Standing { look: string; startedAt: number; parts: Part[] }

const FRAME_MS = 1000 / 16;
const MOVING_FRAME_MS = 110;
const MOVING_MS = 250;
/// Для тих, хто вимкнув рух, зона стоїть одним кадром із середини своєї дії.
const STILL_MS = 8000;
/// Туман і полумʼя мʼякі: подвійна щільність пікселів лише гріла б телефон щокадру.
const SHARPEST = 1;

const isMediaOn = (query: string) => window.matchMedia(query).matches;

/// Зони заклять і аури, що лишаються на пласкій мапі, поки стоїть їхній шаблон чи триває стан героя.
export function openZoneStage(hosts: StageHosts, readScene: () => ZoneScene | null) {
  const canvases = createStageCanvases(hosts, SHARPEST);
  const standing = new Map<number, Standing>();
  let frame = 0, drawnAt = 0, movedAt = -MOVING_MS;

  const draw = (now: number) => {
    const scene = readScene(), areas = scene?.areas.filter((area) => area.zone) ?? [], auras = scene?.auras ?? [];
    if (!scene || (!areas.length && !auras.length)) {
      frame = 0;
      standing.clear();
      return canvases.clear();
    }
    frame = requestAnimationFrame(draw);
    if (now - drawnAt < (now - movedAt < MOVING_MS ? MOVING_FRAME_MS : FRAME_MS)) return;
    drawnAt = now;
    const seen = findSeenPart(scene.board, scene.viewport, scene.toShare);
    if (!seen) return canvases.clear();
    const metersWide = measureMetersWide(scene.columns, seen.boardPx, scene.plainTokenPx);
    const zones = areas.map((area) => layZone(area, metersWide, scene.aspect, now));
    forgetRemoved(areas);
    const isCalm = isMediaOn("(prefers-reduced-motion: reduce)");
    for (const layer of PAINT_LAYERS) {
      const due = zones.flatMap((zone) => zone.parts.filter(({ painting }) => painting.layer === layer).map((part) => ({ ...part, ms: isCalm ? STILL_MS : now - zone.startedAt })));
      const glowing = layer === "ground" ? auras : [];
      const canvas = due.length || glowing.length ? canvases.open(layer, seen, scene.aspect) : null;
      if (!canvas) canvases.drop(layer);
      else {
        glowing.forEach((aura) => paintStandingAura(canvas, metersWide, scene.aspect, aura, isCalm ? STILL_MS : now));
        due.forEach((part) => paintPart(canvas, metersWide, part));
      }
    }
  };

  const layZone = (area: SceneAreaView, metersWide: number, aspect: number, now: number): Standing => {
    const look = [area.shape, area.sizeFeet, area.angle, area.origin.x, area.origin.y, area.zone!.spell, Math.round(metersWide), aspect].join();
    const before = standing.get(area.id);
    if (before?.look === look) return before;
    const origin: Spot = { x: area.origin.x * metersWide, y: area.origin.y * metersWide / aspect };
    const zone = { look, startedAt: before?.startedAt ?? now, parts: paintZone(area, origin) };
    standing.set(area.id, zone);
    return zone;
  };

  const forgetRemoved = (areas: readonly SceneAreaView[]) => {
    for (const id of standing.keys()) if (!areas.some((area) => area.id === id)) standing.delete(id);
  };

  const noticeViewChange = () => {
    movedAt = performance.now();
  };
  window.addEventListener(MAP_VIEW_CHANGE_EVENT, noticeViewChange);

  return {
    sync: () => {
      if (!frame) frame = requestAnimationFrame(draw);
    },
    close: () => {
      window.removeEventListener(MAP_VIEW_CHANGE_EVENT, noticeViewChange);
      cancelAnimationFrame(frame);
      frame = 0;
      canvases.clear();
    },
  };
}

export type ZoneStage = ReturnType<typeof openZoneStage>;

function paintZone(area: SceneAreaView, origin: Spot): Part[] {
  const isCoarse = isMediaOn("(pointer: coarse)"), seed = (area.id * 7919) % 100003 || 1;
  return buildZoneShows(area.zone!, area, origin, seed).flatMap(({ show, isRecurring }) => {
    const steps = chooseSteps(show.presentation, isCoarse, false);
    const swellsFrom = show.isWall ? null : show.aim;
    return paintShow({ ...show, presentation: { ...show.presentation, steps } }).map((painting) => ({ painting, isRecurring, swellsFrom }));
  });
}

function paintStandingAura({ ctx, setMeters }: { ctx: CanvasRenderingContext2D; setMeters: (metersWide: number) => void }, metersWide: number, aspect: number, { position, ruleset, spell, choice }: SceneAura, ms: number): void {
  const look = findSustainedLook(ruleset, spell, choice);
  if (!look) return;
  const { shape, sizeFeet } = look.form;
  ctx.save();
  setMeters(metersWide);
  ctx.lineCap = "round";
  paintAura(ctx, position.x * metersWide, position.y * metersWide / aspect, (shape === "cube" ? sizeFeet / 2 : sizeFeet) * METERS_PER_FOOT, look, ms);
  ctx.restore();
}

/// Повторюваний крок іде двома копіями врозбіг: поки одна гасне, друга вже на ходу.
function paintPart({ ctx, setMeters }: { ctx: CanvasRenderingContext2D; setMeters: (metersWide: number) => void }, metersWide: number, { painting: { paint, startsAt, lasts }, isRecurring, swellsFrom, ms }: Part & { ms: number }): void {
  for (const shift of isRecurring ? [0, lasts / 2] : [0]) {
    const since = isRecurring ? (ms + shift) % lasts : ms - startsAt;
    if (since < 0) continue;
    ctx.save();
    setMeters(metersWide);
    if (swellsFrom) swell(ctx, swellsFrom, ms);
    ctx.lineCap = ctx.lineJoin = "round";
    paint(ctx, since);
    ctx.restore();
  }
}

/// Лози, павутина й знаки самі нерухомі: зона ледь дихає, щоб читалась як жива.
function swell(ctx: CanvasRenderingContext2D, { x, y }: Spot, ms: number): void {
  const scale = 1 + 0.02 * Math.sin(ms / 900);
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.translate(-x, -y);
}
