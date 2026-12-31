import type { CastShow, ShownToken } from "@/rules/cast-show";
import { smooth } from "./effect-brushes";
import type { Painting, PaintLayer } from "./painting";

const PX = 64, OPENS_AFTER_MS = 260, OPENS_MS = 260, CLEARED = 0.66;
const REACH = 1.12;
const COVERING: readonly PaintLayer[] = ["air", "top"];

/// Мить удару ховає обличчя, далі ефект над фігурою стає прозорим: гравець мусить бачити, хто це. Зниклих не показуємо.
export function openPortraits(show: CastShow, covering: readonly Painting[]): Painting[] {
  const { steps } = show.presentation;
  if (steps.some((step) => step.kind === "react" && step.motion === "vanish")) return [];
  const isOnCaster = steps.some((step) => "place" in step && step.place === "source");
  const seen: (ShownToken & { impactAt: number })[] = [...show.marks, ...(show.source && isOnCaster ? [{ ...show.source, impactAt: show.schedule.impact }] : [])];
  return COVERING.flatMap((layer) => {
    const closesAt = Math.max(0, ...covering.filter((painting) => painting.layer === layer).map(({ startsAt, lasts }) => startsAt + lasts));
    return seen.map(({ x, y, radius, impactAt }) => ({ x, y, radius, startsAt: impactAt + OPENS_AFTER_MS })).filter(({ startsAt }) => startsAt < closesAt)
      .map(({ x, y, radius, startsAt }): Painting => ({ layer, startsAt, lasts: closesAt - startsAt, paint: (ctx, ms) => clearSpot(ctx, x, y, radius * REACH, CLEARED * smooth(0, OPENS_MS, ms)) }));
  });
}

function clearSpot(ctx: CanvasRenderingContext2D, x: number, y: number, reach: number, strength: number): void {
  ctx.save();
  ctx.globalAlpha *= strength;
  ctx.globalCompositeOperation = "destination-out";
  ctx.drawImage(findHole(), x - reach, y - reach, reach * 2, reach * 2);
  ctx.restore();
}

let hole: HTMLCanvasElement | null = null;
function findHole(): HTMLCanvasElement {
  if (hole) return hole;
  hole = document.createElement("canvas");
  hole.width = hole.height = PX;
  const ctx = hole.getContext("2d");
  if (!ctx) return hole;
  const fade = ctx.createRadialGradient(PX / 2, PX / 2, PX * 0.3, PX / 2, PX / 2, PX / 2);
  fade.addColorStop(0, "#000000");
  fade.addColorStop(1, "#00000000");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, PX, PX);
  return hole;
}
