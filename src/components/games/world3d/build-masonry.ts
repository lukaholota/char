import { Matrix4 } from "three";
import type { WallNode, WallOpening, WorldMaterial } from "@/rules/world3d/nodes";
import { M } from "./build-structures";
import { MOSSLESS, mixTint, type Dice, type MeshWriter, type Tint } from "./mesh-writer";
import { findPackedModel } from "./prop-models";
import { isLogWall, type WallCorner, type WallEnd, type WallSite } from "./wall-site";

/// Середній тон мурування відносно тесаного каменю з пакета: ріг не світліший за стіну поруч.
const STONE_TONES: Partial<Record<WorldMaterial, Tint>> = { fieldstone: [0.84, 0.85, 0.87], ashlar: [0.94, 0.93, 0.91], rock: [0.86, 0.89, 0.92] };
/// Модель сягає 0,58 товщини в кожен бік; камінь має ледь виступати з муру.
const [HALF_DEPTH, PROUD] = [0.58, 0.025];
const [ROW, JAMB_ROW, LONG] = [0.3, 0.42, 0.55];
const COURSE = 0.26;
const PLINTH_TOP = 0.47;
const MERLON_STEP = 1.5;
const FILL_INSET = 0.05;
/// Обрамлення заходить у проріз і закриває собою бут укосу.
const REVEAL = 0.03;

/// Унизу мур темний від бризок і землі, під верхом — від кіптяви й патьоків.
export const findWear = (y: number): Tint => mixTint([1, 0.985, 0.96], 0.66 + 0.34 * Math.min(1, Math.max(0, y) / 0.8) ** 0.7);
/// Мох живе там, де довше мокро: унизу стіни й біля рогів, а вище — лише у швах.
const findDamp = (fromCorner: number, y: number) => 0.12 + 0.7 * Math.max(0, 1 - y / 0.9) + 0.4 * Math.max(0, 1 - fromCorner / 0.7) * Math.max(0.3, 1 - y / 3.5);
export const findMoss = (isGrounded: boolean, fromCorner: number, y: number) => (isGrounded ? findDamp(fromCorner, y) : 0.1);

export type Mason = { writer: MeshWriter; node: WallNode; dice: Dice; isGrounded: boolean; openSides: readonly number[] };
/// isBuilt — камінь уливається в сітку стіни: дрібні обрамлення окремими викликами не варті.
type Stone = { name: string; x: number; y: number; z?: number; scale: readonly [x: number, y: number, z: number]; yaw?: number; isProud?: boolean; isBuilt?: boolean };

export function layMasonry(mason: Mason, site: WallSite) {
  const isStone = mason.node.trim === "stone";
  if (isStone) site.ends.forEach((end, index) => layQuoins(mason, index ? 1 : -1, end));
  if (isStone) site.ivySides.forEach((side) => layPlinth(mason, side, site));
  if (mason.node.top === "crenels") layMerlons(mason, site);
  else if (isStone && site.isBareTop) layCoping(mason, site, 1);
}

/// Тон і мох каменю — ті самі, що в муру на цій висоті, тож шов між ними не читається межею.
function layStone({ writer, node, dice, isGrounded, openSides }: Mason, { name, x, y, z = 0, scale, yaw = 0, isProud = false, isBuilt = false }: Stone) {
  const model = findPackedModel(name);
  if (!model) return;
  const tone = STONE_TONES[node.material] ?? STONE_TONES.fieldstone!;
  const wear = mixTint(findWear(y + 0.15), dice.between(0.87, 1.13));
  const tint: Tint = [tone[0] * wear[0] * dice.between(0.98, 1.02), tone[1] * wear[1], tone[2] * wear[2] * dice.between(0.96, 1.02)];
  const growth = dice.roll() < 0.4 || !openSides.length ? 0 : dice.between(0.35, 0.8);
  const dry = z || openSides.length !== 1 ? 0 : yaw ? openSides[0] : -openSides[0];
  writer.use({ layer: "hewn", moss: MOSSLESS + growth * findMoss(isGrounded, Math.max(0, (node.size[0] * M) / 2 - Math.abs(x)), y + 0.15), dry });
  writer.at(x, y, z, () => writer.within(new Matrix4().makeScale(...scale), () => (isBuilt ? writer.embed(model, tint) : writer.place(model, tint, !isProud))), yaw);
}

