import { Vector3 } from "three";
import type { BeatTarget } from "@/rules/world3d/combat/beats";
import type { WorldBase } from "../session/world-extension";

type Float = { box: HTMLElement; at: Vector3; seconds: number };

const SHOWN_SECONDS = 1.9;
const FADE_SECONDS = 0.45;
const RISE_METERS = 0.55;
const BOX = "pointer-events-none absolute left-0 top-0 z-10 flex flex-col items-center gap-0.5 whitespace-nowrap text-center will-change-transform";
const NOTE = "rounded-md bg-slate-950/70 px-2 py-0.5 font-semibold leading-tight ring-1 ring-white/10";
const TONES: Record<BeatTarget["tone"], string> = { harm: "text-rose-200", heal: "text-emerald-200", calm: "text-slate-100" };

/// Числа й вироки над ціллю. Для читача екрана те саме вже каже журнал, тож тут вони приховані.
export class FloatText {
  private floats: Float[] = [];
  private readonly spot = new Vector3();

  constructor(private readonly base: WorldBase) {}

  show(at: Vector3, notes: readonly string[], tone: BeatTarget["tone"]) {
    if (!notes.length) return;
    const box = document.createElement("div");
    box.className = BOX;
    box.setAttribute("aria-hidden", "true");
    box.append(...notes.map((note) => {
      const line = document.createElement("span");
      line.className = `${NOTE} ${/\d/.test(note) ? "text-xl tabular-nums" : "text-sm"} ${TONES[tone]}`;
      line.textContent = note;
      return line;
    }));
    this.base.overlay.append(box);
    const float = { box, at: at.clone(), seconds: 0 };
    this.place(float);
    this.floats.push(float);
  }

  update(seconds: number): boolean {
    this.floats = this.floats.filter((float) => {
      float.seconds += seconds;
      if (float.seconds < SHOWN_SECONDS) return true;
      float.box.remove();
      return false;
    });
    this.floats.forEach((float) => this.place(float));
    return this.floats.length > 0;
  }

  clear() {
    this.floats.forEach(({ box }) => box.remove());
    this.floats = [];
  }

  private place({ box, at, seconds }: Float) {
    const { width, height } = this.base.readSize();
    const rise = this.base.isCalm ? 0 : RISE_METERS * (1 - (1 - seconds / SHOWN_SECONDS) ** 2);
    this.spot.set(at.x, at.y + rise, at.z).project(this.base.stage.rig.camera);
    const isSeen = this.spot.z < 1 && Math.abs(this.spot.x) < 1 && Math.abs(this.spot.y) < 1;
    box.style.visibility = isSeen ? "visible" : "hidden";
    box.style.opacity = `${Math.min(1, (SHOWN_SECONDS - seconds) / FADE_SECONDS)}`;
    box.style.transform = `translate(${((this.spot.x + 1) / 2) * width}px, ${((1 - this.spot.y) / 2) * height}px) translate(-50%, -100%)`;
  }
}
