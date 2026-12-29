import { BufferAttribute, BufferGeometry, Float16BufferAttribute, Matrix3, Matrix4, Vector3 } from "three";
import type { PackedModel } from "./assets/model-pack";
import { markStoneSides, scaleStoneUv } from "./stone-sides";
import { findLayerIndex, findTileMeters, type SurfaceLayer } from "./surface-layers";

export type Tint = readonly [r: number, g: number, b: number];
export const WHITE: Tint = [1, 1, 1];
/// moss — наскільки поверхня обростає, 0..1. dry — бік моделі по Z (1 або −1), що дивиться в кімнату: там моху немає, а на вкладених у проріз каменях немає й на укосах.
export type Look = { layer: SurfaceLayer; tint?: Tint; sway?: number; glow?: number; moss?: number; dry?: number };
type Point = readonly [x: number, y: number, z: number];

export const mixTint = (tint: Tint, by: number): Tint => [tint[0] * by, tint[1] * by, tint[2] * by];
/// Біля землі камінь темний і вологий, верх вивітрений: так він не зливається з травою.
const shadeByHeight = (tint: Tint, share: number) => mixTint(tint, 0.55 + 0.7 * Math.min(1, Math.max(0, (share - 0.22) / 0.4)));
export const hexTint = (hex: number): Tint => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255].map((value) => value ** 2.2) as unknown as Tint;

/// Відтворюваний «випадок»: та сама сцена виглядає однаково в кожного учасника.
export function createDice(seed: number) {
  let state = (seed * 2654435761) >>> 0 || 1;
  const roll = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  return { roll, between: (from: number, to: number) => from + (to - from) * roll() };
}
export type Dice = ReturnType<typeof createDice>;
export const hashText = (text: string) => [...text].reduce((hash, letter) => Math.imul(hash ^ letter.charCodeAt(0), 16777619) >>> 0, 2166136261);

/// Окремий брус чи тесаний камінь не може мати всередині щілин між дошками чи швів кладки.
const PIECE_LAYERS: Partial<Record<SurfaceLayer, SurfaceLayer>> = { planks: "timber", shingle: "timber", ashlar: "hewn", fieldstone: "hewn", timber: "timber", darkwood: "darkwood", hewn: "hewn" };
const GRAINED: readonly SurfaceLayer[] = ["planks", "timber", "darkwood"];
const isPiece = (layer: SurfaceLayer, size: Point) => { const [, middle, longest] = [...size].sort((left, right) => left - right); return middle < 0.42 || (longest < 1 && !GRAINED.includes(layer)); };

export type Leaf = { key: string; part: number; place: Matrix4; axis: "y" | "z"; turn: number; geometry: BufferGeometry };

/// Копія готової моделі: геометрія лишається спільною, а місце, частина й барва — свої.
export type PlacedModel = { model: PackedModel; place: Matrix4; part: number; tint: Tint | null; moss: number; dry: number; isFlush: boolean };
/// Стулок у сцені небагато, і близько до них підходять частіше, ніж до стін.
const BAKED_LEVEL = 1;

/// 16-бітне дробове число точне лише до ±2048, а частин у світі до 4095: рахуємо їх від середини.
export const PART_MIDDLE = 2048;
/// Найменший мох: сам він невидимий, але каже матеріалу зсунути малюнок каменю.
export const MOSSLESS = 0.001;
const [NEAR_HALF, FAR_HALF, BOTH_HALVES] = [[0, 1, 2], [0, 2, 3], [0, 1, 2, 0, 2, 3]];
const findShift = ({ elements: [, , , , , , , , , , , , x, y, z] }: Matrix4) => [x * 0.37 + z * 0.53, y * 0.71 + x * 0.19].map((value) => value - Math.floor(value));