/// Камінь обрамлення має фаски: ріг поля під ним відступає, щоб бут не визирав у шов.
export const clearFrames = (node: WallNode): WallNode =>
  node.trim === "timber" || isLogWall(node) ? node : { ...node, openings: node.openings.map((opening) => (opening.isSecret ? opening : { ...opening, width: opening.width + 80 })) };

export const pickHewn = (writer: MeshWriter, { material }: WallNode, y: number, shade = 1) =>
  writer.use({ layer: "hewn", tint: mixTint(STONE_TONES[material] ?? STONE_TONES.fieldstone!, findWear(y + 0.15)[0] * shade) });

const findDepth = (node: WallNode, proud = PROUD) => ((node.size[2] * M) / 2 + proud) / HALF_DEPTH;
const pickKind = (dice: Dice, count: number) => 1 + Math.floor(dice.roll() * count);

/// Перший різновид каменю сколотий саме на зовнішньому розі: у рогу він світився б трикутною щілиною.
/// На спільному розі стіни кладуть камінь по черзі: з одного боку видно його довгий бік, з другого — торець.
function layQuoins(mason: Mason, side: 1 | -1, end: WallEnd) {
  if (end === "joined") return;
  const { node, dice } = mason;
  const [length, height] = [node.size[0] * M, node.size[1] * M];
  const rows = Math.max(1, Math.round(height / COURSE));
  for (let row = 0; row < rows; row += 1) {
    const y = (row * height) / rows;
    const shared = end !== "open" && y + COURSE / 2 < end.until * M ? end : null;
    if (shared && row % 2 !== shared.turn) { fillCorner(mason, side, shared, y, height / rows); continue; }
    const isLong = shared !== null || row % 2 === 0;
    const wide = shared ? (shared.width * M + 0.27) / LONG : 1;
    layStone(mason, {
      name: `fortress-quoin-${isLong ? "long" : "short"}-${1 + pickKind(dice, 2)}`, x: side * (length / 2 + (shared ? shared.reach * M : 0) - 0.02), y,
      scale: [wide * dice.between(0.94, 1.08), height / rows / ROW, findDepth(node, PROUD + dice.between(-0.008, 0.008))], yaw: side < 0 ? Math.PI : 0,
    });
  }
}

/// Коли сусідню стіну зрізає камера, на місці її каменю лишається цей: край не стає зубчастим.
function fillCorner({ writer, node }: Mason, side: number, { reach, width }: WallCorner, y: number, high: number) {
  pickHewn(writer, node, y, 0.62);
  writer.box([side * ((node.size[0] * M) / 2 + (reach - width / 2) * M - FILL_INSET), y + high / 2, 0], [width * M, high, node.size[2] * M - FILL_INSET * 2], 0);
}

const findTip = (node: WallNode, side: 1 | -1, end: WallEnd) => side * ((node.size[0] * M) / 2 + (typeof end === "object" ? end.reach * M : 0));

/// Лише другий різновид: перший сколотий згори біля стіни, і за ним видно порожнечу.
function layPlinth(mason: Mason, side: number, { ends }: WallSite) {
  const { node, dice } = mason;
  const gaps = node.openings.filter(({ sill }) => sill * M < PLINTH_TOP).map(({ at, width }) => [(at - width / 2) * M - 0.28, (at + width / 2) * M + 0.28] as const).sort((left, right) => left[0] - right[0]);
  let from = findTip(node, -1, ends[0]) - 0.1;
  for (const [start, end] of [...gaps, [findTip(node, 1, ends[1]) + 0.1, Infinity] as const]) {
    layRow(from, start, 1, (x, wide) => layStone(mason, { name: "fortress-plinth-2", x, y: 0, z: (side * node.size[2] * M) / 2, scale: [wide, dice.between(0.95, 1.05), 1], yaw: side > 0 ? Math.PI : 0 }));
    from = Math.max(from, end);
  }
}

