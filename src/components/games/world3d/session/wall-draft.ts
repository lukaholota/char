import type { Ruleset } from "@/rules/types";
import { buildWallVolume, clampWallPoint, findPointsLimit, isWallAllowed, type WallForm } from "@/rules/world3d/spells/wall-forms";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import type { SpellVolume } from "@/rules/world3d/volumes";
import { findWallLengthMm, findWallSide, type WallSide } from "@/rules/world3d/wall-volume";

const STUB_MM = toMm(5);
export type ActiveSide = "far" | "near";

/// Стіна, яку ставлять точками. Незакріплена точка ходить за курсором чи стрілками; без неї показано рівно те, що буде накладено.
export class WallDraft {
  form: WallForm;
  points: Vec3Mm[] = [];
  /// Палить бік, протилежний заклиначеві, доки людина не обере інакше.
  activeSide: ActiveSide = "far";

  constructor(private readonly ruleset: Ruleset, private readonly spell: string, readonly forms: readonly WallForm[], private cursor: Vec3Mm | null, private readonly isOneSided = false, private readonly casterAt: Vec3Mm | null = null) {
    this.form = forms[0];
  }

  hover(point: Vec3Mm) {
    if (!this.isReady()) this.cursor = point;
  }

  shift(deltaX: number, deltaZ: number, land: (point: Vec3Mm) => Vec3Mm) {
    if (!this.cursor && this.points.length >= findPointsLimit(this.form)) this.cursor = this.points.pop() ?? null;
    const from = this.cursor ?? this.points.at(-1);
    if (from) this.cursor = this.clamp(land([from[0] + deltaX, from[1], from[2] + deltaZ]));
  }

  pin(point: Vec3Mm | null = this.cursor) {
    if (!point) return;
    const kept = this.points.slice(0, findPointsLimit(this.form) - 1);
    const next = this.clamp(point, kept);
    this.points = next.join() === kept.at(-1)?.join() ? kept : [...kept, next];
    this.cursor = null;
  }

  unpin() {
    this.cursor = this.points.pop() ?? this.cursor;
  }

  pickForm(key: string) {
    this.form = this.forms.find((form) => form.key === key) ?? this.form;
    this.points = this.points.slice(0, 1);
    if (this.points.length) this.cursor = null;
  }

  build(): SpellVolume {
    const volume = this.buildBase();
    return this.isOneSided ? { ...volume, side: this.findSide(volume, this.activeSide) } : volume;
  }

  listSides(): { key: ActiveSide; name: string }[] {
    if (!this.isOneSided) return [];
    const base = this.buildBase();
    return (["far", "near"] as const).map((key) => ({ key, name: this.form.bend ? (this.findSide(base, key) === 1 ? "Назовні" : "Усередину") : key === "far" ? "Від заклинача" : "До заклинача" }));
  }

  private findSide(volume: SpellVolume, side: ActiveSide): WallSide {
    const near = findWallSide(volume, this.casterAt ?? volume.origin);
    return side === "near" ? near : near === 1 ? -1 : 1;
  }

  private buildBase(): SpellVolume {
    const line = this.cursor ? [...this.points, this.clamp(this.cursor)] : this.points;
    const [first] = line;
    if (this.form.bend) return buildWallVolume(this.form, [line[line.length - 1]]);
    return buildWallVolume(this.form, line.length > 1 ? line : [first, [first[0] + STUB_MM, first[1], first[2]]]);
  }

  isReady() {
    return !this.cursor && this.points.length >= (this.form.bend ? 1 : 2) && isWallAllowed(this.ruleset, this.spell, this.build());
  }

  /// Кільце й купол мають сталий розмір, тож лишку в них немає.
  findLeftMm(): number | null {
    if (this.form.bend) return null;
    const length = this.points.length + (this.cursor ? 1 : 0) > 1 ? findWallLengthMm(this.build()) : 0;
    return Math.max(0, toMm(this.form.sizeFeet) - length);
  }

  private clamp = (point: Vec3Mm, placed: readonly Vec3Mm[] = this.points) => (this.form.bend ? point : clampWallPoint(this.form, placed, point));
}