/// Пише одразу в координати світу: увесь квартал стає одним мешем з одним матеріалом.
export class MeshWriter {
  private positions: number[] = [];
  private normals: number[] = [];
  private uvs: number[] = [];
  private colors: number[] = [];
  private metas: number[] = [];
  private readonly stack: Matrix4[] = [];
  private matrix = new Matrix4();
  private look: Required<Look> = { layer: "timber", tint: WHITE, sway: 0, glow: 0, moss: 0, dry: 0 };
  private layer = 0;
  private tile = 1;
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly c = new Vector3();
  part = 0;

  /// Легкий профіль: без фасок і з грубішим заокругленням. Обрис той самий, трикутників утричі менше.
  constructor(readonly isLight = false) {}

  /// Тіла, які розрізає камера, отримують кришку зрізу.
  hasLids = false;
  /// Предмет під дахом чи склепінням не обростає.
  isSheltered = false;
  /// Другорядне листя йде окремою сіткою, яку здалеку й у тіні не малюють. Хто її не просив, отримує все разом.
  fine: MeshWriter | null = null;
  readonly leaves: Leaf[] = [];
  readonly models: PlacedModel[] = [];

  /// Стулка живе окремим мешем зі своєю віссю: двері відчиняються, а не перемальовуються.
  leaf(key: string, x: number, y: number, z: number, axis: "y" | "z", turn: number, draw: (writer: MeshWriter) => void) {
    const writer = new MeshWriter(this.isLight);
    writer.part = this.part;
    writer.hasLids = this.hasLids;
    draw(writer);
    writer.bake();
    this.leaves.push({ key, part: this.part, place: this.matrix.clone().multiply(new Matrix4().makeTranslation(x, y, z)), axis, turn, geometry: writer.build() });
  }

  /// isFlush — модель втоплена в тіло, що саме кидає тінь.
  place(model: PackedModel, tint: Tint | null = null, isFlush = false) {
    this.models.push({ model, place: this.matrix.clone(), part: this.part, tint, moss: this.look.moss, dry: this.look.dry, isFlush });
  }

  /// Дрібна деталь стіни: у спільній сітці вона не коштує окремого виклику. Легкому профілю дорожчі трикутники, тож там це копія.
  embed(model: PackedModel, tint: Tint) {
    if (this.isLight) return this.place(model, tint, true);
    this.bakeModel({ model, place: this.matrix, part: this.part, tint, moss: this.look.moss, dry: this.look.dry, isFlush: true });
  }

  /// Вливає поставлені моделі у власну сітку: для стулок і мініатюр, де спільне малювання копій не потрібне.
  bake() {
    this.models.splice(0).forEach((placed) => this.bakeModel(placed));
  }

  private bakeModel({ model, place, part, tint, moss, dry }: PlacedModel) {
    const dye = tint && model.dye ? tint.map((value, channel) => value / Math.max(0.001, model.dye![channel])) : [1, 1, 1];
    this.bakeGeometry(model.levels[BAKED_LEVEL], place, part, dye, moss, dry);
    for (const { pivot, levels } of Object.values(model.pieces)) this.bakeGeometry(levels[BAKED_LEVEL], place.clone().multiply(new Matrix4().makeTranslation(pivot)), part, dye, moss, dry);
  }

  private bakeGeometry(geometry: BufferGeometry, place: Matrix4, part: number, dye: readonly number[], moss: number, dry: number) {
    const { position, normal, uv, color, meta } = markStoneSides(geometry).attributes;
    const scale = new Vector3().setFromMatrixScale(place);
    const turn = new Matrix3().getNormalMatrix(place);
    const index = geometry.getIndex()!;
    /// Однакові камені не мають повторювати одну пляму: малюнок зсуває місце, як і в копіях на відеокарті.
    const shift = moss ? findShift(place) : [0, 0];
    for (let corner = 0; corner < index.count; corner += 1) {
      const vertex = index.getX(corner);
      this.positions.push(...this.a.fromBufferAttribute(position, vertex).applyMatrix4(place));
      this.normals.push(...this.b.fromBufferAttribute(normal, vertex).applyMatrix3(turn).normalize());
      const [across, along] = scaleStoneUv(meta.getX(vertex), uv.getX(vertex), uv.getY(vertex), scale);
      this.uvs.push(across + shift[0], along + shift[1]);
      for (let channel = 0; channel < 3; channel += 1) this.colors.push(color.getComponent(vertex, channel) ** 2 * 4 * (meta.getY(vertex) ? dye[channel] : 1));
      this.metas.push(meta.getX(vertex), part - PART_MIDDLE, meta.getZ(vertex), meta.getW(vertex) || -moss * (dry ? Math.max(0, -normal.getZ(vertex) * dry) : 1));
    }
  }

