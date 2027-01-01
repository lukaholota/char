import type { Spot } from "@/rules/cast-show";
import type { PropMatter } from "@/rules/world3d/spells/prop-forms";
import { buildRamp, mixColors, smooth } from "./effect-brushes";
import { widenThin } from "./painting";
import { dot, findSolid, type Point, type SolidFace, type SolidForm, type SolidRole } from "./solid-shapes";

/// Мапу бачать згори й трохи з півдня: висота речі підіймає її до верху екрана.
export const LIFT = 0.62;
const TO_EYE = findUnit([0, 1, LIFT]);
/// Світло падає згори ліворуч, як і на решті мапи; тінь лягає праворуч униз.
const TO_LIGHT = findUnit([-0.62, 0.7, 0.32]);
const HALF_WAY = findUnit([TO_EYE[0] + TO_LIGHT[0], TO_EYE[1] + TO_LIGHT[1], TO_EYE[2] + TO_LIGHT[2]]);
const SHADOW_SLOPE = { x: 0.42, y: 0.3 };
const TONES = 48;

export interface SolidStyle { form: SolidForm; matter: PropMatter; tint: string; trim: string; core: string }
/// Середина речі на мапі, її висота над землею в метрах і висота місця, над яким вона показана. isBuried — що нижче землі, того не видно.
export interface SolidPose extends Spot { height: number; datum: number; yaw: number; pitch: number; roll: number; size: readonly [number, number, number]; alpha: number; broken: number; isBuried?: boolean }

/// dim — найтемніша тінь, gloss — сила блиску, sharp — його різкість, rim — світло від краю замість світла згори.
const MATTERS: Record<PropMatter, { dim: number; gloss: number; sharp: number; rim: number; alpha: number }> = {
  metal: { dim: 0.12, gloss: 0.85, sharp: 14, rim: 0.12, alpha: 1 }, wood: { dim: 0.22, gloss: 0.08, sharp: 6, rim: 0, alpha: 1 }, stone: { dim: 0.16, gloss: 0.05, sharp: 4, rim: 0, alpha: 1 },
  glass: { dim: 0.3, gloss: 0.9, sharp: 22, rim: 0.35, alpha: 0.62 }, bone: { dim: 0.3, gloss: 0.2, sharp: 8, rim: 0, alpha: 1 }, paper: { dim: 0.42, gloss: 0, sharp: 1, rim: 0, alpha: 1 },
  cloth: { dim: 0.26, gloss: 0, sharp: 1, rim: 0.05, alpha: 1 }, light: { dim: 0.45, gloss: 0.3, sharp: 5, rim: 0.4, alpha: 0.82 }, shadow: { dim: 0.1, gloss: 0.5, sharp: 9, rim: 0.62, alpha: 0.92 },
  snow: { dim: 0.46, gloss: 0.08, sharp: 3, rim: 0.08, alpha: 1 }, ghost: { dim: 0.45, gloss: 0.5, sharp: 10, rim: 0.7, alpha: 0.6 },
};
const ROLE_COLORS: Record<SolidRole, (style: SolidStyle) => string> = {
  main: ({ tint }) => tint, trim: ({ tint, trim }) => (trim === tint ? mixColors(trim, "#ffffff", 0.45) : trim), heart: ({ core }) => core, grip: ({ tint }) => mixColors(tint, "#2a1a10", 0.72), pane: ({ core }) => mixColors(core, "#10131c", 0.55),
};

const ramps = new Map<string, readonly string[]>();
function findTones(color: string, isShadow: boolean): readonly string[] {
  const key = `${color}${isShadow}`, known = ramps.get(key);
  if (known) return known;
  const colors = isShadow ? [mixColors(color, "#050308", 0.72), mixColors(color, "#050308", 0.35), color, mixColors(color, "#ffffff", 0.68)] : [mixColors(color, "#0a0810", 0.78), mixColors(color, "#0a0810", 0.34), color, mixColors(color, "#ffffff", 0.45), mixColors(color, "#ffffff", 0.92)];
  const ramp = buildRamp(colors), tones = Array.from({ length: TONES }, (_, tone) => { const at = Math.round(tone / (TONES - 1) * 255) * 3; return `rgb(${ramp[at]},${ramp[at + 1]},${ramp[at + 2]})`; });
  if (ramps.size > 80) ramps.clear();
  ramps.set(key, tones);
  return tones;
}

let shade: HTMLCanvasElement | null = null;

