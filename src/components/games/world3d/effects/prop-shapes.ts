import { BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, IcosahedronGeometry, LatheGeometry, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BRAMBLE_CANES, BRAMBLE_SPIKES, findClodBump, listCloudPuffs, LOAF, traceCloudWord, traceLip, traceSlash, type CloudWord, type PlateShape, type PropForm } from "@/rules/world3d/spells/prop-forms";

/// Номер частини читає шейдер: тіло, оздоба, жарина, руків'я, скло.
const ROLES = { main: 0, trim: 1, heart: 2, grip: 3, pane: 4 };
type Role = keyof typeof ROLES;
type Part = [Role, BufferGeometry];
type Point = readonly [number, number, number];
/// Дрібніша сітка — дрібніші уламки, коли річ розлітається.
const CELL = 0.19;
const TURN = Math.PI * 2;

/// Одна форма на всі екземпляри: вістря вгору, лице вперед, найдовша сторона — 1. Накладка на тіло натомість займає куб 1×1×1.
export function shapeProp(form: PropForm | PlateShape): BufferGeometry {
  const shape = mergeGeometries(SHAPES[form]().map(([role, part]) => markRole(part, ROLES[role])))!;
  fitToUnit(shape, PLATES.has(form));
  return markCells(shape);
}
const PLATES = new Set<string>(["plate", "slab", "bark", "collar", "clamp"] satisfies PlateShape[]);