  /// Писар другорядного листя: те саме місце, та сама частина.
  aimFine(): MeshWriter {
    if (!this.fine) return this;
    this.fine.matrix = this.matrix;
    this.fine.part = this.part;
    return this.fine.use(this.look);
  }

  get vertexCount() {
    return this.positions.length / 3;
  }

  use(look: Look): this {
    this.look = { tint: WHITE, sway: 0, glow: 0, moss: 0, dry: 0, ...look };
    if (this.isSheltered) this.look.moss = 0;
    this.layer = findLayerIndex(look.layer);
    this.tile = 1 / findTileMeters(look.layer);
    return this;
  }

  /// Шар поза списком матеріалів: картинка предмета, координати вже в частках набору.
  usePicture(layer: number): this {
    this.use({ layer: "plaster" });
    [this.layer, this.tile] = [layer, 1];
    return this;
  }

  within(place: Matrix4, draw: () => void) {
    this.stack.push(this.matrix);
    this.matrix = this.matrix.clone().multiply(place);
    draw();
    this.matrix = this.stack.pop()!;
  }

  /// Гне все, що накреслить draw: move править точку в осях поточного місця. Нормалі лишаються, тож вигин має бути пологим.
  bend(move: (point: Vector3) => void, draw: () => void) {
    const [from, back, point] = [this.positions.length, this.matrix.clone().invert(), new Vector3()];
    draw();
    for (let at = from; at < this.positions.length; at += 3) {
      move(point.fromArray(this.positions, at).applyMatrix4(back));
      point.applyMatrix4(this.matrix).toArray(this.positions, at);
    }
  }

  at(x: number, y: number, z: number, draw: () => void, yaw = 0, pitch = 0, roll = 0) {
    const place = new Matrix4().makeRotationY(yaw);
    if (pitch) place.multiply(new Matrix4().makeRotationX(pitch));
    if (roll) place.multiply(new Matrix4().makeRotationZ(roll));
    this.within(place.setPosition(x, y, z), draw);
  }

  vertex(point: Point, normal: Point, u: number, v: number, tint: Tint = this.look.tint, sway = this.look.sway, moss = this.look.moss) {
    const p = this.a.set(point[0], point[1], point[2]).applyMatrix4(this.matrix);
    this.positions.push(p.x, p.y, p.z);
    const n = this.b.set(normal[0], normal[1], normal[2]).transformDirection(this.matrix);
    this.normals.push(n.x, n.y, n.z);
    this.uvs.push(u * this.tile, v * this.tile);
    this.colors.push(tint[0], tint[1], tint[2]);
    this.metas.push(this.layer, this.part - PART_MIDDLE, sway, this.look.glow || -moss);
  }

  triangle(a: Point, b: Point, c: Point, uvs?: readonly [number, number][]) {
    const normal = this.findNormal(a, b, c);
    [a, b, c].forEach((point, index) => {
      const [u, v] = uvs?.[index] ?? mapByNormal(point, normal);
      this.vertex(point, normal, u, v);
    });
  }

  findNormal(a: Point, b: Point, c: Point): Point {
    const normal = this.b.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(this.c.set(c[0] - a[0], c[1] - a[1], c[2] - a[2])).normalize();
    return [normal.x, normal.y, normal.z];
  }