/// Багато брил кидають одну спільну тінь, а не стос темніших. Кожна ложиться непрозорою на окреме полотно, а те — раз на мапу:
/// спільний контур із сотень брил заливався десятки мілісекунд.
export function castSharedShadow(ctx: CanvasRenderingContext2D, things: readonly { style: SolidStyle; pose: SolidPose }[], alpha: number): void {
  const shadows = things.map(({ style, pose }) => projectFaces(findMesh(ctx, style, pose), style, pose).map(({ ground }) => ground));
  const spots = shadows.flat(2);
  if (!spots.length || alpha <= 0) return;
  shade ??= document.createElement("canvas");
  const own = shade.getContext("2d"), box = own && ctx.canvas?.width ? findPixelBox(ctx, spots) : null;
  if (box && (box.width <= 0 || box.height <= 0)) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = "#000000";
  if (!own || !box) {
    ctx.beginPath();
    shadows.flat().forEach((face) => traceFace(ctx, face));
    ctx.fill();
  } else {
    shade.width = box.width;
    shade.height = box.height;
    own.setTransform(box.matrix.a, box.matrix.b, box.matrix.c, box.matrix.d, box.matrix.e - box.left, box.matrix.f - box.top);
    own.fillStyle = "#000000";
    for (const faces of shadows) {
      own.beginPath();
      faces.forEach((face) => traceFace(own, face));
      own.fill();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(shade, box.left, box.top);
  }
  ctx.restore();
}

/// Прямокутник полотна в пікселях, який накривають ці точки мапи.
function findPixelBox(ctx: CanvasRenderingContext2D, spots: readonly Spot[]) {
  const matrix = ctx.getTransform(), { a, b, c, d, e, f } = matrix;
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y } of spots) {
    const across = a * x + c * y + e, down = b * x + d * y + f;
    [left, top, right, bottom] = [Math.min(left, across), Math.min(top, down), Math.max(right, across), Math.max(bottom, down)];
  }
  [left, top, right, bottom] = [Math.max(0, Math.floor(left) - 1), Math.max(0, Math.floor(top) - 1), Math.min(ctx.canvas.width, Math.ceil(right) + 1), Math.min(ctx.canvas.height, Math.ceil(bottom) + 1)];
  return { matrix, left, top, width: right - left, height: bottom - top };
}

interface Drawn { flat: Spot[]; ground: Spot[]; depth: number; color: string }

/// Малює справжню обʼємну річ на пласкому полотні: грані повернуті, освітлені й кидають тінь на землю.
export function drawSolid(ctx: CanvasRenderingContext2D, style: SolidStyle, pose: SolidPose, hasShadow = true): void {
  const matter = MATTERS[style.matter], alpha = pose.alpha * matter.alpha * smooth(1, 0.45, pose.broken);
  if (alpha <= 0.01 || pose.size[0] <= 0) return;
  const faces = projectFaces(findMesh(ctx, style, pose), style, pose);
  ctx.save();
  ctx.lineJoin = "round";
  const base = ctx.globalAlpha;
  if (hasShadow) {
    ctx.globalAlpha = base * 0.3 * alpha;
    ctx.fillStyle = "#000000";
    ctx.beginPath();
    faces.forEach(({ ground }) => traceFace(ctx, ground));
    ctx.fill();
  }
  ctx.globalAlpha = base * alpha * 0.75;
  /// Темна річ на темній мапі тримається світлим краєм.
  ctx.strokeStyle = style.matter === "shadow" ? mixColors(style.tint, "#ffffff", 0.72) : mixColors(style.tint, "#050308", 0.86);
  ctx.lineWidth = widenThin(ctx, 0.03, 2.2);
  ctx.beginPath();
  faces.forEach(({ flat }) => traceFace(ctx, flat));
  ctx.stroke();
  ctx.globalAlpha = base * alpha;
  /// Підкладка середнього тону ховає шви між гранями: обводити кожну грань удвічі дорожче.
  if (faces.length) ctx.fillStyle = faces[faces.length >> 1].color;
  ctx.fill();
  for (const { flat, color } of faces) {
    ctx.fillStyle = color;
    ctx.beginPath();
    traceFace(ctx, flat);
    ctx.fill();
  }
  ctx.restore();
}

const SMALL_PX = 72;

/// Дрібній на екрані речі вистачає вдвічі рідшої сітки.
function findMesh(ctx: CanvasRenderingContext2D, { form }: SolidStyle, { size }: SolidPose): readonly SolidFace[] {
  const { a, b } = ctx.getTransform();
  return findSolid(form, Math.max(...size) * Math.hypot(a, b) < SMALL_PX);
}