const SHAPES: Record<PropForm | PlateShape, () => Part[]> = {
  sword: () => [["main", loft([[0, 0.052, 0.013], [0.5, 0.045, 0.011], [0.66, 0.036, 0.009], [0.76, 0, 0]], 0.2)], ["trim", bar(0.26, 0.032, 0.04).translate(0, 0.185, 0)], ["trim", ball(0.026).translate(0.13, 0.185, 0)], ["trim", ball(0.026).translate(-0.13, 0.185, 0)], ["grip", wrapGrip(0.16, 0.017).translate(0, 0.09, 0)], ["trim", ball(0.033)]],
  dagger: () => [["main", loft([[0, 0.062, 0.022], [0.16, 0.08, 0.026], [0.42, 0.056, 0.02], [0.66, 0, 0]], 0.26)], ["trim", bar(0.27, 0.042, 0.06).translate(0, 0.245, 0)], ["grip", wrapGrip(0.21, 0.03).translate(0, 0.125, 0)], ["trim", ball(0.05)]],
  arrow: () => [["grip", rod(0.8, 0.0085, 0.0085).translate(0, 0.42, 0)], ["main", loft([[0, 0.012, 0.012], [0.015, 0.036, 0.007], [0.13, 0, 0]], 0.82)], ...[0, 1, 2].map((at): Part => ["trim", cutPlate([[0, 0.03], [0.05, 0.06], [0.05, 0.2], [0, 0.25]], 0.003).rotateY((at / 3) * TURN)])],
  spear: () => [["grip", rod(0.78, 0.0125, 0.014).translate(0, 0.39, 0)], ["trim", rod(0.05, 0.02, 0.017).translate(0, 0.79, 0)], ["main", loft([[0, 0.012, 0.012], [0.05, 0.042, 0.011], [0.2, 0, 0]], 0.81)]],
  hammer: () => [["grip", rod(0.78, 0.036, 0.042).translate(0, 0.39, 0)], ["trim", ball(0.06)], ["trim", rod(0.05, 0.05, 0.05).translate(0, 0.3, 0)], ["trim", rod(0.05, 0.05, 0.05).translate(0, 0.52, 0)], ["main", bar(0.3, 0.16, 0.16).translate(0.02, 0.84, 0)], ["trim", bar(0.045, 0.2, 0.2).translate(0.18, 0.84, 0)], ["trim", bar(0.06, 0.19, 0.19).translate(0, 0.84, 0)], ["main", loft([[0, 0.07, 0.06], [0.2, 0, 0]], 0).rotateZ(Math.PI / 2).translate(-0.12, 0.84, 0)], ["main", loft([[0, 0.03, 0.03], [0.1, 0, 0]], 0.92)]],
  scythe: () => [["grip", tube([[0, 0, 0], [0.03, 0.35, 0], [-0.02, 0.7, 0], [0.02, 0.98, 0]], 0.014)], ["grip", rod(0.13, 0.011, 0.011).rotateX(Math.PI / 2).translate(0.02, 0.5, 0.06)], ["trim", rod(0.08, 0.024, 0.024).translate(0.02, 0.96, 0)], ["main", sickle(0.55, [-0.03, 1.2], 0.1).translate(0.02, 0.41, 0)]],
  shield: () => [["main", shell(14, 14, placeHeater(1), 0.03)], ["trim", heaterRim()], ["trim", ball(0.09).scale(1, 1, 0.55).translate(0, 0.06, 0.13)]],
  clod: () => [["main", breakClod()]],
  parcel: () => [["main", bar(0.92, 0.6, 0.68)], ...[[0.06, 0.63, 0.71], [0.95, 0.06, 0.71], [0.95, 0.63, 0.06]].map(([width, height, depth]): Part => ["trim", bar(width, height, depth)]), ...[-1, 1].map((side): Part => ["trim", hoop(0.08, 0.022).rotateZ(side * 0.7).translate(side * 0.07, 0.36, 0.06)])],
  chain: () => [-0.33, -0.11, 0.11, 0.33].map((height, at): Part => ["main", hoop(0.11, 0.036).scale(1, 1.5, 1).rotateY((at % 2) * (Math.PI / 2)).translate(0, height, 0)]),
  padlock: () => [["main", bar(0.68, 0.5, 0.24).translate(0, -0.22, 0)], ["trim", tube([[-0.21, 0.02, 0], [-0.22, 0.3, 0], [0, 0.46, 0], [0.22, 0.3, 0], [0.21, 0.02, 0]], 0.065)], ["trim", ball(0.07).translate(0, -0.18, 0.12)], ["trim", bar(0.045, 0.14, 0.02).translate(0, -0.28, 0.125)], ...[-0.44, -0.01].map((height): Part => ["trim", bar(0.72, 0.055, 0.28).translate(0, height, 0)])],
  "cloud-a": () => puffWord("cloud-a"),
  "cloud-be": () => puffWord("cloud-be"),
  "cloud-ve": () => puffWord("cloud-ve"),
  cage: () => [
    ...ringOf(8, (turn): Part[] => [["main", rod(0.66, 0.013, 0.013).translate(0, 0, 0.3).rotateY(turn)], ["main", tube([[0, 0.33, 0.3], [0, 0.46, 0.19], [0, 0.5, 0]], 0.013).rotateY(turn)]]),
    ["trim", turnProfile([[0, -0.38], [0.33, -0.38], [0.33, -0.33], [0, -0.33]], 24)], ["trim", hoop(0.3, 0.022).rotateX(Math.PI / 2).translate(0, 0.33, 0)], ["trim", hoop(0.065, 0.016).translate(0, 0.56, 0)],
  ],
  sunder: () => [
    ...[bar(0.11, 0.44, 0.11).translate(0, 0.22, 0), bar(0.095, 0.34, 0.095).rotateZ(-0.85).translate(0.12, 0.27, 0)].map((half): Part => ["main", half.rotateZ(0.16).translate(-0.05, 0.035, 0)]),
    ...[bar(0.11, 0.44, 0.11).translate(0, -0.22, 0), bar(0.095, 0.34, 0.095).rotateZ(0.85).translate(0.12, -0.27, 0)].map((half): Part => ["main", half.rotateZ(0.16).translate(0.05, -0.035, 0)]),
    ...[-0.13, 0.02, 0.15].map((across, at): Part => ["trim", splinter([[-0.06, 0.004], [0, 0.028], [0.06, 0.004]], 4).rotateZ(1.2 + at * 0.4).translate(across, at % 2 ? 0.03 : -0.02, 0)]),
  ],
  ray: () => [["main", splinter([[-0.5, 0.003], [0.18, 0.042], [0.5, 0.001]], 5)]],
  shard: () => [["main", splinter([[-0.5, 0.02], [-0.22, 0.13], [0.16, 0.16], [0.5, 0]], 5)]],
  star: () => [["main", burst(4, 0.5, 0.115, 0.1)], ["main", burst(4, 0.34, 0.08, 0.07).rotateY(Math.PI / 2)]],
  thorn: () => [["main", tube([[0, 0, 0], [0.02, 0.35, 0.01], [0.09, 0.72, 0.02], [0.24, 1, 0.03]], 0.1, true, 0.3)], ["trim", tube([[0.03, 0.42, 0.01], [-0.06, 0.51, 0], [-0.14, 0.55, 0]], 0.032, true)]],
  orb: () => [["main", new IcosahedronGeometry(0.5, 4)]],
  snowball: () => [["main", packSnow()]],
  coin: () => [["main", turnProfile([[0, 0.035], [0.4, 0.035], [0.42, 0.055], [0.485, 0.055], [0.5, 0.04], [0.5, -0.04], [0.485, -0.055], [0.42, -0.055], [0.4, -0.035], [0, -0.035]], 40).rotateX(Math.PI / 2)], ["trim", burst(8, 0.27, 0.13, 0.05).translate(0, 0, 0.035)], ["trim", burst(8, 0.27, 0.13, 0.05).translate(0, 0, -0.035)]],
  lens: () => [["pane", new SphereGeometry(0.43, 32, 20).scale(1, 1, 0.2)], ["trim", hoop(0.45, 0.04)], ["trim", hoop(0.45, 0.02).translate(0, 0, 0.035)]],
  mask: () => [
    ["main", shell(32, 48, placeFace, 0.035)], ["pane", ball(1).scale(0.1, 0.013, 0.02).translate(0, -0.25, 0.268)],
    ...[-1, 1].map((side): Part => ["pane", ball(1).scale(0.07, 0.034, 0.02).rotateZ(side * 0.2).rotateY(side * 0.42).translate(side * 0.15, 0.078, 0.214)]),
  ],
  jug: () => [["main", turnProfile([[0, 0], [0.16, 0], [0.18, 0.03], [0.27, 0.22], [0.29, 0.38], [0.22, 0.58], [0.12, 0.7], [0.11, 0.8], [0.16, 0.9], [0.14, 0.9], [0.09, 0.8], [0.1, 0.69], [0.2, 0.56], [0, 0.1]], 28)], ["trim", tube([[0.13, 0.84, 0], [0.33, 0.86, 0], [0.4, 0.62, 0], [0.27, 0.42, 0]], 0.028)], ["trim", hoop(0.285, 0.014).rotateX(Math.PI / 2).translate(0, 0.42, 0)]],
  crown: () => [["main", shell(80, 6, placeCrown, -0.028)], ["trim", hoop(0.475, 0.024).rotateX(Math.PI / 2).translate(0, 0.02, 0)], ["trim", hoop(0.488, 0.017).rotateX(Math.PI / 2).translate(0, 0.13, 0)], ...ringOf(4, (turn): Part[] => [["heart", new IcosahedronGeometry(0.065, 1).scale(0.8, 1.25, 0.6).translate(0, 0.09, 0.5).rotateY(turn)]])],
  dial: () => [["main", turnProfile([[0, 0.02], [0.44, 0.02], [0.45, 0.05], [0.49, 0.05], [0.5, 0], [0.49, -0.05], [0, -0.05]], 48).rotateX(Math.PI / 2)], ...ringOf(12, (turn, at): Part[] => [["trim", bar(at % 3 ? 0.012 : 0.03, at % 3 ? 0.05 : 0.09, 0.02).translate(0, 0.38, 0.03).rotateZ(turn)]]), ["trim", ball(0.03).translate(0, 0, 0.03)]],
  pointer: () => [["main", cutPlate([[-0.02, 0.02], [-0.018, 0.55], [-0.06, 0.66], [-0.02, 0.76], [0, 1], [0.02, 0.76], [0.06, 0.66], [0.018, 0.55], [0.02, 0.02]], 0.02)], ["trim", turnProfile([[0, 0.028], [0.05, 0.028], [0.06, 0], [0.05, -0.028], [0, -0.028]], 20).rotateX(Math.PI / 2)]],
  crescent: () => [["main", sickle(0.5, [0.25, 2.7], 0.17)]],
  page: () => [["main", shell(10, 14, (u, v) => [(u - 0.5) * 0.72, v - 0.5, findPageBend(u, v)], 0.006)], ...Array.from({ length: 9 }, (_, row): Part => ["trim", shell(8, 1, (u, v) => { const [across, up] = [0.13 + u * (row % 3 === 2 ? 0.48 : 0.74), 0.16 + row * 0.08 + v * 0.02]; return [(across - 0.5) * 0.72, up - 0.5, findPageBend(across, up) + 0.006]; }, 0.001)])],
  bell: () => [["main", turnProfile([[0, 0.8], [0.1, 0.79], [0.18, 0.73], [0.215, 0.6], [0.24, 0.36], [0.3, 0.17], [0.4, 0.04], [0.41, 0], [0.36, 0], [0.26, 0.16], [0.2, 0.36], [0.17, 0.6], [0, 0.72]], 40)], ["trim", hoop(0.31, 0.014).rotateX(Math.PI / 2).translate(0, 0.17, 0)], ["trim", hoop(0.226, 0.012).rotateX(Math.PI / 2).translate(0, 0.52, 0)], ["trim", hoop(0.07, 0.026).translate(0, 0.86, 0)], ["trim", rod(0.6, 0.012, 0.012).translate(0, 0.32, 0)], ["trim", ball(0.065).translate(0, 0.01, 0)]],
  banner: () => [["grip", rod(1, 0.011, 0.013).translate(0, 0.5, -0.03)], ["trim", loft([[0, 0.012, 0.012], [0.02, 0.025, 0.01], [0.09, 0, 0]], 1).translate(0, 0, -0.03)], ["grip", rod(0.46, 0.009, 0.009).rotateZ(Math.PI / 2).translate(0, 0.93, -0.012)], ["main", shell(14, 18, (u, v) => [(u - 0.5) * 0.42, 0.93 - v * (0.6 - 0.14 * (1 - Math.abs(u - 0.5) * 2)), Math.sin(u * 11) * 0.012 * (0.3 + v)], 0.006)], ["trim", burst(8, 0.12, 0.05, 0.02).translate(0, 0.68, 0.012)]],
  log: () => [28, -32].flatMap((turn, layer): Part[] => [
    ["main", rod(1, 0.065, 0.085).rotateZ(Math.PI / 2).rotateY((turn * Math.PI) / 180).translate(0, layer * 0.11, 0)],
    ...[-0.505, 0.505].map((end): Part => ["trim", rod(0.012, 0.06, 0.06).rotateZ(Math.PI / 2).translate(end, 0, 0).rotateY((turn * Math.PI) / 180).translate(0, layer * 0.11, 0)]),
  ]),
  quiver: () => [
    ["main", turnProfile([[0, 0], [0.11, 0], [0.135, 0.06], [0.16, 0.98], [0.138, 0.98], [0.115, 0.12], [0, 0.12]], 18)],
    ...([[0.13, 0.07], [0.147, 0.56], [0.162, 0.95]] as const).map(([reach, up]): Part => ["trim", hoop(reach, 0.017).rotateX(Math.PI / 2).translate(0, up, 0)]),
    ["trim", tube([[-0.13, 0.12, 0.02], [-0.24, 0.45, 0.03], [-0.22, 0.72, 0.02], [-0.16, 0.93, 0]], 0.014)],
  ],
  candle: () => [["main", turnProfile([[0, 0], [0.14, 0], [0.14, 0.05], [0.12, 0.06], [0.12, 0.66], [0.1, 0.7], [0.05, 0.67], [0, 0.67]], 20)], ["grip", rod(0.07, 0.008, 0.008).translate(0, 0.7, 0)], ["heart", turnProfile([[0, 0], [0.045, 0.05], [0.05, 0.1], [0.025, 0.2], [0, 0.27]], 14).translate(0, 0.72, 0)]],
  seal: () => [["main", jitter(turnProfile([[0, 0.02], [0.34, 0.02], [0.37, 0.06], [0.45, 0.06], [0.5, 0], [0.45, -0.05], [0, -0.05]], 26).rotateX(Math.PI / 2), 0.02)], ["trim", burst(6, 0.27, 0.12, 0.05).translate(0, 0, 0.02)]],
  /// Кайдани: важкий обруч із накладними пластинами, замком і жаринами в заклепках.
  ring: () => [
    ["main", turnProfile([[0.4, -0.075], [0.455, -0.095], [0.475, -0.05], [0.475, 0.05], [0.455, 0.095], [0.4, 0.075], [0.4, -0.075]], 40)],
    ...ringOf(5, (turn, at): Part[] => [["trim", bar(at ? 0.15 : 0.24, at ? 0.25 : 0.33, 0.085).translate(0, 0, 0.46).rotateY(turn)], ["heart", ball(at ? 0.026 : 0.05).scale(1, 1, 0.6).translate(0, 0, 0.505).rotateY(turn)]]),
  ],
  scales: () => [["main", rod(0.86, 0.014, 0.02).translate(0, 0.43, 0)], ["main", turnProfile([[0, 0.05], [0.05, 0.04], [0.17, 0.02], [0.18, 0], [0, 0]], 24)], ["trim", ball(0.03).translate(0, 0.9, 0)], ["main", tube([[-0.42, 0.76, 0], [-0.2, 0.84, 0], [0, 0.82, 0], [0.2, 0.84, 0], [0.42, 0.76, 0]], 0.013)], ...[-0.42, 0.42].flatMap((side): Part[] => [["trim", turnProfile([[0, 0], [0.09, 0.012], [0.14, 0.05], [0.13, 0.05], [0.085, 0.022], [0, 0.012]], 24).translate(side, 0.34, 0)], ...ringOf(3, (turn): Part[] => [["trim", tube([[side, 0.76, 0], [side + Math.sin(turn) * 0.133, 0.385, Math.cos(turn) * 0.133]], 0.004)]])])],
  rune: () => [["main", bar(0.09, 1, 0.09)], ["main", bar(0.085, 0.42, 0.085).rotateZ(-0.85).translate(0.16, 0.3, 0)], ["main", bar(0.085, 0.42, 0.085).rotateZ(-0.85).translate(0.16, 0.02, 0)]],
  chevron: () => [["main", cutPlate([[-0.11, 0], [-0.11, 0.52], [-0.28, 0.52], [0, 1], [0.28, 0.52], [0.11, 0.52], [0.11, 0]], 0.07)]],
  bone: () => [["main", turnProfile([[0, -0.4], [0.06, -0.38], [0.045, -0.25], [0.036, 0], [0.045, 0.25], [0.06, 0.38], [0, 0.4]], 14)], ...[0.42, -0.42].flatMap((up) => [0.05, -0.05].map((side): Part => ["main", ball(0.072).translate(side, up, 0)]))],
  /// Половина обруча: дві такі, зійшовшись із боків, замикаються застібками.
  band: () => [["main", bendHalf([-0.06, 0.06], 0.482, 0.03)], ...[-0.067, 0.052].map((low): Part => ["trim", bendHalf([low, low + 0.015], 0.5, 0.05)]), ...[-1, 1].map((side): Part => ["trim", bar(0.055, 0.16, 0.07).translate(side * 0.475, 0, 0.035)])],
  "upper-lip": () => [["main", shapeLip(true)]],
  "lower-lip": () => [["main", shapeLip(false)]],
  loaf: () => [["main", bakeLoaf()], ...LOAF.slashes.map((middle): Part => ["trim", tube(traceSlash(middle), 0.026)])],
  scroll: () => [["main", shell(10, 14, (u, v) => [(u - 0.5) * 0.68, (v - 0.5) * 0.92, Math.sin(u * 2.6 + 0.2) * 0.05 + 0.07 * Math.sin(v * Math.PI)], 0.012)], ...[-0.47, 0.47].flatMap((up): Part[] => [["grip", rod(0.86, 0.09, 0.09).rotateZ(Math.PI / 2).translate(0, up, 0)], ["trim", ball(0.075).translate(-0.45, up, 0)], ["trim", ball(0.075).translate(0.45, up, 0)]])],
  bramble: () => [...BRAMBLE_CANES.map((cane): Part => ["main", tube(cane, 0.045, true, 0, [10, 5])]), ...BRAMBLE_SPIKES.map((spike): Part => ["trim", tube(spike, 0.024, true, 0, [2, 4])])],

  plate: () => [["main", shell(16, 14, (u, v) => placeBreast(u, v, 1), 0.07)], ["trim", shell(16, 2, (u, v) => raise(placeBreast(u, v * 0.1, 1.04), 0.03), 0.06)], ["trim", shell(16, 2, (u, v) => raise(placeBreast(u, 0.9 + v * 0.1, 1.04), 0.03), 0.06)], ["trim", shell(2, 14, (u, v) => raise(placeBreast(0.47 + u * 0.06, v, 1), 0.035), 0.05)]],
  slab: () => [["main", hewBlock(1, 0.8, 1)], ["main", hewBlock(0.62, 0.5, 0.7).rotateY(0.4).translate(-0.1, 0.42, 0.05)]],
  bark: () => [["main", shell(12, 16, placeBark, 0.16)]],
  collar: () => [["main", turnProfile([[0.5, -0.38], [0.46, -0.2], [0.36, 0], [0.34, 0.3], [0.38, 0.48], [0.35, 0.5], [0.31, 0.3], [0.33, 0], [0.43, -0.22], [0.47, -0.4]], 44)], ["trim", hoop(0.485, 0.028).rotateX(Math.PI / 2).translate(0, -0.38, 0)], ["trim", hoop(0.365, 0.024).rotateX(Math.PI / 2).translate(0, 0.49, 0)], ["trim", hoop(0.365, 0.016).rotateX(Math.PI / 2).translate(0, 0.02, 0)], ...ringOf(10, (turn): Part[] => [["trim", ball(0.028).translate(0, -0.2, 0.47).rotateY(turn)]])],
  clamp: () => [["main", shell(40, 4, (u, v) => { const turn = 0.32 + u * (TURN - 0.64); return [Math.sin(turn) * 0.42, v - 0.5, Math.cos(turn) * 0.42]; }, -0.08)], ...[0.36, -0.36].map((turn): Part => ["trim", bar(0.13, 1.15, 0.2).translate(0, 0, 0.44).rotateY(turn)]), ["trim", rod(0.42, 0.045, 0.045).rotateZ(Math.PI / 2).translate(0, 0, 0.47)], ["heart", ball(0.075).translate(0, 0, 0.5)]],
};

