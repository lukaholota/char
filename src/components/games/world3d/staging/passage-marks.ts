import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial } from "three";
import type { WorldDocument, ZoneNode } from "@/rules/world3d/nodes";
import { isShownToPlayers } from "@/rules/world3d/projection";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import type { WorldSpace } from "@/rules/world3d/space";
import { placeLocal, type Vec3Mm } from "@/rules/world3d/units";
import type { WorldContext, WorldExtension } from "../session/world-extension";

type Stroke = readonly [x: number, z: number, toX: number, toZ: number];
type MarkedUse = "portal" | "descent" | "exit" | "trap";

const listRingStrokes = (count: number): Stroke[] => Array.from({ length: count }, (_, index) => {
  const [turn, next] = [(index / count) * 2 * Math.PI, ((index + 1) / count) * 2 * Math.PI];
  return [Math.sin(turn), Math.cos(turn), Math.sin(next), Math.cos(next)];
});
/// Знак посередині: вид проходу читається й без кольору.
const LOOKS: Record<MarkedUse, { color: string; sign: readonly Stroke[] }> = {
  portal: { color: "#a99bff", sign: listRingStrokes(16) },
  descent: { color: "#f0b866", sign: [[-1, -0.8, 0, 0], [0, 0, 1, -0.8], [-1, 0.1, 0, 0.9], [0, 0.9, 1, 0.1]] },
  exit: { color: "#7fd6b0", sign: [[-0.7, 1, -0.7, -1], [-0.7, -1, 0.7, -1], [0.7, -1, 0.7, 1]] },
  trap: { color: "#ff6f55", sign: [[-0.8, -0.8, 0.8, 0.8], [-0.8, 0.8, 0.8, -0.8]] },
};
const USES = Object.keys(LOOKS) as MarkedUse[];
const WIDTH_MM = 90;
const SIGN_REACH_MM = 450;
const STEP_MM = 400;
const LIFT = 0.04;
const FLOOR_REACH_MM = 1500;
/// Як у кільця під ногами: над підлогою, під водою й темрявою.
const ORDER = 3;

export const openPassageMarks = (context: Pick<WorldContext, "stage" | "wake" | "readView">): WorldExtension => new PassageMarks(context);

type Mark = { zone: ZoneNode; isDashed: boolean };

/// Обвід зони на землі там, де щось станеться. Гравцеві — лише те, що є в його даних; у майстра пунктиром те, чого гравці не бачать.
class PassageMarks implements WorldExtension {
  private readonly meshes: Record<MarkedUse, Mesh<BufferGeometry, MeshBasicMaterial>>;
  private marks: readonly Mark[] = [];
  private shown = "";
  private ground: WorldSpace | null = null;

  constructor(private readonly context: Pick<WorldContext, "stage" | "wake" | "readView">) {
    this.meshes = Object.fromEntries(USES.map((use) => [use, buildMesh(LOOKS[use].color)])) as typeof this.meshes;
    context.stage.scene.add(...Object.values(this.meshes));
  }

  showWorld({ runtime }: WorldSnapshot, { nodes }: WorldDocument) {
    const isGm = this.context.readView().myRole === "GM";
    this.marks = nodes.filter((node): node is ZoneNode => node.kind === "zone" && node.use in LOOKS).map((zone) => ({ zone, isDashed: isGm && !isShownToPlayers(zone, runtime) }));
    this.context.wake();
  }

  /// Зрізаний поверх ховає і позначки на ньому. Знімок приходить на кожен крок, а простір міняється лише разом зі світом.
  update(): boolean {
    const { cutaway, space } = this.context.stage;
    const seen = this.marks.filter(({ zone: { at: [x, y, z] } }) => !cutaway.isPointHidden([x, y + 100, z]));
    const key = seen.map(({ zone, isDashed }) => `${zone.id}:${isDashed}`).join();
    if (key === this.shown && space === this.ground) return false;
    [this.shown, this.ground] = [key, space];
    for (const use of USES) lay(this.meshes[use], seen.filter(({ zone }) => zone.use === use), space);
    return true;
  }

  dispose() {
    for (const mesh of Object.values(this.meshes)) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}

function buildMesh(color: string) {
  const mesh = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ color, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }));
  mesh.renderOrder = ORDER;
  mesh.visible = false;
  return mesh;
}

function lay(mesh: Mesh<BufferGeometry, MeshBasicMaterial>, marks: readonly Mark[], space: Pick<WorldSpace, "findSurfaceNear">) {
  mesh.visible = marks.length > 0;
  if (!mesh.visible) return;
  const corners = marks.flatMap(({ zone, isDashed }) => listStrokes(zone).flatMap((stroke) => splitStroke(stroke, isDashed)).flatMap((piece) => listCorners(piece).map(([x, z]) => {
    const spot = placeLocal(zone.at, zone.yaw, [x, 0, z]);
    return toDrawn([spot[0], space.findSurfaceNear(spot, FLOOR_REACH_MM)?.y ?? spot[1], spot[2]]);
  })));
  mesh.geometry.dispose();
  mesh.geometry = new BufferGeometry();
  mesh.geometry.setAttribute("position", new BufferAttribute(new Float32Array(corners.flat()), 3));
  mesh.geometry.setAttribute("normal", new BufferAttribute(new Float32Array(corners.flatMap(() => [0, 1, 0])), 3));
  mesh.geometry.setIndex(Array.from({ length: corners.length / 4 }, (_, quad) => [0, 2, 1, 1, 2, 3].map((corner) => quad * 4 + corner)).flat());
}

const toDrawn = ([x, y, z]: Vec3Mm) => [x / 1000, y / 1000 + LIFT, z / 1000];

/// Обвід лежить усередині зони: хто став на лінію, той уже в ній.
function listStrokes({ size, use }: ZoneNode): Stroke[] {
  const [x, z] = [(size[0] - WIDTH_MM) / 2, (size[2] - WIDTH_MM) / 2];
  const reach = Math.min(SIGN_REACH_MM, x / 2, z / 2);
  return [[-x, -z, x, -z], [x, -z, x, z], [x, z, -x, z], [-x, z, -x, -z], ...LOOKS[use as MarkedUse].sign.map((stroke) => stroke.map((value) => value * reach) as unknown as Stroke)];
}

/// Короткі шматки лягають на рельєф; пунктир лишає кожен другий.
function splitStroke([x, z, toX, toZ]: Stroke, isDashed: boolean): Stroke[] {
  const length = Math.hypot(toX - x, toZ - z);
  const count = isDashed ? Math.max(1, Math.round(length / STEP_MM)) * 2 - 1 : Math.max(1, Math.ceil(length / STEP_MM));
  const pieces = Array.from({ length: count }, (_, index): Stroke => [x + ((toX - x) * index) / count, z + ((toZ - z) * index) / count, x + ((toX - x) * (index + 1)) / count, z + ((toZ - z) * (index + 1)) / count]);
  return isDashed ? pieces.filter((_, index) => index % 2 === 0) : pieces;
}

function listCorners([x, z, toX, toZ]: Stroke): (readonly [number, number])[] {
  const half = WIDTH_MM / 2 / (Math.hypot(toX - x, toZ - z) || 1);
  const [sideX, sideZ] = [(toZ - z) * half, (x - toX) * half];
  return [[x + sideX, z + sideZ], [toX + sideX, toZ + sideZ], [x - sideX, z - sideZ], [toX - sideX, toZ - sideZ]];
}