  /// Точки проти годинникової стрілки, якщо дивитися ззовні.
  quad(a: Point, b: Point, c: Point, d: Point, options: { normals?: readonly [Point, Point, Point, Point]; uvs?: readonly [number, number][]; tints?: readonly Tint[]; sway?: readonly number[]; moss?: readonly number[] } = {}) {
    const points = [a, b, c, d];
    const flat = options.normals ? null : this.findNormal(a, b, c);
    const order = isSamePoint(a, b) ? FAR_HALF : isSamePoint(c, d) ? NEAR_HALF : BOTH_HALVES;
    for (const index of order) {
      const normal = options.normals?.[index] ?? flat!;
      const [u, v] = options.uvs?.[index] ?? mapByNormal(points[index], normal);
      this.vertex(points[index], normal, u, v, options.tints?.[index] ?? this.look.tint, options.sway?.[index] ?? this.look.sway, options.moss?.[index]);
    }
  }

  /// Брус із фаскою: нормалі на фасці перетікають, тож ребро ловить світло.
  box(center: Point, size: Point, bevel = Math.min(0.018, Math.min(...size) * 0.2)) {
    if (this.isLight) bevel = 0;
    const piece = isPiece(this.look.layer, size) ? PIECE_LAYERS[this.look.layer] : undefined;
    const before = this.look;
    if (piece) this.use({ ...before, layer: piece });
    this.lid(center[0], center[2], size[0], size[2], center[1] - size[1] / 2, center[1] + size[1] / 2);
    if (!piece) return this.drawBox(center, size, bevel, mapByNormal);
    const spot = this.a.set(...center).applyMatrix4(this.matrix);
    const [shiftU, shiftV] = [spot.x * 3.7 + spot.y * 1.9 + spot.z * 2.3, spot.x * 1.3 + spot.y * 5.1 + spot.z * 4.3].map((value) => (value % 1) * findTileMeters(piece));
    const isGrained = GRAINED.includes(piece);
    /// Волокна дерева лягають уздовж довшого боку грані, а кожен брус бере своє місце аркуша.
    this.drawBox(center, size, bevel, (point, normal) => {
      const [u, v] = mapByNormal(point, normal);
      const [across, upward] = mapByNormal(size, normal);
      return isGrained && upward > across ? [v + shiftU, u + shiftV] : [u + shiftU, v + shiftV];
    });
    this.use(before);
  }

  /// Кришка лежить на дні тіла, а шейдер піднімає її до висоти зрізу: від'ємне sway — висота тіла, glow — половина товщини.
  lid(x: number, z: number, wide: number, deep: number, bottom: number, top: number) {
    if (!this.hasLids || this.matrix.elements[5] < 0.999) return;
    const [left, right, back, front] = [x - wide / 2, x + wide / 2, z - deep / 2, z + deep / 2];
    const sway = bottom - top;
    const before = this.look;
    this.look = { ...before, glow: deep / 2 };
    this.quad([left, bottom, front], [right, bottom, front], [right, bottom, back], [left, bottom, back], { sway: [sway, sway, sway, sway], uvs: [[-wide / 2, deep / 2], [wide / 2, deep / 2], [wide / 2, -deep / 2], [-wide / 2, -deep / 2]] });
    this.look = before;
  }

