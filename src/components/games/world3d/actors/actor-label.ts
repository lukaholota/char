import { Vector3, type PerspectiveCamera } from "three";
import { LabelLayout } from "./label-layout";
import { FOLDED_SLOT, HIDDEN_SLOT, SHORT_SLOTS, type LabelPlace, type LabelSpot } from "./label-slots";
import { LabelSight, type SeenBody, type SeenLevel } from "./label-sight";
import { LabelWalls } from "./label-walls";
import type { WorldPerson } from "./people";
import type { WorldStage } from "../world-stage";

const BOX = "pointer-events-none absolute left-0 top-0 flex max-w-40 flex-col items-center gap-0.5 will-change-transform";
const NAME = "max-w-full truncate rounded-md bg-slate-950/75 px-1.5 py-0.5 text-xs leading-tight text-slate-100 ring-1 ring-white/10";
const LEVEL = "rounded-md bg-slate-950/75 px-1.5 text-xs leading-tight text-slate-300";
const TRACK = "h-1 w-12 overflow-hidden rounded-full bg-slate-950/80 ring-1 ring-black/40";
const TONES = { own: "text-amber-100", ally: "text-emerald-100", foe: "text-rose-100", neutral: "text-slate-100" } as const;

const LINE = "pointer-events-none absolute left-0 top-0 h-px w-px origin-left bg-slate-100/80 shadow-[0_0_2px_rgb(2_6_23)]";
const HEADROOM = 0.22;
/// Ступні й передній край кільця нижчі за точку, де фігура стоїть.
const TOES = 0.5;

const LEVEL_NOTES = { above: "вище", below: "нижче" } as const;

type Size = { width: number; height: number };
type LabelSize = Size & { shortWidth: number };
type Person = { key: string; spot: Vector3; radius: number; figure: { height: number }; person: Pick<WorldPerson, "creatureId"> };

/// Таблички одного світу. Щокадру кожна йде за своєю фігурою, коли всі вже стали на місця, а нове місце біля неї вибираємо рідше.
class LabelGroup {
  private static readonly groups = new WeakMap<HTMLElement, LabelGroup>();
  private readonly shown = new Map<ActorLabel, { spot: LabelSpot; body: SeenBody }>();
  private readonly labels = new Set<ActorLabel>();
  private walls: LabelWalls | null = null;
  private sight: LabelSight | null = null;
  private size: Size = { width: 0, height: 0 };
  private isAsked = false;
  private readonly layout = new LabelLayout(() => this.ask());

  constructor(private readonly overlay: HTMLElement) {}

  static of(overlay: HTMLElement): LabelGroup {
    const group = this.groups.get(overlay) ?? new LabelGroup(overlay);
    this.groups.set(overlay, group);
    return group;
  }

  join(label: ActorLabel) {
    this.labels.add(label);
    this.walls ??= new LabelWalls(this.overlay, this.ask);
  }

  leave(label: ActorLabel) {
    this.put(label, null);
    this.labels.delete(label);
    if (this.labels.size) return;
    this.walls?.dispose();
    this.walls = null;
    this.layout.stop();
  }

  look(stage: WorldStage | null) {
    this.sight?.dispose();
    this.sight = stage && new LabelSight(stage, () => [...this.shown.values()].map(({ body }) => body), this.ask);
    this.ask();
  }

  put(label: ActorLabel, shown: { spot: LabelSpot; body: SeenBody } | null, size = this.size) {
    this.size = size;
    if (shown) this.shown.set(label, shown);
    else this.shown.delete(label);
    this.ask();
  }

  private readonly ask = () => {
    if (this.isAsked) return;
    this.isAsked = true;
    queueMicrotask(this.arrange);
  };

  /// Закритого стіною чи поверхом не підписуємо, хіба що він вибраний, ходить або під прицілом: тоді табличка каже, де його шукати.
  private readonly arrange = () => {
    this.isAsked = false;
    this.sight?.noticeFrame();
    const spots = [...this.shown].flatMap(([label, { spot, body }]) => {
      const isCovered = this.sight?.isCovered(body) ?? false;
      if (isCovered && !spot.rank) return [];
      return [{ ...spot, hasHiddenFeet: this.sight?.hasHiddenFeet(body), ...label.dim(isCovered, isCovered ? this.sight!.findLevel(body) : null) }];
    });
    const places = this.layout.arrange(spots, { ...this.size, walls: this.walls?.rects ?? [] });
    for (const [label, { spot }] of this.shown) label.settle(places.get(spot.key) ?? { slot: HIDDEN_SLOT, x: spot.x, bottom: spot.y, line: null });
  };
}

/// Повертає, як перестати: полотно лишається, а світ на ньому змінюється.
export function watchLabelSight(overlay: HTMLElement, stage: WorldStage): () => void {
  LabelGroup.of(overlay).look(stage);
  return () => LabelGroup.of(overlay).look(null);
}

/// Імʼя над учасником: звичайний текст сайту поверх полотна, тож лишається чітким на будь-якій відстані.
export class ActorLabel {
  private readonly box = document.createElement("div");
  private readonly name = document.createElement("span");
  private readonly level = document.createElement("span");
  private readonly track = document.createElement("span");
  private readonly fill = document.createElement("span");
  private readonly line = document.createElement("div");
  private readonly top = new Vector3();
  private readonly foot = new Vector3();
  private readonly group: LabelGroup;
  private slot = 0;
  private isDim = false;
  private width = 0;
  private height = 0;
  private shortWidth = 0;
  private fullName = "";

