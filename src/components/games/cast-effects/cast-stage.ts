import { buildCastShow, measure, type CastShow, type ShownToken, type Spot } from "@/rules/cast-show";
import type { TokenPosition } from "@/rules/game-map";
import { findBeat, isFollowUp, type Beat, type BeatTarget } from "@/rules/world3d/combat/beats";
import { chooseSteps } from "@/rules/world3d/spells/find-presentation";
import type { GameRollEventView } from "@/server/db/game-roll-events";
import type { GameSessionView } from "@/server/db/game-sessions";
import type { PlacedToken } from "../MapTokenSlot";
import { findAttacker } from "./find-attacker";
import type { CastSounds } from "../world3d/sound/flat-cast-sounds";
import { paintCalmShow } from "./paint-calm";
import { PAINT_LAYERS, type Painting } from "./painting";
import { readTokenFace } from "./read-token-face";
import { createStageCanvases, findSeenPart, measureMetersWide, type StageHosts } from "./stage-canvases";
import { paintShow } from "./step-painters";

/// Мапа такою, якою її зараз бачить глядач: `tokens` — лише ті фігури, які йому видно.
export interface StageScene {
  view: GameSessionView; aspect: number; columns: number | null; plainTokenPx: number; tokens: readonly PlacedToken[];
  board: HTMLElement; viewport: HTMLElement; toShare: (point: { clientX: number; clientY: number }) => TokenPosition | null;
}
interface Rehearsed { painting: Painting; ms: number }
interface Playing { seq: number; startedAt: number; endsAt: number; metersWide: number; paintings: Painting[]; ahead: Rehearsed[]; carrier: ShownToken | null; shift: Spot }
/// Крок крізь простір: друга половина чекає, поки фігуру переставлять.
interface Arrival { seq: number; show: CastShow; from: ShownToken; metersWide: number; until: number }

const FOLLOW_UP_MS = 90_000;
const ARRIVAL_WAIT_MS = 15_000;
const CARRY_EASE = 0.2;
const WARM_UP_MS = 2;
const REHEARSED_MS = [0, 60, 130, 220, 340, 480, 650, 850, 1100, 1400];

const isMediaOn = (query: string) => window.matchMedia(query).matches;

/// Грає закляття поверх мапи. Поки грати нічого, не працює жоден кадр і не існує жодне полотно.
export function openCastStage(hosts: StageHosts, readScene: () => StageScene | null, sounds: CastSounds | null) {
  const canvases = createStageCanvases(hosts);
  let rehearsal: CanvasRenderingContext2D | null = null;
  let playing: Playing[] = [], arrivals: Arrival[] = [], frame = 0;

  /// Поки триває замах, майбутні спрайти ліпляться потроху на сторонньому полотні: інакше все влучання будувалося б за один кадр.
  const warmUp = (now: number) => {
    const until = performance.now() + WARM_UP_MS;
    for (const show of playing) {
      show.ahead = show.ahead.filter(({ painting, ms }) => painting.startsAt + ms > now - show.startedAt);
      rehearsal ??= show.ahead.length ? document.createElement("canvas").getContext("2d") : null;
      while (rehearsal && show.ahead.length && performance.now() < until) {
        const { painting, ms } = show.ahead.shift()!;
        paintOnce({ ctx: rehearsal, setMeters: () => {} }, show, painting, show.startedAt + painting.startsAt + ms);
      }
    }
  };

  const start = (show: CastShow, metersWide: number) => {
    const isCalm = isMediaOn("(prefers-reduced-motion: reduce)");
    const paintings = isCalm ? paintCalmShow(show) : paintShow(show);
    if (!paintings.length) return;
    sounds?.play(show, metersWide);
    const startedAt = performance.now();
    playing.push({ seq: show.seed, startedAt, endsAt: startedAt + Math.max(...paintings.map((painting) => painting.startsAt + painting.lasts)), metersWide, paintings, ahead: planRehearsal(paintings), carrier: show.isCarried ? show.source : null, shift: { x: 0, y: 0 } });
    if (!frame) frame = requestAnimationFrame(draw);
  };

  const draw = (now: number) => {
    playing = playing.filter(({ endsAt }) => now < endsAt);
    const scene = readScene();
    if (!playing.length || !scene) {
      [playing, frame] = [[], 0];
      return canvases.clear();
    }
    playing.forEach((show) => carryShow(show, scene));
    const seen = findSeenPart(scene.board, scene.viewport, scene.toShare);
    for (const layer of PAINT_LAYERS) {
      const due = playing.flatMap((show) => show.paintings.filter((painting) => painting.layer === layer && isDue(painting, now - show.startedAt)).map((painting) => ({ show, painting })));
      const canvas = seen && due.length ? canvases.open(layer, seen, scene.aspect) : null;
      if (!canvas) canvases.drop(layer);
      else due.forEach(({ show, painting }) => paintOnce(canvas, show, painting, now));
    }
    warmUp(now);
    frame = requestAnimationFrame(draw);
  };

  return {
    /// `events` — журнал кімнати: з нього видно, чи це шкода вже показаної атаки й хто щойно бив.
    play: (event: GameRollEventView, events: readonly GameRollEventView[]) => {
      const scene = readScene(), beat = findBeat(event);
      if (!scene || !beat?.cue?.spell) return;
      const strike = findLastStrike(event, events);
      if (strike && isSameCast(strike.beat, beat)) return;
      const map = measureMap(scene), attacker = findAttacker(event, scene.view, (key) => map.findToken(key) !== null);
      const show = buildCastShow(beat, {
        ruleset: beat.cue.ruleset ?? attacker?.ruleset ?? "RULES_2014", source: attacker && map.findToken(attacker.key),
        threat: strike && map.findToken(findAttacker(strike.event, scene.view, (key) => map.findToken(key) !== null)?.key ?? null),
        findToken: (key) => map.findToken(findTargetKey(key, scene)), toMeters: map.toMeters, figures: map.figures,
      });
      if (!show) return;
      const steps = chooseSteps(show.presentation, isMediaOn("(pointer: coarse)"), false), isStep = show.presentation.recipe === "step" && !show.field && show.source !== null;
      const shown = { ...show, presentation: { ...show.presentation, steps } };
      if (!isStep) return start(shown, map.metersWide);
      start(keepSteps(shown, false), map.metersWide);
      arrivals.push({ seq: beat.seq, show: shown, from: show.source!, metersWide: map.metersWide, until: performance.now() + ARRIVAL_WAIT_MS });
    },
    cancel: (seq: number) => {
      sounds?.cancel(seq);
      playing = playing.filter((show) => show.seq !== seq);
      arrivals = arrivals.filter((arrival) => arrival.seq !== seq);
    },
    /// Фігури переставлено: хто крокував крізь простір, той розквітає на новому місці.
    noticeMoves: () => {
      const scene = readScene();
      if (!arrivals.length || !scene) return;
      const map = measureMap(scene), now = performance.now();
      arrivals = arrivals.filter(({ show, from, metersWide, until }) => {
        const token = now < until ? map.findToken(from.key) : null;
        if (!token || measure(token, from) <= from.radius) return now < until;
        start(startNow({ ...keepSteps(show, true), source: token, aim: { x: token.x, y: token.y } }), metersWide);
        return false;
      });
    },
    close: () => {
      cancelAnimationFrame(frame);
      [playing, arrivals, frame] = [[], [], 0];
      canvases.clear();
    },
  };
}