function layCoping(mason: Mason, { ends }: WallSite, high: number) {
  const { node, dice } = mason;
  layRow(findTip(node, -1, ends[0]) - 0.03, findTip(node, 1, ends[1]) + 0.03, 1, (x, wide) =>
    layStone(mason, { isProud: true, name: `fortress-coping-${pickKind(dice, 2)}`, x, y: node.size[1] * M - 0.02, scale: [wide, high * dice.between(0.92, 1.07), findDepth(node, 0.06)], yaw: dice.roll() < 0.5 ? Math.PI : 0 }));
}

/// Зубець на розі спільний: його ставить та стіна, чий камінь лежить у нижньому ряду.
function layMerlons(mason: Mason, site: WallSite) {
  layCoping(mason, site, 0.6);
  const { node, dice } = mason;
  const [left, right] = site.ends.map((end, index) => (index ? 1 : -1) * ((node.size[0] * M) / 2 - (typeof end === "object" ? 0 : 0.45)));
  const count = Math.max(1, Math.round((right - left) / MERLON_STEP));
  for (let index = 0; index <= count; index += 1) {
    const end = index === 0 ? site.ends[0] : index === count ? site.ends[1] : null;
    if (typeof end === "object" && end?.turn === 1) continue;
    layStone(mason, { isProud: true, name: `fortress-merlon-${pickKind(dice, 2)}`, x: left + ((right - left) * index) / count, y: node.size[1] * M, scale: [(right - left) / count / MERLON_STEP, dice.between(0.96, 1.03), findDepth(node, -0.01)], yaw: dice.roll() < 0.5 ? Math.PI : 0 });
  }
}

export function frameOpening(mason: Mason, opening: WallOpening) {
  const { node, dice } = mason;
  const [x, w, h, sill, deep] = [opening.at * M, opening.width * M, opening.height * M, opening.sill * M, findDepth(node, 0.035)];
  const rows = Math.max(1, Math.round(h / JAMB_ROW));
  for (const side of [-1, 1]) for (let row = 0; row < rows; row += 1)
    layStone(mason, { isBuilt: true, name: (row + (side > 0 ? 1 : 0)) % 2 ? "fortress-jamb-long" : "fortress-jamb-short", x: x + side * (w / 2 - REVEAL), y: sill + (row * h) / rows, scale: [dice.between(0.9, 1.12), h / rows / JAMB_ROW, deep], yaw: side < 0 ? Math.PI : 0 });
  const top = sill + h;
  /// У вузькій бійниці клинці арки стиснуло б у тріски: там лежить один камінь.
  if (w < 0.6) layStone(mason, { isBuilt: true, name: `fortress-quoin-long-${pickKind(dice, 3)}`, x: x + w / 2 + 0.2, y: top - REVEAL, scale: [(w + 0.4) / LONG, 1, deep] });
  else {
    const scale = [w, Math.min(1.6, Math.max(1, w)), deep] as const;
    layStone(mason, { isBuilt: true, name: "fortress-arch", x, y: top - REVEAL, scale });
    if (opening.kind !== "window") layStone(mason, { isBuilt: true, name: "fortress-keystone", x, y: top - REVEAL, scale });
  }
}

/// На середньому рівні верх каменю спадає назовні вже від вікна; нижче він пірнув би в мур.
const SILL_RISE = 0.05;
export const laySill = (mason: Mason, opening: WallOpening, outward: number) =>
  layStone(mason, { isBuilt: true, name: "fortress-sill", x: opening.at * M, y: opening.sill * M + SILL_RISE, scale: [opening.width * M + 0.3, 1, findDepth(mason.node, 0.05)], yaw: outward > 0 ? Math.PI : 0 });

/// Ділить відрізок на рівні камені, найближчі до бажаної довжини.
function layRow(from: number, to: number, step: number, lay: (x: number, wide: number) => void) {
  if (to - from < 0.25) return;
  const count = Math.max(1, Math.round((to - from) / step));
  for (let index = 0; index < count; index += 1) lay(from + ((to - from) * (index + 0.5)) / count, (to - from) / count / step);
}
