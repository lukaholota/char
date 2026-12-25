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