export type CastStage = ReturnType<typeof openCastStage>;

const planRehearsal = (paintings: readonly Painting[]): Rehearsed[] => paintings.flatMap((painting) => (painting.startsAt ? REHEARSED_MS.filter((ms) => ms < painting.lasts).map((ms) => ({ painting, ms })) : [])).sort((one, two) => one.painting.startsAt + one.ms - two.painting.startsAt - two.ms);

const isDue = ({ startsAt, lasts }: Painting, ms: number) => ms >= startsAt && ms < startsAt + lasts;

function paintOnce({ ctx, setMeters }: { ctx: CanvasRenderingContext2D; setMeters: (metersWide: number) => void }, { metersWide, shift, startedAt }: Playing, { paint, startsAt }: Painting, now: number): void {
  ctx.save();
  setMeters(metersWide);
  ctx.translate(shift.x, shift.y);
  ctx.lineCap = ctx.lineJoin = "round";
  paint(ctx, now - startedAt - startsAt);
  ctx.restore();
}

/// Аура йде за своїм заклиначем, плавно, як і його фігура.
function carryShow(show: Playing, scene: StageScene): void {
  const token = show.carrier && measureMap(scene).findToken(show.carrier.key);
  if (!token || !show.carrier) return;
  show.shift = { x: show.shift.x + (token.x - show.carrier.x - show.shift.x) * CARRY_EASE, y: show.shift.y + (token.y - show.carrier.y - show.shift.y) * CARRY_EASE };
}

function measureMap(scene: StageScene) {
  const { board, aspect, columns, plainTokenPx, tokens } = scene, { width, height } = board.getBoundingClientRect(), boardPx = Math.sqrt(width * height * aspect);
  const metersWide = measureMetersWide(columns, boardPx, plainTokenPx);
  const toMeters = ({ x, y }: TokenPosition): Spot => ({ x: x * metersWide, y: y * metersWide / aspect });
  const figures = tokens.map((token): ShownToken => ({ key: token.key, ...toMeters(token.position), radius: token.screenPx / 2 * metersWide / boardPx, findFace: () => readTokenFace(scene, token) }));
  /// Ключі світу («hero:7») і мапи («hero-7») різняться лише рискою.
  const findToken = (key: string | null): ShownToken | null => (key === null ? null : figures.find((figure) => figure.key === key.replace(":", "-")) ?? null);
  return { metersWide, toMeters, findToken, figures };
}

function findTargetKey(key: BeatTarget["key"], { tokens }: StageScene): string | null {
  return tokens.find((token) => ("persId" in key ? token.persId === key.persId : token.creatureId === key.creatureId))?.key ?? null;
}

function findLastStrike(event: GameRollEventView, events: readonly GameRollEventView[]): { beat: Beat; event: GameRollEventView } | null {
  for (const past of events.toReversed()) {
    if (past.seq >= event.seq) continue;
    if (Date.parse(event.createdAt) - Date.parse(past.createdAt) > FOLLOW_UP_MS) return null;
    const beat = findBeat(past);
    if (beat && beat.kind !== "cast") return { beat, event: past };
  }
  return null;
}

const isSameCast = (previous: Beat, beat: Beat) => isFollowUp(previous, beat) && previous.cue?.spell === beat.cue?.spell;

/// Кроки прибуття стоять у точці `center`; усе інше належить місцю, звідки пішли.
const keepSteps = (show: CastShow, isArrival: boolean): CastShow => {
  const isHere = (item: object) => ("place" in item && item.place === "center") === isArrival;
  return { ...show, presentation: { ...show.presentation, steps: show.presentation.steps.filter(isHere), sounds: show.presentation.sounds.filter(isHere) } };
};

/// Замах уже відбувся: прибуття починається з самого влучання.
function startNow(show: CastShow): CastShow {
  const { impact } = show.schedule;
  return { ...show, presentation: { ...show.presentation, windupMs: 0 }, schedule: { ...show.schedule, impact: 0, flightAt: 0, end: show.schedule.end - impact } };
}