const ringOf = (count: number, build: (turn: number, at: number) => Part[]) => Array.from({ length: count }, (_, at) => build((at / count) * TURN, at)).flat();
const shapeLip = (isUpper: boolean) => joinRings(Array.from({ length: 25 }, (_, row) => {
  const { at: [x, y, z], radius } = traceLip(isUpper, row / 24);
  return Array.from({ length: 12 }, (_, side): Point => [x, y + Math.sin((side / 12) * TURN) * radius, z + Math.cos((side / 12) * TURN) * radius]);
}));
const ball = (radius: number) => new SphereGeometry(radius, 16, 12);
function bakeLoaf(): BufferGeometry {
  const shape = new SphereGeometry(1, 28, 18).scale(...LOAF.half);
  const spots = shape.getAttribute("position");
  for (let at = 0; at < spots.count; at += 1) spots.setY(at, Math.max(LOAF.floor, spots.getY(at)));
  shape.computeVertexNormals();
  return shape;
}
/// Грудка, стиснута в жмені: вм'ятини від пальців і нерівні боки.
const puffWord = (word: CloudWord): Part[] => [["main", tube(traceCloudWord(word).map(([x, y]) => [x, y, 0]), 0.0062, false, 0, [160, 6])], ...listCloudPuffs(word).map(({ x, y, z, radius }): Part => ["main", new IcosahedronGeometry(radius, 2).translate(x, y, z)])];