  private drawBox(center: Point, size: Point, bevel: number, mapPoint: (point: Point, normal: Point) => [number, number]) {
    const [hx, hy, hz] = [size[0] / 2, size[1] / 2, size[2] / 2];
    const inner = [hx - bevel, hy - bevel, hz - bevel];
    const half = [hx, hy, hz];
    const place = (axis: number, sign: number, u: number, v: number): Point => {
      const point = [0, 0, 0];
      point[axis] = sign * half[axis];
      point[(axis + 1) % 3] = u * inner[(axis + 1) % 3];
      point[(axis + 2) % 3] = v * inner[(axis + 2) % 3];
      return [center[0] + point[0], center[1] + point[1], center[2] + point[2]];
    };
    const face = (axis: number, sign: number): Point => [axis === 0 ? sign : 0, axis === 1 ? sign : 0, axis === 2 ? sign : 0];
    for (let axis = 0; axis < 3; axis += 1)
      for (const sign of [1, -1]) {
        const corners = [place(axis, sign, -1, -1), place(axis, sign, 1, -1), place(axis, sign, 1, 1), place(axis, sign, -1, 1)];
        if (sign < 0) corners.reverse();
        const normal = face(axis, sign);
        this.quad(corners[0], corners[1], corners[2], corners[3], { uvs: corners.map((point) => mapPoint(point, normal)) });
      }
    if (bevel <= 0) return;
    for (let axis = 0; axis < 3; axis += 1) {
      const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
      for (const su of [1, -1])
        for (const sv of [1, -1]) {
          const edge = (side: number, onU: boolean): Point => {
            const point = [0, 0, 0];
            point[axis] = side * inner[axis];
            point[u] = su * (onU ? half[u] : inner[u]);
            point[v] = sv * (onU ? inner[v] : half[v]);
            return [center[0] + point[0], center[1] + point[1], center[2] + point[2]];
          };
          const [nu, nv] = [face(u, su), face(v, sv)];
          const strip: [Point, Point, Point, Point] = [edge(-1, true), edge(1, true), edge(1, false), edge(-1, false)];
          const normals: [Point, Point, Point, Point] = [nu, nu, nv, nv];
          const uvs = strip.map((point) => mapPoint(point, nu));
          if (su * sv > 0) this.quad(strip[3], strip[2], strip[1], strip[0], { normals: [nv, nv, nu, nu], uvs: [uvs[3], uvs[2], uvs[1], uvs[0]] });
          else this.quad(...strip, { normals, uvs });
        }
    }
    for (const sx of [1, -1])
      for (const sy of [1, -1])
        for (const sz of [1, -1]) {
          const corner = (axis: number): Point => [center[0] + sx * (axis === 0 ? half[0] : inner[0]), center[1] + sy * (axis === 1 ? half[1] : inner[1]), center[2] + sz * (axis === 2 ? half[2] : inner[2])];
          const [x, y, z] = [corner(0), corner(1), corner(2)];
          if (sx * sy * sz > 0) this.triangle(x, y, z);
          else this.triangle(z, y, x);
        }
  }

  /// Волокна біжать уздовж труби, а не довкола неї.
  private wrapGrain(around: number, along: number): [number, number] {
    return GRAINED.includes(this.look.layer) ? [along, around] : [around, along];
  }

  /// Балка між двома точками.
  beam(from: Point, to: Point, width: number, height = width, bevel?: number) {
    const start = new Vector3(...from);
    const way = new Vector3(...to).sub(start);
    const length = way.length();
    if (length < 0.001) return;
    const flat = Math.hypot(way.x, way.z);
    if (flat < 0.001) return this.box([from[0], (from[1] + to[1]) / 2, from[2]], [width, length, height], bevel);
    const place = new Matrix4().makeRotationY(Math.atan2(way.x, way.z)).multiply(new Matrix4().makeRotationX(-Math.atan2(way.y, flat))).setPosition(start.addScaledVector(way, 0.5));
    this.within(place, () => this.box([0, 0, 0], [width, height, length], bevel));
  }

