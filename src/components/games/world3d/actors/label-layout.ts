import { findLabelPlaces, HIDDEN_SLOT, placeAtSlot, type LabelFrame, type LabelPlace, type LabelSpot } from "./label-slots";

const CHOICE_MS = 200;
/// Менший зсув фігури на екрані місця таблички не міняє.
const MOVED_PIXELS = 0.5;

/// Нові місця вибираємо не частіше ніж пʼять разів на секунду й лише коли щось зрушило; між виборами табличка їде за своєю фігурою.
export class LabelLayout {
  private chosen = new Map<string, LabelSpot>();
  private frame: LabelFrame | null = null;
  private slots = new Map<string, number>();
  private chosenAt = -Infinity;
  private timer: ReturnType<typeof setTimeout> | undefined;

  /// `ask` — попросити ще один `arrange`: рух міг спинитися раніше, ніж настав час вибирати.
  constructor(private readonly ask: () => void) {}

  arrange(spots: readonly LabelSpot[], frame: LabelFrame): Map<string, LabelPlace> {
    if (this.isSettled(spots, frame)) return this.follow(spots, frame);
    const wait = this.chosenAt + CHOICE_MS - performance.now();
    if (wait > 0) {
      this.askLater(wait);
      return this.follow(spots, frame);
    }
    const places = findLabelPlaces(spots, frame);
    this.chosenAt = performance.now();
    this.chosen = new Map(spots.map((spot) => [spot.key, spot]));
    this.frame = frame;
    this.slots = new Map([...places].map(([key, { slot }]) => [key, slot]));
    /// Нове місце одного звільняє місце іншому: вибираємо далі, доки всі не стануть.
    if (spots.some(({ key, slot }) => (this.slots.get(key) ?? HIDDEN_SLOT) !== slot)) this.askLater(CHOICE_MS);
    return places;
  }

  stop() {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private askLater(wait: number) {
    this.timer ??= setTimeout(() => {
      this.timer = undefined;
      this.ask();
    }, wait);
  }

  private follow(spots: readonly LabelSpot[], frame: LabelFrame) {
    return new Map(spots.map((spot) => [spot.key, placeAtSlot(spot, this.slots.get(spot.key) ?? HIDDEN_SLOT, frame)]));
  }

  private isSettled(spots: readonly LabelSpot[], frame: LabelFrame): boolean {
    return frame.width === this.frame?.width && frame.height === this.frame.height && frame.walls === this.frame.walls
      && spots.length === this.chosen.size && spots.every((spot) => isSameSpot(spot, this.chosen.get(spot.key)));
  }
}

function isSameSpot(now: LabelSpot, before: LabelSpot | undefined): boolean {
  return before !== undefined && now.rank === before.rank && now.isHero === before.isHero && now.hasHiddenFeet === before.hasHiddenFeet
    && now.width === before.width && now.height === before.height && now.slot === before.slot
    && [now.x - before.x, now.y - before.y, now.body.bottom - before.body.bottom, now.body.left - before.body.left].every((shift) => Math.abs(shift) < MOVED_PIXELS);
}
