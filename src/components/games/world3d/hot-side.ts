import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial } from "three";
import type { WorldSpace } from "@/rules/world3d/space";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import type { SpellVolume } from "@/rules/world3d/volumes";
import { listSideColumns } from "@/rules/world3d/wall-volume";

const COLOR = "#ff7a3c";
const STEP_MM = 1000;
const ROWS = 4;
const LIFT = 0.07;
const GROUND_REACH_MM = 1500;
/// Над плівкою зору (36), як і решта підказок прицілу.
const ORDER = 37;

/// Смуга на опорі там, де стіна діє на відстані: видно, з котрого боку палить.
export class HotSide {
  readonly root: Mesh<BufferGeometry, MeshBasicMaterial>;

  constructor(opacity = 0.3) {
    this.root = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ color: COLOR, transparent: true, opacity, depthWrite: false, side: DoubleSide }));
    this.root.frustumCulled = false;
    this.root.renderOrder = ORDER;
    this.root.visible = false;
  }

  show(volume: SpellVolume, space: Pick<WorldSpace, "findSurfaceNear">, reachFeet: number) {
    this.root.visible = volume.side !== undefined && reachFeet > 0;
    if (!this.root.visible) return;
    const columns = splitColumns(listSideColumns(volume, toMm(reachFeet)));
    const spots = columns.flatMap(({ base, away }) => Array.from({ length: ROWS + 1 }, (_, row) => {
      const [x, z] = [base[0] + (away[0] * row) / ROWS, base[2] + (away[1] * row) / ROWS];
      return [x / 1000, (space.findSurfaceNear([x, base[1], z], GROUND_REACH_MM)?.y ?? base[1]) / 1000 + LIFT, z / 1000];
    }));
    const faces = columns.slice(1).flatMap((_, column) => Array.from({ length: ROWS }, (_, row) => {
      const [here, next] = [column * (ROWS + 1) + row, (column + 1) * (ROWS + 1) + row];
      return [here, next, here + 1, here + 1, next, next + 1];
    }));
    this.root.geometry.setAttribute("position", new BufferAttribute(new Float32Array(spots.flat()), 3));
    this.root.geometry.setIndex(faces.flat());
  }

  hide() {
    this.root.visible = false;
  }

  dispose() {
    this.root.geometry.dispose();
    this.root.material.dispose();
    this.root.removeFromParent();
  }
}

type Columns = ReturnType<typeof listSideColumns>;

/// Довгий відтинок лягає на рельєф кількома шматками.
function splitColumns(columns: Columns): Columns {
  return columns.flatMap((column, index) => {
    const next = columns[index + 1];
    if (!next) return [column];
    const parts = Math.max(1, Math.ceil(Math.hypot(next.base[0] - column.base[0], next.base[2] - column.base[2]) / STEP_MM));
    return Array.from({ length: parts }, (_, part) => {
      const mix = (from: number, to: number) => from + ((to - from) * part) / parts;
      const base: Vec3Mm = [mix(column.base[0], next.base[0]), mix(column.base[1], next.base[1]), mix(column.base[2], next.base[2])];
      return { base, away: [mix(column.away[0], next.away[0]), mix(column.away[1], next.away[1])] as const };
    });
  });
}