function breakClod(): BufferGeometry {
  const shape = new IcosahedronGeometry(0.5, 1);
  const spots = shape.getAttribute("position");
  for (let at = 0; at < spots.count; at += 1) {
    const spot = new Vector3().fromBufferAttribute(spots, at);
    spot.multiplyScalar(findClodBump(spot.x, spot.y, spot.z)).y *= 0.75;
    spots.setXYZ(at, spot.x, spot.y, spot.z);
  }
  shape.computeVertexNormals();
  return shape;
}

function packSnow(): BufferGeometry {
  const shape = new IcosahedronGeometry(0.5, 3);
  const spots = shape.getAttribute("position");
  for (let at = 0; at < spots.count; at += 1) {
    const spot = new Vector3().fromBufferAttribute(spots, at);
    const { x, y, z } = spot;
    spot.multiplyScalar(1 + 0.16 * Math.sin(x * 7 + 1) * Math.sin(y * 8 + 2) + 0.1 * Math.sin(z * 11 + x * 6) + 0.05 * Math.sin(y * 23 + z * 19));
    spots.setXYZ(at, spot.x, spot.y, spot.z);
  }
  return shape;
}
const rod = (length: number, top: number, bottom: number) => new CylinderGeometry(top, bottom, length, 12);
const hoop = (radius: number, thick: number) => new TorusGeometry(radius, thick, 10, 48);
const turnProfile = (points: readonly (readonly [number, number])[], around: number) => new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), around);
const raise = ([x, y, z]: Point, by: number): Point => [x, y, z + by];

