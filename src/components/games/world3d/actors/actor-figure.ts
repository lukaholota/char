import type { Color, Group, Quaternion, Vector3 } from "three";
import type { CastPart } from "@/rules/world3d/spells/effect-steps";
import type { WorldActorView } from "@/rules/world3d/protocol";
import type { ActName } from "../motion/hero-motion";

export type FigureJoint = { spot: Vector3; turn: Quaternion };
export type FigureBearing = { spot: Vector3; yaw: number; speed: number; way?: WorldActorView["mode"]; stride?: number; lookAt: Vector3 | null; lookRadius?: number; camera: Vector3; cameraPitch: number };

/// Однакова поведінка для портретної фігурки й повної моделі: гра не знає, що саме стоїть на полі.
export interface ActorFigure {
  readonly root: Group;
  readonly height: number;
  update(bearing: FigureBearing, wind: Vector3, seconds: number): void;
  /// Секунди до дотику: ефект, звук і число шкоди чекають на нього.
  play(act: ActName): number;
  /// Ті самі секунди, ще до початку дії; немає — фігура їх наперед не знає.
  findContact?(act: ActName): number;
  /// Де у світі долоня, з якої вилітає стріла чи закляття; питати в мить дотику. null — тіла ще немає.
  findForwardHand?(part?: CastPart): Vector3 | null;
  /// Де у світі суглоб і як він повернутий від стійки «рівно»: на ньому тримаються накладки. null — тіла ще немає.
  findJoint?(bone: string): FigureJoint | null;
  /// Простягнути вільну руку долонею догори; діє, поки питають щокадру.
  offerPalm?(): void;
  setDown(isDown: boolean, isInstant: boolean): void;
  /// Збитий з ніг, але притомний: лежить на ліктях і повзе.
  setProne?(isProne: boolean, isInstant: boolean): void;
  /// У бою герой стає в стійку й дістає зброю, поза боєм стоїть вільно.
  setAlert(isAlert: boolean): void;
  /// Відблиск удару поверх власного кольору; чорний — згас.
  glow?(tint: Color): void;
  /// Скільки стоп стало на землю від минулого запиту; undefined — фігура цього не знає.
  takeFootfalls?(): number | undefined;
  jumpTo(): void;
  dispose(): void;
}
