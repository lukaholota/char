import type { Stand } from "../motion/foot-planter";
import type { ActName } from "../motion/hero-motion";
import type { Vector3 } from "three";
import type { ActPlayer } from "./creature-acts";

export type CreatureBearing = Stand & { lookAt: Vector3 | null; isAlert: boolean };

/// Рух однієї родини скелетів: пише пози в CreatureRig, а stand каже, де й куди повернута модель.
export interface BodyMotion {
  readonly acts: ActPlayer;
  readonly stand: Stand;
  /// Висота підлоги під лежачим: тіло об неї сплющується, а не пірнає. Немає — стоїть або лежить на схилі.
  readonly floor?: number;
  play(name: ActName, isInstant?: boolean): number;
  update(bearing: CreatureBearing, seconds: number): void;
  /// Збита з ніг, але притомна: припадає до землі й повзе. Немає — істота й так лежить на череві.
  setProne?(isProne: boolean, isInstant: boolean): void;
  /// Скільки лап стало на землю від минулого запиту. Немає — тіло без кроків: змія, слиз.
  takeFootfalls?(): number;
  /// Істоту перенесли: шлях, яким вона йшла, вже не має значення.
  forget(): void;
}
