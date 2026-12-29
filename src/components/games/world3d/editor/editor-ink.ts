import { BufferGeometry, Mesh, MeshBasicMaterial, Vector3, type Camera } from "three";
import type { Vec3Mm } from "@/rules/world3d/units";
import { listBoxCorners, type NodeBox } from "@/rules/world3d/edit/node-box";
import type { WorldSession } from "../session/world-session";
import type { ScreenSpot } from "../session/world-picker";

export const INK = { main: "#c4b5fd", bright: "#ffffff", warm: "#fcd34d", bad: "#fda4af", good: "#86efac", quiet: "rgba(226,232,240,0.55)", shade: "rgba(2,6,23,0.72)" } as const;
export type LineStyle = { color?: string; width?: number; dash?: number[]; fill?: string; isClosed?: boolean };
/// Одна барва на весь набір: тисяча клітинок — один шлях пера, а не тисяча.
export type InkShapes = { outlines: readonly (readonly Vec3Mm[])[]; color: string; isFilled?: boolean };
export type HandleIcon = "dot" | "height" | "turn" | "side" | "mark";

const NEAR = 0.12;
const FONT = "500 13px ui-sans-serif, system-ui, sans-serif";

/// Розмітка редактора — звичайне 2D-полотно поверх сцени: завжди різка, видима крізь стіни й без жодного матеріалу для рушія.
export class EditorInk {
  private readonly canvas = document.createElement("canvas");
  private readonly pen = this.canvas.getContext("2d")!;
  private readonly bell: Mesh;
  private readonly eye = new Vector3();
  private size = { width: 0, height: 0 };