function projectFaces(solid: readonly SolidFace[], style: SolidStyle, pose: SolidPose): Drawn[] {
  const spin = turnBy(pose), matter = MATTERS[style.matter], isShadow = style.matter === "shadow", faces: Drawn[] = [];
  const tones = { main: findTones(ROLE_COLORS.main(style), isShadow), trim: findTones(ROLE_COLORS.trim(style), isShadow), heart: findTones(ROLE_COLORS.heart(style), false), grip: findTones(ROLE_COLORS.grip(style), isShadow), pane: findTones(ROLE_COLORS.pane(style), isShadow) };
  for (const { spots, middle, normal, role, isSheet } of solid) {
    const [nx, ny, nz] = spin([normal[0] / pose.size[0], normal[1] / pose.size[1], normal[2] / pose.size[2]]), long = Math.hypot(nx, ny, nz) || 1, away: Point = [nx / long, ny / long, nz / long], facing = dot(away, TO_EYE);
    if (facing <= 0 && !isSheet && !pose.broken) continue;
    const side = facing < 0 ? -1 : 1, lit = Math.max(0, side * dot(away, TO_LIGHT)), shine = Math.max(0, side * dot(away, HALF_WAY)) ** matter.sharp * matter.gloss, edge = (1 - Math.abs(facing)) ** 2 * matter.rim;
    const tone = Math.min(1, matter.dim + lit * (isShadow ? 0.52 : 0.55) + shine + edge + (role === "heart" ? 0.35 : 0)), toss = pose.broken ? tossFace(middle, pose, spin) : null;
    const placed = spots.map((spot) => {
      const [x, y, z] = spin([spot[0] * pose.size[0], spot[1] * pose.size[1], spot[2] * pose.size[2]]);
      return toss ? [x + toss[0], Math.max(-pose.height, y + toss[1]), z + toss[2]] as const : [x, pose.isBuried ? Math.max(-pose.height, y) : y, z] as const;
    });
    faces.push({
      flat: placed.map(([x, y, z]) => ({ x: pose.x + x, y: pose.y + z - (y + pose.height - pose.datum) * LIFT })),
      ground: placed.map(([x, y, z]) => ({ x: pose.x + x + (y + pose.height) * SHADOW_SLOPE.x, y: pose.y + z + (y + pose.height) * SHADOW_SLOPE.y })),
      depth: placed.reduce((sum, spot) => sum + dot(spot, TO_EYE), 0) / placed.length, color: tones[role][Math.round(tone * (TONES - 1))],
    });
  }
  return faces.sort((left, right) => left.depth - right.depth);
}

/// Річ колеться на шматки, а не на трикутники: сусідні грані летять разом і падають на землю.
const PIECE = 0.24;
function tossFace(middle: Point, { size, broken }: SolidPose, spin: (spot: Point) => Point): Point {
  const cell = middle.map((value) => Math.floor(value / PIECE)), seed = cell[0] * 13.7 + cell[1] * 7.3 + cell[2] * 3.1, far = Math.max(...size) * 1.5 * (1 - (1 - broken) ** 2);
  const roll = (at: number) => { const found = Math.sin(seed * 91.7 + at * 47.3) * 9631.7; return found - Math.floor(found) - 0.5; };
  const [x, y, z] = spin(cell.map((value) => (value + 0.5) * PIECE) as unknown as Point);
  return [(x * 1.3 + roll(1) * 0.7) * far, (y * 0.6 + 0.35 + roll(2) * 0.4) * far - broken * broken * 1.9, (z * 1.3 + roll(3) * 0.7) * far];
}

/// Поворот YXZ, той самий, що й у 3D.
function turnBy({ yaw, pitch, roll }: SolidPose): (spot: Point) => Point {
  const [cy, sy, cx, sx, cz, sz] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
  return ([x, y, z]) => {
    const [x1, y1] = [x * cz - y * sz, x * sz + y * cz], [y2, z2] = [y1 * cx - z * sx, y1 * sx + z * cx];
    return [x1 * cy + z2 * sy, y2, z2 * cy - x1 * sy];
  };
}

/// Усі грані обходять в один бік, щоб спільний контур не мав дірок.
function traceFace(ctx: CanvasRenderingContext2D, face: readonly Spot[]): void {
  const area = face.reduce((sum, from, index) => { const to = face[(index + 1) % face.length]; return sum + from.x * to.y - from.y * to.x; }, 0), start = area < 0 ? face.length - 1 : 0, way = area < 0 ? -1 : 1;
  ctx.moveTo(face[start].x, face[start].y);
  for (let step = 1; step < face.length; step++) ctx.lineTo(face[start + step * way].x, face[start + step * way].y);
  ctx.closePath();
}

function findUnit([x, y, z]: Point): Point {
  const long = Math.hypot(x, y, z);
  return [x / long, y / long, z / long];
}