/// Брусок зі зрізаними ребрами: рівне ребро не ловить світла й виглядає пластиковим.
function bar(width: number, height: number, depth: number): BufferGeometry {
  const cut = Math.min(width, height, depth) * 0.16;
  return cutPlate([[-width / 2, -height / 2], [width / 2, -height / 2], [width / 2, height / 2], [-width / 2, height / 2]], depth, cut);
}

function cutPlate(points: readonly (readonly [number, number])[], depth: number, bevel = depth * 0.3): BufferGeometry {
  const outline = new Shape(points.map(([x, y]) => new Vector2(x, y)));
  const shape = new ExtrudeGeometry(outline, { depth: depth - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 10 });
  return shape.translate(0, 0, bevel - depth / 2);
}

function wrapGrip(length: number, radius: number): BufferGeometry {
  const rows = 9;
  return turnProfile(Array.from({ length: rows * 2 + 1 }, (_, at) => [radius * (at % 2 ? 1 : 0.86), (at / (rows * 2) - 0.5) * length] as const), 14);
}

const bendHalf = ([low, high]: readonly [number, number], reach: number, thick: number) => shell(40, 2, (u, v) => {
  const turn = (u - 0.5) * Math.PI;
  return [Math.sin(turn) * reach, low + v * (high - low), Math.cos(turn) * reach * 0.86];
}, thick);