  constructor(private readonly session: WorldSession, draw: (ink: EditorInk) => void) {
    this.canvas.className = "absolute inset-0 h-full w-full";
    session.context.overlay.append(this.canvas);
    /// Порожня сітка дзвонить у мить, коли рушій малює кадр цією камерою: розмітка не відстає від світу.
    this.bell = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false }));
    this.bell.frustumCulled = false;
    this.bell.onBeforeRender = (_renderer, _scene, camera) => {
      if (camera !== session.stage.rig.camera) return;
      this.wipe();
      draw(this);
    };
    session.stage.scene.add(this.bell);
  }

  dispose() {
    this.bell.removeFromParent();
    this.bell.geometry.dispose();
    (this.bell.material as MeshBasicMaterial).dispose();
    this.canvas.remove();
  }

  line(points: readonly Vec3Mm[], { color = INK.main, width = 2, dash = [], fill, isClosed = false }: LineStyle = {}) {
    const seen = points.map((point) => this.see(point));
    const { pen } = this;
    pen.beginPath();
    const count = isClosed ? seen.length : seen.length - 1;
    let last: ScreenSpot | null = null;
    for (let index = 0; index < count; index += 1) {
      const part = cutBehind(seen[index], seen[(index + 1) % seen.length]);
      if (!part) { last = null; continue; }
      const [from, to] = [this.flatten(part[0]), this.flatten(part[1])];
      if (!last || Math.hypot(last.x - from.x, last.y - from.y) > 0.5) pen.moveTo(from.x, from.y);
      pen.lineTo(to.x, to.y);
      last = to;
    }
    if (fill) { pen.fillStyle = fill; pen.fill(); }
    pen.setLineDash(dash);
    pen.lineCap = pen.lineJoin = "round";
    pen.strokeStyle = INK.shade;
    pen.lineWidth = width + 2;
    pen.stroke();
    pen.strokeStyle = color;
    pen.lineWidth = width;
    pen.stroke();
  }

  /// Заливка пропускає клітинку, частина якої за спиною камери; лінії відрізаємо.
  shapes({ outlines, color, isFilled }: InkShapes) {
    const { pen } = this;
    pen.beginPath();
    for (const outline of outlines) {
      const seen = outline.map((point) => this.see(point));
      if (isFilled && seen.some(({ z }) => z > -NEAR)) continue;
      seen.forEach((from, index) => {
        if (!index && seen.length === 2) return;
        const part = isFilled ? null : cutBehind(from, seen[(index + 1) % seen.length]);
        const { x, y } = this.flatten(part?.[0] ?? from);
        if (part || !index) pen.moveTo(x, y);
        else if (isFilled) pen.lineTo(x, y);
        if (!part) return;
        const to = this.flatten(part[1]);
        pen.lineTo(to.x, to.y);
      });
      if (isFilled) pen.closePath();
    }
    pen.setLineDash([]);
    pen.lineWidth = 1.5;
    pen[isFilled ? "fillStyle" : "strokeStyle"] = color;
    if (isFilled) pen.fill();
    else pen.stroke();
  }

  box(box: NodeBox, style: LineStyle = {}) {
    const bottom = listBoxCorners(box);
    const top = bottom.map(([x, y, z]): Vec3Mm => [x, y + box.size[1], z]);
    this.line(bottom, { ...style, isClosed: true });
    this.line(top, { ...style, isClosed: true });
    bottom.forEach((corner, index) => this.line([corner, top[index]], style));
  }

  ring(center: Vec3Mm, radius: number, findY: (x: number, z: number) => number, style: LineStyle = {}) {
    const points = Array.from({ length: 48 }, (_, index): Vec3Mm => {
      const angle = (index / 48) * Math.PI * 2;
      const [x, z] = [center[0] + Math.cos(angle) * radius, center[2] + Math.sin(angle) * radius];
      return [x, findY(x, z), z];
    });
    this.line(points, { ...style, isClosed: true });
  }

  handle({ x, y }: ScreenSpot, icon: HandleIcon, isActive = false, color: string = INK.main) {
    const { pen } = this;
    const radius = icon === "dot" ? 6 : icon === "mark" ? 9 : 13;
    pen.setLineDash([]);
    pen.beginPath();
    if (icon === "mark") {
      pen.moveTo(x, y - radius); pen.lineTo(x + radius, y); pen.lineTo(x, y + radius); pen.lineTo(x - radius, y); pen.closePath();
    } else pen.arc(x, y, radius, 0, Math.PI * 2);
    pen.fillStyle = isActive ? color : "rgba(15,23,42,0.92)";
    pen.fill();
    pen.lineWidth = 2;
    pen.strokeStyle = color;
    pen.stroke();
    if (icon === "dot" || icon === "mark") return;
    pen.strokeStyle = isActive ? "#0f172a" : INK.bright;
    pen.beginPath();
    if (icon === "height" || icon === "side") {
      const [ax, ay] = icon === "height" ? [0, 1] : [1, 0];
      for (const way of [-1, 1]) {
        pen.moveTo(x, y);
        pen.lineTo(x + ax * 7 * way, y + ay * 7 * way);
        pen.moveTo(x + (ax * 4 - ay * 3) * way, y + (ay * 4 - ax * 3) * way);
        pen.lineTo(x + ax * 7 * way, y + ay * 7 * way);
        pen.lineTo(x + (ax * 4 + ay * 3) * way, y + (ay * 4 + ax * 3) * way);
      }
    } else {
      pen.arc(x, y, 6, -2.6, 1.7);
      pen.moveTo(x - 9, y - 4); pen.lineTo(x - 5, y - 4); pen.lineTo(x - 5, y - 8);
    }
    pen.stroke();
  }

  label(at: Vec3Mm | ScreenSpot, text: string, color: string = INK.bright) {
    const seen = "x" in at ? null : this.see(at);
    if (seen && seen.z > -NEAR) return;
    const spot = seen ? this.flatten(seen) : (at as ScreenSpot);
    const { pen } = this;
    pen.font = FONT;
    const width = pen.measureText(text).width + 12;
    const { y } = spot;
    const x = seen ? spot.x : Math.max(width / 2 + 4, Math.min(this.size.width - width / 2 - 4, spot.x));
    pen.fillStyle = INK.shade;
    pen.beginPath();
    pen.roundRect(x - width / 2, y - 11, width, 22, 6);
    pen.fill();
    pen.fillStyle = color;
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.fillText(text, x, y + 1);
  }

  frame(from: ScreenSpot, to: ScreenSpot) {
    const { pen } = this;
    pen.setLineDash([6, 4]);
    pen.strokeStyle = INK.main;
    pen.fillStyle = "rgba(196,181,253,0.12)";
    pen.lineWidth = 1.5;
    pen.beginPath();
    pen.rect(from.x, from.y, to.x - from.x, to.y - from.y);
    pen.fill();
    pen.stroke();
  }

  private wipe() {
    const { width, height } = this.session.context.readSize();
    const ratio = Math.min(2, devicePixelRatio);
    if (width !== this.size.width || height !== this.size.height) {
      this.size = { width, height };
      this.canvas.width = Math.round(width * ratio);
      this.canvas.height = Math.round(height * ratio);
    }
    this.pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.pen.clearRect(0, 0, width, height);
  }

  private get camera(): Camera {
    return this.session.stage.rig.camera;
  }

  private see = ([x, y, z]: Vec3Mm) => new Vector3(x / 1000, y / 1000, z / 1000).applyMatrix4(this.camera.matrixWorldInverse);

  private flatten(seen: Vector3): ScreenSpot {
    this.eye.copy(seen).applyMatrix4(this.camera.projectionMatrix);
    return { x: ((this.eye.x + 1) / 2) * this.size.width, y: ((1 - this.eye.y) / 2) * this.size.height };
  }
}

/// Частину за спиною камери відрізаємо, інакше лінія вивернулася б через увесь екран.
function cutBehind(from: Vector3, to: Vector3): [Vector3, Vector3] | null {
  if (from.z > -NEAR && to.z > -NEAR) return null;
  const cut = (behind: Vector3, ahead: Vector3) => behind.clone().lerp(ahead, (-NEAR - behind.z) / (ahead.z - behind.z));
  return [from.z > -NEAR ? cut(from, to) : from, to.z > -NEAR ? cut(to, from) : to];
}
