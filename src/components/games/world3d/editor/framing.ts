import type { Outlook } from "../camera-rig";

type Screen = { width: number; height: number };
export type FreeArea = Screen & { left: number; top: number };
type View = Pick<Outlook, "yaw" | "pitch"> & { fov: number; screen: Screen; area: FreeArea };

/// Куди дивитися, щоб куля світу (метри) стала в просвіт між панелями, а не в середину полотна під ними.
export function fitBetweenPanels([x, y, z]: readonly [number, number, number], radius: number, { yaw, pitch, fov, screen, area }: View, limits = { least: 9, most: 70 }) {
  const spread = (2 * Math.tan((fov * Math.PI) / 360)) / screen.height;
  const wanted = (2 * radius) / Math.min(area.width, area.height) / spread + radius * Math.cos(pitch);
  const distance = Math.min(limits.most, Math.max(limits.least, wanted));
  const right = (area.left + area.width / 2 - screen.width / 2) * spread * distance;
  const back = ((area.top + area.height / 2 - screen.height / 2) * spread * distance) / Math.max(0.35, Math.sin(pitch));
  return { distance, target: [x - right * Math.cos(yaw) - back * Math.sin(yaw), y, z + right * Math.sin(yaw) - back * Math.cos(yaw)] as const };
}

type Spot = { x: number; y: number };
/// Стільки над стіною лишається вільним для її ручок.
const BAR_GAP = 26;

/// Смужка стає над стіною, інакше під нею; коли стіна на весь просвіт — біля того його краю, що далі від вказаної точки. Поза просвіт не виходить ніколи.
export function placeBar(outline: readonly Spot[], anchor: Spot | null, bar: Screen, area: FreeArea): Spot {
  const [right, bottom] = [area.left + area.width - bar.width, area.top + area.height - bar.height];
  const clamp = (value: number, least: number, most: number) => Math.max(least, Math.min(value, most));
  if (!anchor || !outline.length) return { x: area.left + (area.width - bar.width) / 2, y: Math.max(area.top, bottom) };
  const [top, low] = [Math.min(...outline.map(({ y }) => y)), Math.max(...outline.map(({ y }) => y))];
  const [above, below] = [top - BAR_GAP - bar.height, low + BAR_GAP];
  const y = above >= area.top ? above : below <= bottom ? below : anchor.y > area.top + area.height / 2 ? area.top : bottom;
  return { x: clamp(anchor.x - bar.width / 2, area.left, right), y: clamp(y, area.top, bottom) };
}