/// Лезо: ромб у перерізі, з ребром посередині. Рівень — [висота, півширина, півтовщина].
function loft(rings: readonly (readonly [number, number, number])[], from: number): BufferGeometry {
  const corners = rings.map(([y, wide, deep]): Point[] => [[wide, y + from, 0], [0, y + from, deep], [-wide, y + from, 0], [0, y + from, -deep]]);
  return joinRings(corners);
}

/// Скалка з нерівними гранями; рівень — [висота, радіус].
function splinter(rings: readonly (readonly [number, number])[], sides: number): BufferGeometry {
  return joinRings(rings.map(([y, radius], row) => Array.from({ length: sides }, (_, at): Point => {
    const turn = (at / sides) * TURN + row * 0.35;
    const girth = radius * (0.7 + 0.6 * hash(at * 7 + row * 3));
    return [Math.sin(turn) * girth, y + (radius && row ? (hash(at + row * 11) - 0.5) * 0.16 : 0), Math.cos(turn) * girth * 0.8];
  })));
}

function joinRings(rings: readonly Point[][]): BufferGeometry {
  const sides = rings[0].length;
  const spots: Point[] = [];
  for (let row = 0; row + 1 < rings.length; row += 1) for (let at = 0; at < sides; at += 1) {
    const [low, lowNext, high, highNext] = [rings[row][at], rings[row][(at + 1) % sides], rings[row + 1][at], rings[row + 1][(at + 1) % sides]];
    spots.push(low, lowNext, high, lowNext, highNext, high);
  }
  for (let at = 1; at + 1 < sides; at += 1) spots.push(rings[0][0], rings[0][at + 1], rings[0][at]);
  return buildFlat(spots);
}

function buildFlat(spots: readonly Point[]): BufferGeometry {
  const shape = new BufferGeometry();
  shape.setAttribute("position", new BufferAttribute(new Float32Array(spots.flat()), 3));
  shape.computeVertexNormals();
  return shape;
}

/// Зірка з ребрами: промені сходяться до двох вершин, спереду й ззаду.
function burst(rays: number, long: number, short: number, deep: number): BufferGeometry {
  const spots: Point[] = [];
  const rim = Array.from({ length: rays * 2 }, (_, at): Point => { const reach = at % 2 ? short : long; return [Math.sin((at / rays) * Math.PI) * reach, Math.cos((at / rays) * Math.PI) * reach, 0]; });
  rim.forEach((point, at) => [deep, -deep].forEach((z) => spots.push([0, 0, z], point, rim[(at + 1) % rim.length])));
  return buildFlat(spots);
}

function tube(points: readonly Point[], radius: number, isTapered = false, swellsBy = 0, [along, around] = [18, 10]): BufferGeometry {
  const curve = new CatmullRomCurve3(points.map((point) => new Vector3(...point)));
  const shape = new TubeGeometry(curve, along, radius, around);
  if (!isTapered) return shape;
  const spots = shape.getAttribute("position");
  for (let at = 0; at < spots.count; at += 1) {
    const share = Math.floor(at / (around + 1)) / along;
    const middle = curve.getPointAt(share);
    const spot = new Vector3().fromBufferAttribute(spots, at).sub(middle).multiplyScalar((1 - share) ** 0.8 * (swellsBy ? Math.min(1, share / swellsBy) ** 0.7 : 1)).add(middle);
    spots.setXYZ(at, spot.x, spot.y, spot.z);
  }
  shape.computeVertexNormals();
  return shape;
}