  constructor(overlay: HTMLElement) {
    this.group = LabelGroup.of(overlay);
    this.box.className = BOX;
    this.track.className = TRACK;
    this.fill.className = "block h-full rounded-full bg-emerald-400";
    this.track.append(this.fill);
    this.level.className = LEVEL;
    this.level.style.display = "none";
    this.box.append(this.name, this.level, this.track);
    this.line.className = LINE;
    this.line.style.display = "none";
    /// Риски лежать під усіма табличками, інакше перекреслювали б чужі імена.
    overlay.prepend(this.line);
    overlay.append(this.box);
    this.group.join(this);
  }

  show({ name, tone, health, isDown }: WorldPerson, isTurn: boolean) {
    this.name.className = `${NAME} ${TONES[tone]} ${isTurn ? "ring-amber-200/70" : ""} ${isDown ? "line-through opacity-80" : ""}`;
    if (this.fullName !== name) {
      this.width = 0;
      this.fullName = name;
      this.writeName();
    }
    this.track.style.display = health ? "" : "none";
    if (!health) return;
    this.fill.style.width = `${Math.round(health.share * 100)}%`;
    this.fill.className = `block h-full rounded-full ${health.share > 0.5 ? "bg-emerald-400" : health.share > 0.25 ? "bg-amber-400" : "bg-rose-400"}`;
  }

  /// `rank` > 0 — вибраний, той, чий хід, або ціль: його табличка лишається повною.
  place({ key, spot, radius, figure, person }: Person, camera: PerspectiveCamera, size: Size, isVisible: boolean, rank: number) {
    this.top.set(spot.x, spot.y + figure.height + HEADROOM, spot.z).project(camera);
    this.foot.copy(spot).project(camera);
    const isShown = isVisible && this.top.z < 1 && Math.abs(this.top.x) < 1.1 && this.top.y > -1.1 && this.foot.y < 1.1;
    this.box.style.visibility = isShown ? "visible" : "hidden";
    if (!isShown) {
      this.line.style.display = "none";
      return this.group.put(this, null);
    }
    if (!this.width) this.measure();
    const [x, y] = [((this.top.x + 1) / 2) * size.width, ((1 - this.top.y) / 2) * size.height];
    const feet = ((1 - this.foot.y) / 2) * size.height;
    const distance = camera.position.distanceTo(spot);
    const perMetre = (camera.projectionMatrix.elements[5] * size.height) / 2 / distance;
    const halfWidth = radius * perMetre;
    const place = { key, x, y, width: this.width, shortWidth: this.shortWidth, height: this.height, distance, rank, isHero: person.creatureId === null, slot: this.slot, headY: y + HEADROOM * perMetre, body: { left: x - halfWidth, right: x + halfWidth, top: y, bottom: Math.max(feet + halfWidth * TOES, y) } };
    this.group.put(this, { spot: place, body: { key, spot, radius, height: figure.height } }, size);
  }

  dim(isCovered: boolean, level: SeenLevel): LabelSize {
    const note = level ? LEVEL_NOTES[level] : "";
    this.isDim = isCovered;
    if (this.level.textContent !== note) {
      this.level.textContent = note;
      this.level.style.display = note ? "" : "none";
      this.measure();
    }
    return { width: this.width, height: this.height, shortWidth: this.shortWidth };
  }

  settle({ slot, x, bottom, line }: LabelPlace) {
    if (this.slot !== slot) {
      this.slot = slot;
      this.writeName();
    }
    this.box.style.opacity = slot === HIDDEN_SLOT ? "0" : this.isDim ? "0.75" : "";
    this.box.style.transform = `translate(${x}px, ${bottom}px) translate(-50%, -100%)`;
    this.line.style.display = line ? "" : "none";
    if (!line) return;
    const [across, down] = [line.toX - line.x, line.toY - line.y];
    this.line.style.opacity = this.box.style.opacity;
    this.line.style.transform = `translate(${line.x}px, ${line.y}px) rotate(${Math.atan2(down, across)}rad) scaleX(${Math.hypot(across, down)})`;
  }

  remove() {
    this.group.leave(this);
    this.box.remove();
    this.line.remove();
  }

  private writeName() {
    const isShort = this.slot >= SHORT_SLOTS && this.slot < FOLDED_SLOT;
    this.name.textContent = isShort ? shortenName(this.fullName) : this.fullName;
    this.name.style.display = this.slot >= FOLDED_SLOT ? "none" : "";
  }

  /// Міряємо лише після зміни імені: читати розмір щокадру — це зайва розкладка сторінки.
  private measure() {
    this.name.style.display = "";
    this.name.textContent = shortenName(this.fullName);
    this.shortWidth = this.box.offsetWidth;
    this.name.textContent = this.fullName;
    [this.width, this.height] = [this.box.offsetWidth, this.box.offsetHeight];
    this.writeName();
  }
}

const SHORT_LETTERS = 7;

/// Перше слово, а номер лишаємо: «Гоблін-лучник 2» і «Гоблін-лучник 3» мають різнитися.
export function shortenName(name: string): string {
  const [first = "", ...rest] = name.trim().split(/[\s,-]+/);
  const word = first.length > SHORT_LETTERS ? `${first.slice(0, SHORT_LETTERS - 1)}…` : first;
  const number = rest.at(-1)?.match(/^\d+$/)?.[0];
  return number ? `${word} ${number}` : word;
}