  /// Труба змінного перерізу вздовж ламаної: стовбури, поручні, мотузки.
  tube(path: readonly Point[], radii: readonly number[], sides = 8, options: { capStart?: boolean; capEnd?: boolean } = {}) {
    if (this.isLight) {
      sides = findFewer(sides);
      if (path.length > 5) [path, radii] = [thinOut(path), radii.length > 1 ? thinOut(radii) : radii];
    }
    const rings = path.map((point, index) => {
      const before = path[Math.max(0, index - 1)];
      const after = path[Math.min(path.length - 1, index + 1)];
      const way = new Vector3(after[0] - before[0], after[1] - before[1], after[2] - before[2]).normalize();
      const across = new Vector3(Math.abs(way.y) > 0.9 ? 1 : 0, Math.abs(way.y) > 0.9 ? 0 : 1, 0).cross(way).normalize();
      const up = way.clone().cross(across);
      return Array.from({ length: sides + 1 }, (_, side) => {
        const angle = (side / sides) * Math.PI * 2;
        const normal: Point = [across.x * Math.cos(angle) + up.x * Math.sin(angle), across.y * Math.cos(angle) + up.y * Math.sin(angle), across.z * Math.cos(angle) + up.z * Math.sin(angle)];
        const radius = radii[Math.min(radii.length - 1, index)];
        return { normal, point: [point[0] + normal[0] * radius, point[1] + normal[1] * radius, point[2] + normal[2] * radius] as Point };
      });
    });
    let along = 0;
    for (let index = 1; index < rings.length; index += 1) {
      const step = Math.hypot(path[index][0] - path[index - 1][0], path[index][1] - path[index - 1][1], path[index][2] - path[index - 1][2]);
      const round = Math.max(0.05, radii[Math.min(radii.length - 1, index)]) * Math.PI * 2;
      for (let side = 0; side < sides; side += 1) {
        const [a, b, c, d] = [rings[index - 1][side], rings[index - 1][side + 1], rings[index][side + 1], rings[index][side]];
        const [left, right] = [(side / sides) * round, ((side + 1) / sides) * round];
        this.quad(a.point, b.point, c.point, d.point, { normals: [a.normal, b.normal, c.normal, d.normal], uvs: [this.wrapGrain(left, along), this.wrapGrain(right, along), this.wrapGrain(right, along + step), this.wrapGrain(left, along + step)] });
      }
      along += step;
    }
    const cap = (ring: (typeof rings)[number], center: Point, isEnd: boolean) => {
      for (let side = 0; side < sides; side += 1) {
        if (isEnd) this.triangle(center, ring[side].point, ring[side + 1].point);
        else this.triangle(center, ring[side + 1].point, ring[side].point);
      }
    };
    if (options.capStart !== false) cap(rings[0], path[0], false);
    if (options.capEnd !== false) cap(rings[rings.length - 1], path[path.length - 1], true);
  }

  /// Тіло обертання навколо Y за профілем [радіус, висота] знизу вгору.
  lathe(profile: readonly (readonly [radius: number, y: number])[], sides = 16, options: { squash?: number; wobble?: (angle: number, y: number) => number } = {}) {
    if (this.isLight) sides = findFewer(sides);
    const slopes = profile.map((_, index) => {
      const [before, after] = [profile[Math.max(0, index - 1)], profile[Math.min(profile.length - 1, index + 1)]];
      const [dr, dy] = [after[0] - before[0], after[1] - before[1]];
      const length = Math.hypot(dr, dy) || 1;
      return [dy / length, -dr / length] as const;
    });
    const place = (index: number, side: number) => {
      const angle = (side / sides) * Math.PI * 2;
      const [radius, y] = profile[index];
      const reach = radius * (options.wobble?.(angle, y) ?? 1);
      const [out, up] = slopes[index];
      return {
        point: [Math.sin(angle) * reach, y, Math.cos(angle) * reach * (options.squash ?? 1)] as Point,
        normal: [Math.sin(angle) * out, up, Math.cos(angle) * out] as Point,
      };
    };
    const widest = Math.max(...profile.map(([radius]) => radius));
    let along = 0;
    for (let index = 1; index < profile.length; index += 1) {
      const step = Math.hypot(profile[index][0] - profile[index - 1][0], profile[index][1] - profile[index - 1][1]);
      for (let side = 0; side < sides; side += 1) {
        const [a, b, c, d] = [place(index - 1, side), place(index - 1, side + 1), place(index, side + 1), place(index, side)];
        const [left, right] = [(side / sides) * widest * 6.283, ((side + 1) / sides) * widest * 6.283];
        const uvs = [this.wrapGrain(left, along), this.wrapGrain(right, along), this.wrapGrain(right, along + step), this.wrapGrain(left, along + step)];
        this.quad(a.point, b.point, c.point, d.point, { normals: [a.normal, b.normal, c.normal, d.normal], uvs });
      }
      along += step;
    }
  }