/// Серп: товстий обух, тонке лезо, вістря на кінці.
function sickle(radius: number, [from, to]: readonly [number, number], thickest: number): BufferGeometry {
  const steps = 20;
  const rings = Array.from({ length: steps + 1 }, (_, at): Point[] => {
    const share = at / steps;
    const turn = from + share * (to - from);
    const wide = Math.sin(Math.PI * Math.min(1, share * 0.94 + 0.06)) ** 0.75 * thickest + 0.002;
    const place = (away: number, z: number): Point => [Math.sin(turn) * away, Math.cos(turn) * away, z];
    return [place(radius - wide, 0), place(radius - wide * 0.3, thickest * 0.13), place(radius, 0), place(radius - wide * 0.3, -thickest * 0.13)];
  });
  return joinRings(rings);
}

/// Вигнутий лист із товщиною: лице, зворот і торець. place дістає частки 0..1.
function shell(across: number, along: number, place: (u: number, v: number) => Point, thick: number): BufferGeometry {
  const spots = Array.from({ length: (across + 1) * (along + 1) }, (_, at) => place((at % (across + 1)) / across, Math.floor(at / (across + 1)) / along));
  const faces: number[] = [];
  const edges = new Map<string, [number, number]>();
  for (let row = 0; row < along; row += 1) for (let column = 0; column < across; column += 1) {
    const at = row * (across + 1) + column;
    const corners = [at, at + 1, at + across + 2, at + across + 1];
    faces.push(corners[0], corners[1], corners[3], corners[1], corners[2], corners[3]);
    corners.forEach((from, index) => { const to = corners[(index + 1) % 4]; if (!edges.delete(`${to}-${from}`)) edges.set(`${from}-${to}`, [from, to]); });
  }
  const sheet = new BufferGeometry();
  sheet.setAttribute("position", new BufferAttribute(new Float32Array(spots.flat()), 3));
  sheet.setIndex(faces);
  sheet.computeVertexNormals();
  const normals = sheet.getAttribute("normal");
  const isInside = spots[0][2] * normals.getZ(0) + spots[0][0] * normals.getX(0) < 0 ? -1 : 1;
  const behind = spots.map(([x, y, z], at): Point => [x - normals.getX(at) * thick * isInside, y - normals.getY(at) * thick * isInside, z - normals.getZ(at) * thick * isInside]);
  const back = sheet.clone();
  back.setAttribute("position", new BufferAttribute(new Float32Array(behind.flat()), 3));
  const rim = [...edges.values()].flatMap(([from, to]) => [spots[from], spots[to], behind[to], spots[from], behind[to], behind[from]]);
  return mergeGeometries([sheet, back].map(strip).concat(strip(buildFlat(rim))))!;
}

function placeHeater(reach: number) {
  return (u: number, v: number): Point => {
    const down = 1 - v;
    const wide = 0.4 * (down < 0.45 ? 1 : Math.sqrt(Math.max(0, 1 - ((down - 0.45) / 0.55) ** 2))) * reach;
    const x = (u - 0.5) * 2 * wide;
    return [x, (v - 0.5) * reach, 0.13 - x * x * 0.75 - (v - 0.5) ** 2 * 0.2];
  };
}
function heaterRim(): BufferGeometry {
  const place = placeHeater(1);
  const steps = 14;
  const side = (u: number) => Array.from({ length: steps }, (_, at) => place(u, 1 - at / steps)!);
  const points = [...side(0), place(0.5, 0)!, ...side(1).reverse(), place(0.75, 1)!, place(0.5, 1)!, place(0.25, 1)!];
  return new TubeGeometry(new CatmullRomCurve3(points.map((point) => new Vector3(...point)), true, "catmullrom", 0.2), 90, 0.024, 8, true);
}

/// Лице без особи: чоло, надбрівʼя, ніс, вилиці, порожні очниці й розріз рота.
function placeFace(u: number, v: number): Point {
  const [x, y] = [(u - 0.5) * 2, (v - 0.5) * 2];
  const wide = 0.36 * Math.sqrt(Math.max(0, 1 - Math.abs(y) ** 2.4)) * (y < 0 ? 1 - 0.28 * y * y : 1);
  const aside = Math.abs(x);
  const nose = y < 0.24 && y > -0.24 ? Math.exp(-((x / 0.13) ** 2)) * 0.13 * ((0.24 - y) / 0.48) ** 0.8 * Math.min(1, (y + 0.24) / 0.05) : 0;
  const brow = Math.exp(-(((y - 0.31 + aside * 0.1) / 0.07) ** 2)) * 0.028 * (aside < 0.8 ? 1 : 0);
  const cheek = Math.exp(-(((aside - 0.5) / 0.22) ** 2) - ((y + 0.12) / 0.18) ** 2) * 0.03;
  const socket = Math.exp(-(((aside - 0.42) / 0.2) ** 2) - ((y - 0.15) / 0.1) ** 2) * 0.045;
  return [x * wide, y * 0.5, 0.3 * (1 - x * x) * Math.sqrt(1 - y * y * 0.62) + nose + brow + cheek - socket];
}

/// Обід із десятьма гострими зубцями різної висоти, трохи розхиленими назовні.
function placeCrown(u: number, v: number): Point {
  const turn = u * TURN;
  const tooth = Math.abs(((u * 10 + 0.5) % 1) - 0.5) * 2;
  const top = 0.18 + (0.3 + 0.26 * hash(Math.floor(u * 10 + 0.5) % 10)) * (1 - tooth) ** 1.7;
  const y = v * top;
  const radius = 0.47 + y * y * 0.4;
  return [Math.sin(turn) * radius, y, Math.cos(turn) * radius];
}

