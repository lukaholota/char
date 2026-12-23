import { FEET_PER_CELL } from "./game-grid";
import type { TokenPosition } from "./game-map";
import { findObjectShadow, type ObjectShadow, type ShadowScene } from "./object-shadow";

/// offset — наскільки тінь відірвалася від токена в повітрі, у частках його ширини.
export type TokenShadow = ObjectShadow & { offset: { x: number; y: number } };
type TokenCaster = { at: TokenPosition; widthShare: number; cells: number; elevationFeet: number };

const LONGEST_OFFSET_WIDTHS = 3;

/// Токен заввишки зі свою клітинку. Що вище він летить, то далі, мʼякша й блідіша тінь; токен у ямі чи під водою її не кидає.
export function findTokenShadow({ at, widthShare, cells, elevationFeet }: TokenCaster, scene: ShadowScene): TokenShadow | null {
  if (elevationFeet < 0) return null;
  const heightFeet = cells * FEET_PER_CELL;
  const shadow = findObjectShadow({ at, widthShare, heightFeet }, scene);
  if (!shadow) return null;
  const length = Math.hypot(shadow.x, shadow.y);
  const reach = Math.min(LONGEST_OFFSET_WIDTHS, (length * elevationFeet) / heightFeet);
  const softness = reach / LONGEST_OFFSET_WIDTHS;
  return { ...shadow, blur: shadow.blur + 0.1 * softness, opacity: shadow.opacity * (1 - 0.35 * softness), offset: { x: (shadow.x / length) * reach, y: (shadow.y / length) * reach } };
}