  /// Камінь: сфера, зрізана площинами розколу, з уступами пластів. Дрібний лишається гранованим; isSplit — свіжий гострий відкол.
  boulder(center: Point, size: Point, dice: Dice, detail = 2, isSplit = false) {
    const cuts = Array.from({ length: 11 }, () => {
      const way = new Vector3(dice.between(-1, 1), dice.between(-0.7, 1), dice.between(-1, 1)).normalize();
      return { way, reach: isSplit ? dice.between(0.42, 0.8) : dice.between(0.6, 0.94) };
    });
    const isLayered = detail > 2;
    const [tiltX, tiltZ, beds, shift] = [dice.between(-0.35, 0.35), dice.between(-0.35, 0.35), dice.between(2.6, 4.2), dice.roll() * 6];
    const steps = this.isLight || !detail ? findFewer(4 * 2 ** (detail - 1)) : 4 * 2 ** (detail - 1);
    const place = (row: number, column: number): Vector3 => {
      const [polar, angle] = [(row / steps) * Math.PI, (column / (steps * 2)) * Math.PI * 2];
      const way = new Vector3(Math.sin(polar) * Math.sin(angle), Math.cos(polar), Math.sin(polar) * Math.cos(angle));
      let [nearest, second] = [1, 1];
      for (const cut of cuts) {
        const facing = way.dot(cut.way);
        const own = facing > 0.05 ? Math.min(1, cut.reach / facing) : 1;
        if (own < nearest) { second = nearest; nearest = own; }
        else if (own < second) second = own;
      }
      const reach = nearest - Math.max(0, 0.05 - (second - nearest)) * 0.35;
      const bed = (way.y * reach + way.x * tiltX + way.z * tiltZ) * beds + shift;
      const ledge = isLayered ? 1 - 0.055 * Math.max(0, 1 - Math.abs((bed - Math.floor(bed)) * 2 - 1) * 4) + Math.sin(Math.floor(bed) * 12.9) * 0.028 + Math.sin(angle * 5 + polar * 7 + shift) * 0.012 : 1;
      return new Vector3(center[0] + way.x * reach * ledge * size[0] / 2, center[1] + way.y * reach * ledge * size[1] / 2, center[2] + way.z * reach * ledge * size[2] / 2);
    };
    const grid = Array.from({ length: steps + 1 }, (_, row) => Array.from({ length: steps * 2 }, (_, column) => place(row, column)));
    const at = (row: number, column: number) => grid[row][(column + steps * 2) % (steps * 2)];
    const normals = grid.map((points, row) => points.map((_, column): Point => {
      if (!row || row === steps) return [0, row ? -1 : 1, 0];
      const normal = at(row, column + 1).clone().sub(at(row, column - 1)).cross(at(row - 1, column).clone().sub(at(row + 1, column))).normalize();
      return [normal.x, normal.y, normal.z];
    }));
    /// Одна площина розколу — одна проєкція фото: інакше кожен трикутник тягне свій напрям.
    const findSide = (row: number, column: number): Point | null => {
      const [polar, angle] = [((row + 0.5) / steps) * Math.PI, ((column + 0.5) / (steps * 2)) * Math.PI * 2];
      const way = new Vector3(Math.sin(polar) * Math.sin(angle), Math.cos(polar), Math.sin(polar) * Math.cos(angle));
      const cut = cuts.reduce((best, other) => (way.dot(other.way) / other.reach > way.dot(best.way) / best.reach ? other : best));
      return way.dot(cut.way) < cut.reach ? null : new Vector3(cut.way.x / size[0], cut.way.y / size[1], cut.way.z / size[2]).normalize().toArray() as Point;
    };
    for (let row = 0; row < steps; row += 1)
      for (let column = 0; column < steps * 2; column += 1) {
        const corners = [[row, column], [row + 1, column], [row + 1, column + 1], [row, column + 1]].map(([line, side]) => ({ point: at(line, side).toArray() as Point, normal: normals[line][side % (steps * 2)] }));
        for (const order of [[0, 1, 2], [0, 2, 3]]) {
          if (row === (order[1] === 1 ? steps - 1 : 0)) continue;
          const [a, b, c] = order.map((index) => corners[index]);
          const face = this.findNormal(a.point, b.point, c.point);
          if (detail < 2) { this.triangle(a.point, b.point, c.point, [a, b, c].map(({ point }) => mapStone(point, face))); continue; }
          const side = (isSplit && findSide(row, column)) || face;
          /// Грані розколу лишаються гострими лише наполовину: за чистою нормаллю грані мох обривався б по ребру.
          for (const { point, normal } of [a, b, c]) isSplit ? this.vertex(point, blendWay(normal, face), ...mapStone(point, side), shadeByHeight(this.look.tint, (point[1] - center[1]) / size[1] + 0.5)) : this.vertex(point, normal, ...mapByNormal(point, side));
        }
      }
  }

