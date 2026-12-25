import type { WorldContext } from "../session/world-extension";
import type { Rect } from "./label-slots";

/// Де поверх полотна лежать панелі кімнати (`data-hud`) і смуга героїв чи бою. Міряємо, лише коли щось зʼявилось або змінило розмір, а не щокадру.
export class LabelWalls {
  rects: readonly Rect[] = [];
  private readonly watched = new Set<Element>();
  private readonly sizes = new ResizeObserver(() => this.measure());
  private readonly changes = new MutationObserver(() => this.watch());

  constructor(private readonly overlay: HTMLElement, private readonly onChange: () => void) {
    for (const place of listPlaces(overlay)) this.changes.observe(place, { childList: true, subtree: true });
    this.sizes.observe(overlay);
    this.watch();
  }

  dispose() {
    this.sizes.disconnect();
    this.changes.disconnect();
  }

  private watch() {
    const found = new Set(listWalls(this.overlay));
    for (const wall of this.watched) if (!found.has(wall)) {
      this.sizes.unobserve(wall);
      this.watched.delete(wall);
      this.measure();
    }
    for (const wall of found) if (!this.watched.has(wall)) {
      this.watched.add(wall);
      this.sizes.observe(wall);
    }
  }

  private measure() {
    this.rects = measureWalls([...this.watched], this.overlay);
    this.onChange();
  }
}

function listPlaces(overlay: HTMLElement): Element[] {
  const room = overlay.parentElement;
  return [room, room?.previousElementSibling].filter((place) => place instanceof Element);
}

function listWalls(overlay: HTMLElement): Element[] {
  const [room, strip] = listPlaces(overlay);
  return [...(room?.querySelectorAll("[data-hud]") ?? []), ...(strip?.querySelectorAll("section, ul") ?? [])];
}

function measureWalls(walls: readonly Element[], overlay: HTMLElement): Rect[] {
  const { left, top } = overlay.getBoundingClientRect();
  return walls.map((wall) => wall.getBoundingClientRect()).filter(({ width, height }) => width && height)
    .map((rect) => ({ left: rect.left - left, right: rect.right - left, top: rect.top - top, bottom: rect.bottom - top }));
}

/// Панелі вужчають поле нерівно: те, на що дивиться камера, стає посередині справді видного.
export function centreInFreeArea({ stage: { rig }, overlay }: Pick<WorldContext, "stage" | "overlay">) {
  const { x, y } = findFreeCentre(overlay);
  const nearing = rig.want.distance / rig.now.distance;
  rig.pan(x * nearing, y * nearing, overlay.clientHeight);
}

export function findFreeArea(overlay: HTMLElement): Rect {
  const { width, height } = overlay.getBoundingClientRect();
  return measureWalls(listWalls(overlay), overlay).reduce(cutWall, { left: 0, right: width, top: 0, bottom: height });
}

/// На скільки пікселів середина вільної частини полотна відступає від його середини.
export function findFreeCentre(overlay: HTMLElement): { x: number; y: number } {
  const { width, height } = overlay.getBoundingClientRect();
  const free = findFreeArea(overlay);
  return { x: (free.left + free.right - width) / 2, y: (free.top + free.bottom - height) / 2 };
}

/// Від кожної панелі відступаємо в той бік, де лишається найбільше поля.
export function cutWall(free: Rect, wall: Rect): Rect {
  if (wall.left >= free.right || wall.right <= free.left || wall.top >= free.bottom || wall.bottom <= free.top) return free;
  const cuts = [{ ...free, right: wall.left }, { ...free, left: wall.right }, { ...free, bottom: wall.top }, { ...free, top: wall.bottom }];
  const measure = ({ left, right, top, bottom }: Rect) => Math.max(0, right - left) * Math.max(0, bottom - top);
  return cuts.reduce((best, cut) => (measure(cut) > measure(best) ? cut : best));
}
