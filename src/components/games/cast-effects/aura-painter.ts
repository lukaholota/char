import type { SustainedLook } from "@/rules/world3d/spells/sustained-looks";

const DASH_METERS = [0.9, 0.5];
const SPIRIT_METERS = 0.55;

/// Аура на пласкій мапі: коло свого кольору з краєм, що пливе, і духами, що кружляють усередині.
export function paintAura(ctx: CanvasRenderingContext2D, x: number, z: number, radius: number, { palette, spirits }: SustainedLook, ms: number): void {
  const glow = ctx.createRadialGradient(x, z, 0, x, z, radius);
  glow.addColorStop(0, `${palette.body}00`);
  glow.addColorStop(0.6, `${palette.body}1f`);
  glow.addColorStop(1, `${palette.body}66`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, z, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = palette.edge;
  ctx.lineWidth = 0.14;
  ctx.setLineDash(DASH_METERS);
  ctx.lineDashOffset = -ms / 900;
  ctx.stroke();
  ctx.setLineDash([]);
  for (let index = 0; index < spirits; index++) paintSpirit(ctx, x, z, radius * (0.62 + 0.14 * Math.sin(ms / 700 + index * 2)), ms / 2400 + (index * Math.PI * 2) / spirits, palette);
}

function paintSpirit(ctx: CanvasRenderingContext2D, x: number, z: number, orbit: number, angle: number, { core, body, edge }: SustainedLook["palette"]): void {
  ctx.strokeStyle = `${edge}99`;
  ctx.lineWidth = SPIRIT_METERS * 0.5;
  ctx.beginPath();
  ctx.arc(x, z, orbit, angle - 0.5, angle);
  ctx.stroke();
  const left = x + Math.cos(angle) * orbit, top = z + Math.sin(angle) * orbit;
  const light = ctx.createRadialGradient(left, top, 0, left, top, SPIRIT_METERS);
  light.addColorStop(0, core);
  light.addColorStop(0.45, body);
  light.addColorStop(1, `${body}00`);
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.arc(left, top, SPIRIT_METERS, 0, Math.PI * 2);
  ctx.fill();
}