  /// Листяна картка: дві сторони, гнеться від вітру.
  card(center: Point, across: Point, up: Point, sway: number, normal?: Point) {
    const corner = (u: number, v: number): Point => [center[0] + across[0] * u + up[0] * v, center[1] + across[1] * u + up[1] * v, center[2] + across[2] * u + up[2] * v];
    const facing = normal ?? this.findNormal(corner(-0.5, 0), corner(0.5, 0), corner(0.5, 1));
    const scale = 1 / this.tile;
    this.quad(corner(-0.5, 0), corner(0.5, 0), corner(0.5, 1), corner(-0.5, 1), { normals: [facing, facing, facing, facing], uvs: [[0, 0], [scale, 0], [scale, scale], [0, scale]], sway: [sway * 0.7, sway * 0.7, sway, sway] });
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(fill(new Float32Array(this.positions.length), this.positions), 3));
    geometry.setAttribute("normal", new BufferAttribute(fill(new Int8Array(this.normals.length), this.normals, (value) => Math.round(value * 127)), 3, true));
    geometry.setAttribute("uv", new BufferAttribute(fill(new Float32Array(this.uvs.length), this.uvs), 2));
    geometry.setAttribute("color", new BufferAttribute(fill(new Uint8Array(this.colors.length), this.colors, (value) => Math.round(Math.min(1, Math.sqrt(value * 0.25)) * 255)), 3, true));
    geometry.setAttribute("meta", new Float16BufferAttribute(this.metas, 4));
    return geometry;
  }
}

const thinOut = <T,>(items: readonly T[]) => items.filter((_, index) => index % 2 === 0 || index === items.length - 1);
const isSamePoint = (left: Point, right: Point) => left[0] === right[0] && left[1] === right[1] && left[2] === right[2];
const findFewer = (sides: number) => Math.max(3, Math.ceil(sides * 0.6));

/// Цикл, а не TypedArray.from: той іде через ітератор і забирав третину часу відкриття.
function fill<T extends Float32Array | Int8Array | Uint8Array>(target: T, values: readonly number[], convert?: (value: number) => number): T {
  if (convert) for (let index = 0; index < values.length; index += 1) target[index] = convert(values[index]);
  else target.set(values);
  return target;
}

const blendWay = (left: Point, right: Point) => new Vector3(...left).add(new Vector3(...right)).normalize().toArray() as Point;

/// Камінь оглядають зблизька: фото скелі на ньому дрібніше, ніж на кручі.
function mapStone(point: Point, normal: Point): [number, number] {
  const [u, v] = mapByNormal(point, normal);
  return [u * 2.2, v * 2.2];
}

function mapByNormal(point: Point, normal: Point): [number, number] {
  const [ax, ay, az] = [Math.abs(normal[0]), Math.abs(normal[1]), Math.abs(normal[2])];
  if (ay >= ax && ay >= az) return [point[2], point[0]];
  return ax > az ? [point[2], point[1]] : [point[0], point[1]];
}