const findPageBend = (u: number, v: number) => Math.sin(u * 2.6 + 0.2) * 0.07 + (v - 0.5) ** 2 * 0.3 - (u - 0.5) * (v - 0.5) * 0.12;

/// Опукла пластина з ребром посередині, вужча донизу; reach більший за 1 — кайма поверх неї.
function placeBreast(u: number, v: number, reach: number): Point {
  const x = (u - 0.5) * 2;
  const wide = (0.4 + 0.1 * Math.sin(v * 2.2)) * reach;
  return [Math.sin(x * 1.35) / Math.sin(1.35) * wide, v - 0.5, 0.5 * Math.cos(x * 1.35) * (0.72 + 0.28 * Math.sin(v * 2.6)) + 0.09 * Math.max(0, 1 - Math.abs(x) * 5) - 0.2];
}

/// Пластина кори: глибокі поздовжні борозни й рваний край.
function placeBark(u: number, v: number): Point {
  const x = (u - 0.5) * 2;
  const torn = 1 - 0.3 * hash(Math.floor(v * 16)) * Math.abs(x) - 0.35 * Math.abs(v - 0.5) ** 2 * 2;
  const groove = Math.abs(Math.sin(u * 13 + Math.sin(v * 7) * 1.2)) ** 0.6;
  return [x * 0.5 * torn, (v - 0.5) * (1 - 0.14 * hash(Math.floor(u * 12) + 31)), 0.42 * (1 - x * x) + groove * 0.2 - 0.25];
}

function jitter(shape: BufferGeometry, by: number): BufferGeometry {
  const spots = shape.getAttribute("position");
  for (let at = 0; at < spots.count; at += 1) {
    const [x, y, z] = [spots.getX(at), spots.getY(at), spots.getZ(at)];
    const seed = Math.round(x * 91) + Math.round(y * 57) * 13 + Math.round(z * 73) * 29;
    spots.setXYZ(at, x + (hash(seed) - 0.5) * by, y + (hash(seed + 5) - 0.5) * by, z + (hash(seed + 9) - 0.5) * by);
  }
  shape.computeVertexNormals();
  return shape;
}

/// Плита зі збитими кутами: рівна коробка читається як картон.
function hewBlock(width: number, height: number, depth: number): BufferGeometry {
  const shape = new BoxGeometry(1, 1, 1, 2, 1, 2);
  const spots = shape.getAttribute("position");
  for (let at = 0; at < spots.count; at += 1) {
    const [x, y, z] = [spots.getX(at), spots.getY(at), spots.getZ(at)];
    const inwards = 1 - 0.55 * Math.max(0, Math.hypot(x, z) - 0.42) - 0.75 * Math.max(0, Math.hypot(x, y, z) - 0.6) * (y > 0 ? 1.5 : 0.6);
    spots.setXYZ(at, x * inwards * width, y * inwards * height, z * inwards * depth);
  }
  return chip(shape, 0.09);
}

/// Рублений камінь має гострі грані: спільна нормаль зліпила б із нього мило.
function chip(shape: BufferGeometry, by: number): BufferGeometry {
  const rough = jitter(shape, by).toNonIndexed();
  rough.computeVertexNormals();
  return rough;
}

const hash = (seed: number) => { const found = Math.sin(seed * 127.1 + 11.7) * 43758.5453; return found - Math.floor(found); };

function strip(part: BufferGeometry): BufferGeometry {
  const shape = part.index ? part.toNonIndexed() : part;
  Object.keys(shape.attributes).filter((name) => name !== "position" && name !== "normal").forEach((name) => shape.deleteAttribute(name));
  return shape;
}

function markRole(part: BufferGeometry, role: number): BufferGeometry {
  const shape = strip(part);
  return shape.setAttribute("aCell", new BufferAttribute(new Float32Array(shape.getAttribute("position").count * 4).fill(role), 4));
}

function fitToUnit(shape: BufferGeometry, isCube: boolean) {
  shape.computeBoundingBox();
  const box = shape.boundingBox!;
  const [size, middle] = [box.getSize(new Vector3()), box.getCenter(new Vector3())];
  shape.translate(-middle.x, -middle.y, -middle.z);
  const long = 1 / Math.max(size.x, size.y, size.z);
  if (isCube) shape.scale(1 / size.x, 1 / size.y, 1 / size.z);
  else shape.scale(long, long, long);
}

/// Трикутники з однієї клітини відлітають разом: уламок лишається шматком речі.
function markCells(shape: BufferGeometry): BufferGeometry {
  const [spots, cells] = [shape.getAttribute("position"), shape.getAttribute("aCell")];
  const round = (value: number) => (Math.floor(value / CELL) + 0.5) * CELL;
  for (let at = 0; at < spots.count; at += 3) {
    const middle = [0, 1, 2].reduce((sum, corner) => sum.add(new Vector3().fromBufferAttribute(spots, at + corner)), new Vector3()).divideScalar(3);
    for (let corner = 0; corner < 3; corner += 1) cells.setXYZ(at + corner, round(middle.x), round(middle.y), round(middle.z));
  }
  return shape;
}
