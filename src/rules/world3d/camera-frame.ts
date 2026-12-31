import { CAMERA_DISTANCE, findZoomPitch } from "./camera-moves";

/// Кадр на істоту цілком. Розміри й відстані в метрах, кути в радіанах; free — частка полотна, не закрита панелями.
export type BodySize = { radius: number; height: number };
export type Lens = { fov: number; aspect: number; free: { width: number; height: number } };

/// Яку частку вільної висоти й ширини займає фігура.
const BODY_SHARE = { height: 0.42, width: 0.8 };
const LEAST_FREE = 0.25;
const COMFORT_DISTANCE = 15;
const FRAME_PITCH = { min: 0.3, max: 1.1 };
const LEAST_AIM = 0.3;

/// Погляд на середину тіла, а не на ступні.
export const findAimHeight = (height: number) => Math.max(LEAST_AIM, height / 2);

export function findBodyFrame(body: BodySize, look: { pitch: number; distance: number }, lens: Lens, isPitchKept = false): { pitch: number; distance: number } {
  const isPitchFine = isPitchKept || look.pitch >= FRAME_PITCH.min && look.pitch <= FRAME_PITCH.max;
  const frame = (pitch: number) => Math.max(findFitDistance(body, pitch, lens), Math.min(look.distance, COMFORT_DISTANCE));
  if (isPitchFine) return { pitch: look.pitch, distance: frame(look.pitch) };
  const pitch = findZoomPitch(frame(findZoomPitch(COMFORT_DISTANCE)));
  return { pitch, distance: frame(pitch) };
}

export function findFitDistance({ radius, height }: BodySize, pitch: number, { fov, aspect, free }: Lens): number {
  const view = 2 * Math.tan((fov * Math.PI) / 360);
  const tall = height * Math.cos(pitch) + 2 * radius * Math.sin(pitch);
  const byHeight = tall / (view * BODY_SHARE.height * Math.max(LEAST_FREE, free.height));
  const byWidth = (2 * radius) / (view * aspect * BODY_SHARE.width * Math.max(LEAST_FREE, free.width));
  return Math.max(byHeight, byWidth, CAMERA_DISTANCE.min);
}
