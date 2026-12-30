import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DoubleSide, MathUtils, MeshStandardMaterial, PlaneGeometry, Quaternion, SphereGeometry, TorusGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { HeroRig } from "../motion/hero-rig";

export const BONE_MATERIAL = new MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: DoubleSide });

const BONE = "#a8946c", JOINT = "#8a7250", GRIME = "#453c22", TOOTH = "#b3a276", HOLLOW = "#0e0a06", LEATHER = "#3b2a1c", RAG = "#4a3424", IRON = "#57504a", RUST = "#55331f";
const UP = new Vector3(0, 1, 0), AHEAD = new Vector3(0, 0, 1);
const SIDES = [["l", 1], ["r", -1]] as const;
const FINGERS = ["index", "middle", "ring", "pinky", "thumb"] as const;
/// Зріст кістки голови, під який підібрано товщини.
const MEASURED_HEAD = 1.52;
/// Наскільки кожен стовпчик клаптя коротший за повну довжину.
const TORN = [0.05, 0.34, 0.12, 0.62, 0.2, 0.46, 0];
/// На скільки радіан відвисла нижня щелепа.
const GAPE = 0.34;

type Frame = ReturnType<typeof openFrame>;
type Thickness = (share: number) => number;
type Stroke = { thick: Thickness; tall?: number; segments?: number; sides?: number; color?: string };

export function buildBones(rig: HeroRig, wear: readonly string[]): BufferGeometry {
  const frame = openFrame(rig);
  const isArmoured = wear.some((part) => part.endsWith("pauldrons"));
  addSpine(frame);
  addRibs(frame);
  addPelvis(frame);
  addSkull(frame);
  for (const [side, sign] of SIDES) {
    addArm(frame, side, sign);
    addLeg(frame, side, sign);
  }
  addBelt(frame);
  addGuards(frame);
  addStrap(frame);
  if (isArmoured) addArmour(frame);
  const merged = mergeGeometries(frame.pieces);
  frame.pieces.forEach((piece) => piece.dispose());
  return merged;
}

/// Бруд плямами: той самий у тій самій точці, тож сусідні деталі не різняться швом.
function findGrime({ x, y, z }: Vector3): number {
  const patch = Math.sin(x * 37 + Math.sin(z * 23) * 2) * Math.sin(y * 29 + Math.sin(x * 31) * 2) * Math.sin(z * 41 + Math.sin(y * 19) * 2);
  const speck = Math.sin(x * 233 + y * 91) * Math.sin(y * 197 + z * 83) * Math.sin(z * 211 + x * 67);
  return MathUtils.smoothstep(patch + speck * 0.35, 0.02, 0.6);
}

/// Трубка змінної товщини: tall розплющує переріз у стрічку.
function buildStroke(spots: Vector3[], size: number, { thick, tall = 1, segments = 10, sides = 7 }: Stroke): BufferGeometry {
  const curve = new CatmullRomCurve3(spots), corners: number[] = [], faces: number[] = [];
  for (let ring = 0; ring <= segments; ring += 1) {
    const share = ring / segments, center = curve.getPoint(share), way = curve.getTangent(share);
    const aside = new Vector3().crossVectors(way, Math.abs(way.y) > 0.92 ? AHEAD : UP).normalize();
    const over = new Vector3().crossVectors(aside, way);
    const radius = thick(share) * size;
    for (let side = 0; side < sides; side += 1) {
      const turn = (side / sides) * Math.PI * 2;
      corners.push(...center.clone().addScaledVector(aside, Math.cos(turn) * radius).addScaledVector(over, Math.sin(turn) * radius * tall).toArray());
    }
  }
  for (let ring = 0; ring < segments; ring += 1) {
    for (let side = 0; side < sides; side += 1) {
      const here = ring * sides + side, next = ring * sides + ((side + 1) % sides);
      faces.push(here, next, here + sides, next, next + sides, here + sides);
    }
  }
  for (const [ring, share] of [[0, 0], [segments, 1]]) {
    const cap = corners.length / 3;
    corners.push(...curve.getPoint(share).toArray());
    for (let side = 0; side < sides; side += 1) {
      const here = ring * sides + side, next = ring * sides + ((side + 1) % sides);
      faces.push(...(ring ? [here, next, cap] : [next, here, cap]));
    }
  }
  const stroke = new BufferGeometry();
  stroke.setAttribute("position", new BufferAttribute(new Float32Array(corners), 3));
  stroke.setIndex(faces);
  stroke.computeVertexNormals();
  return stroke;
}

function openFrame(rig: HeroRig) {
  const pieces: BufferGeometry[] = [];
  const size = rig.findRest("head").y / MEASURED_HEAD;
  const at = (name: string, x = 0, y = 0, z = 0) => rig.findRest(name).clone().add(new Vector3(x, y, z).multiplyScalar(size));
  const stain = (geometry: BufferGeometry, color: string) => {
    const corners = geometry.getAttribute("position"), colors = new Float32Array(corners.count * 3);
    const tone = new Color(color), grime = new Color(color === IRON ? RUST : GRIME), mixed = new Color(), spot = new Vector3();
    for (let i = 0; i < corners.count; i += 1) mixed.copy(tone).lerp(grime, findGrime(spot.fromBufferAttribute(corners, i).divideScalar(size)) * 0.85).toArray(colors, i * 3);
    return new BufferAttribute(colors, 3);
  };
  /// Уся деталь їде за однією кісткою.
  const add = (geometry: BufferGeometry, bone: string, color: string) => {
    const corners = geometry.getAttribute("position").count, joint = rig.findBone(bone);
    geometry.deleteAttribute("uv");
    if (!geometry.getAttribute("color")) geometry.setAttribute("color", stain(geometry, color));
    geometry.setAttribute("skinIndex", new BufferAttribute(new Uint16Array(corners * 4).map((_, i) => (i % 4 ? 0 : joint)), 4));
    geometry.setAttribute("skinWeight", new BufferAttribute(new Float32Array(corners * 4).map((_, i) => (i % 4 ? 0 : 1)), 4));
    pieces.push(geometry);
  };
  const blob = (center: Vector3, x: number, y: number, z: number, bone: string, color = BONE) =>
    add(new SphereGeometry(size, 8, 6).scale(x, y, z).translate(center.x, center.y, center.z), bone, color);
  const stroke = (spots: Vector3[], bone: string, look: Stroke) => add(buildStroke(spots, size, look), bone, look.color ?? BONE);
  /// Довга кістка: тонке тіло, що розходиться в нерівні головки з двома буграми.
  const limb = (from: Vector3, to: Vector3, radius: number, bone: string) => {
    const bow = from.clone().lerp(to, 0.5).add(new Vector3(0, 0, radius * size * 0.7));
    stroke([from, bow, to], bone, { segments: 10, sides: 7, thick: (share) => radius * (0.85 + 1.15 * (Math.exp(-((share / 0.11) ** 2)) + Math.exp(-(((1 - share) / 0.11) ** 2)))) });
    for (const end of [from, to]) {
      for (const side of [1, -1]) blob(end.clone().add(new Vector3(side * radius * 0.85 * size, 0, 0)), radius * 1.15, radius * 1.35, radius * 1.4, bone, JOINT);
    }
  };
  return { pieces, size, at, add, blob, stroke, limb };
}

function addSpine({ at, blob, stroke, size }: Frame) {
  const chain = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head"];
  chain.slice(0, -1).forEach((bone, i) => {
    const back = bone === "neck_01" ? -0.005 : -0.035;
    const from = at(bone, 0, 0, back), to = at(chain[i + 1], 0, 0, i + 2 === chain.length ? -0.005 : back);
    stroke([from, to], bone, { thick: () => 0.011, segments: 4, color: JOINT });
    for (let k = 0; k < 3; k += 1) {
      const center = from.clone().lerp(to, k / 3);
      blob(center, 0.027, 0.013, 0.025, bone);
      for (const [x, z] of [[0.03, -0.006], [-0.03, -0.006], [0, -0.034]]) stroke([center, center.clone().add(new Vector3(x, -0.008, z).multiplyScalar(size))], bone, { thick: (share) => 0.008 - 0.005 * share, segments: 2, sides: 5 });
    }
  });
}

function addRibs({ at, stroke, size }: Frame) {
  const spine = at("spine_03"), top = at("neck_01").y - 0.055 * size, bottom = at("spine_02").y - 0.02 * size;
  const width = Math.abs(at("upperarm_l").x) * 0.82, back = spine.z - 0.05 * size, front = spine.z + 0.115 * size;
  const RIBS = 7;
  for (let i = 0; i < RIBS; i += 1) {
    const down = i / (RIBS - 1), y = top + (bottom - top) * down;
    const wide = width * (0.48 + 0.55 * Math.sin(Math.PI * (0.12 + 0.62 * down)));
    const bone = y > spine.y ? "spine_03" : "spine_02";
    for (const [, sign] of SIDES) {
      const spot = (x: number, drop: number, z: number) => new Vector3(sign * x, y - drop * size, z);
      const around = [spot(0.02 * size, -0.036, back), spot(wide * 0.78, -0.018, back), spot(wide, 0.028, (back + front) / 2), spot(wide * 0.72, 0.064, front - 0.022 * size)];
      /// Одне ребро зламане, два нижні не доходять до грудини.
      const isBroken = sign < 0 && i === 3;
      if (isBroken) around.pop();
      else if (i < RIBS - 2) around.push(spot(0.02 * size, 0.074, front));
      stroke(around, bone, { thick: (share) => 0.0085 - 0.0025 * Math.sin(Math.PI * share) * 0.5 - (isBroken ? 0.005 * share ** 4 : 0), tall: 1.55, segments: 16, sides: 6 });
    }
  }
  const low = top + (bottom - top) * 0.66 - 0.06 * size;
  stroke([new Vector3(0, top - 0.045 * size, front), new Vector3(0, (top + low) / 2, front + 0.006 * size), new Vector3(0, low, front)], "spine_03", { thick: (share) => 0.024 - 0.014 * share, tall: 0.28 });
}

function addPelvis({ at, blob, stroke, size }: Frame) {
  const hip = at("pelvis"), socket = at("thigh_l").x;
  blob(at("pelvis", 0, -0.01, -0.055), 0.042, 0.062, 0.022, "pelvis");
  for (const [, sign] of SIDES) {
    const spot = (x: number, y: number, z: number) => new Vector3(sign * x, hip.y + y * size, hip.z + z * size);
    stroke([spot(0.016 * size, -0.01, -0.06), spot(socket * 0.95, 0.04, -0.04), spot(socket * 1.3, 0.05, 0)], "pelvis", { thick: (share) => 0.024 + 0.014 * Math.sin(Math.PI * share), tall: 1.4 });
    stroke([spot(0.02 * size, 0.02, -0.065), spot(socket * 1.15, 0.09, -0.035), spot(socket * 1.38, 0.048, 0.02), spot(socket, -0.04, 0.035), spot(0.008 * size, -0.085, 0.045)], "pelvis", { thick: () => 0.0135, segments: 16, color: JOINT });
  }
}

function addArm({ at, blob, limb, stroke, size }: Frame, side: string, sign: number) {
  const upper = `upperarm_${side}`, lower = `lowerarm_${side}`, hand = `hand_${side}`, collar = `clavicle_${side}`;
  stroke([at(collar, 0, 0, 0.05), at(collar, 0.06 * sign, 0.012, 0.035), at(upper, 0, 0.016, 0)], collar, { thick: (share) => 0.011 + 0.006 * share ** 3 });
  stroke([at(upper, -0.015 * sign, 0, -0.04), at(upper, -0.05 * sign, -0.05, -0.062), at(upper, -0.085 * sign, -0.13, -0.05)], collar, { thick: (share) => 0.03 * (1 - share) + 0.005, tall: 0.25, color: JOINT });
  limb(at(upper), at(lower), 0.015, upper);
  limb(at(lower, 0, 0, 0.013), at(hand, 0, 0, 0.013), 0.0085, lower);
  limb(at(lower, 0, 0, -0.013), at(hand, 0, 0, -0.013), 0.007, lower);
  blob(at(hand), 0.022, 0.018, 0.022, hand, JOINT);
  for (const finger of FINGERS) {
    const first = at(`${finger}_01_${side}`), second = at(`${finger}_02_${side}`);
    const tip = second.clone().addScaledVector(second.clone().sub(first), 0.95);
    stroke([at(hand), first], hand, { thick: () => 0.006, segments: 3, sides: 6 });
    stroke([first, second], `${finger}_01_${side}`, { thick: (share) => 0.0052 + 0.0028 * Math.abs(share - 0.5), segments: 6, sides: 6 });
    stroke([second, tip], `${finger}_02_${side}`, { thick: (share) => (0.0055 - 0.0048 * share) * Math.min(1, size), segments: 4, sides: 6, color: JOINT });
  }
}

function addLeg({ at, blob, limb }: Frame, side: string, sign: number) {
  const thigh = `thigh_${side}`, calf = `calf_${side}`, foot = `foot_${side}`, ball = `ball_${side}`;
  limb(at(thigh), at(calf), 0.021, thigh);
  blob(at(calf, 0, 0, 0.034), 0.022, 0.026, 0.014, calf);
  limb(at(calf, -0.008 * sign, 0, 0), at(foot, -0.008 * sign, 0, 0), 0.016, calf);
  limb(at(calf, 0.024 * sign, -0.02, -0.008), at(foot, 0.024 * sign, 0, -0.008), 0.0065, calf);
  limb(at(foot, 0, -0.035, -0.02), at(foot), 0.012, foot);
  for (const spread of [-0.028, -0.01, 0.01, 0.028]) {
    const toe = at(ball, spread * sign, 0.002, 0);
    limb(at(foot, spread * sign * 0.4, -0.025, 0.02), toe, 0.0062, foot);
    limb(toe, at(ball, spread * sign * 1.3, -0.004, 0.048), 0.0048, ball);
  }
}

type Oval = readonly [x: number, y: number, z: number, wide: number, tall: number, deep: number];
const SKULL_SOLIDS: Oval[] = [[0, 0.088, 0.004, 0.076, 0.082, 0.096], [0, 0.026, 0.056, 0.043, 0.05, 0.042]];
const SKULL_HOLES: Oval[] = [[0.033, 0.052, 0.098, 0.026, 0.021, 0.042], [-0.033, 0.052, 0.098, 0.026, 0.021, 0.042], [0, 0.017, 0.1, 0.011, 0.019, 0.03]];
const SKULL_DENTS: Oval[] = [[0.098, 0.048, 0.036, 0.034, 0.042, 0.05], [-0.098, 0.048, 0.036, 0.034, 0.042, 0.05], [0.062, -0.002, 0.066, 0.024, 0.02, 0.04], [-0.062, -0.002, 0.066, 0.024, 0.02, 0.04]];
/// Брови (дві з нахилом до перенісся) та вилиці.
const SKULL_RIDGES: Oval[] = [[0.026, 0.074, 0.084, 0.032, 0.011, 0.017], [-0.026, 0.074, 0.084, 0.032, 0.011, 0.017], [0.05, 0.028, 0.064, 0.022, 0.015, 0.024], [-0.05, 0.028, 0.064, 0.022, 0.015, 0.024]];

function measureOval({ x, y, z }: Vector3, [cx, cy, cz, wide, tall, deep]: Oval): number {
  return (Math.hypot((x - cx) / wide, (y - cy) / tall, (z - cz) / deep) - 1) * Math.min(wide, tall, deep);
}

function blendSoftly(a: number, b: number, soft: number): number {
  const share = MathUtils.clamp(0.5 + (b - a) / (2 * soft), 0, 1);
  return MathUtils.lerp(b, a, share) - soft * share * (1 - share);
}

/// Відстань до поверхні черепа: обʼєднані овали мінус очниці, ніс і западини.
function measureSkull(spot: Vector3): number {
  let near = measureOval(spot, SKULL_SOLIDS[0]);
  for (const solid of [...SKULL_SOLIDS.slice(1), ...SKULL_RIDGES]) near = blendSoftly(near, measureOval(spot, solid), 0.012);
  for (const hole of SKULL_DENTS) near = -blendSoftly(-near, measureOval(spot, hole), 0.01);
  for (const hole of SKULL_HOLES) near = Math.max(near, -measureOval(spot, hole));
  return Math.max(near, -0.014 - spot.y);
}

/// Кожна вершина кулі їде по своєму променю ззовні до першого дотику з черепом.
function sculptSkull(): BufferGeometry {
  const skull = new SphereGeometry(1, 72, 56), corners = skull.getAttribute("position"), colors = new Float32Array(corners.count * 3);
  const heart = new Vector3(0, 0.055, 0.02), way = new Vector3(), spot = new Vector3();
  const bone = new Color(BONE), grime = new Color(GRIME), dark = new Color(HOLLOW), tone = new Color();
  for (let i = 0; i < corners.count; i += 1) {
    way.fromBufferAttribute(corners, i);
    let far = 0.2, gap = measureSkull(spot.copy(heart).addScaledVector(way, far));
    while (gap > 0 && far > 0) gap = measureSkull(spot.copy(heart).addScaledVector(way, (far -= Math.max(gap * 0.8, 0.0015))));
    let [inside, outside] = [far, far + 0.004];
    for (let step = 0; step < 7; step += 1) {
      const half = (inside + outside) / 2;
      if (measureSkull(spot.copy(heart).addScaledVector(way, half)) > 0) outside = half;
      else inside = half;
    }
    spot.copy(heart).addScaledVector(way, inside);
    corners.setXYZ(i, spot.x, spot.y, spot.z);
    const hollow = Math.max(...SKULL_HOLES.map((hole) => 1 - MathUtils.smoothstep(measureOval(spot, hole), 0, 0.005)));
    tone.copy(bone).lerp(grime, findGrime(spot) * 0.55).lerp(dark, hollow).toArray(colors, i * 3);
  }
  skull.setAttribute("color", new BufferAttribute(colors, 3));
  skull.computeVertexNormals();
  return skull;
}

let skullShape: BufferGeometry | null = null;

/// Череп ліпиться цілим, щелепа окремо й відвисла.
function addSkull({ at, add, stroke, size }: Frame) {
  const root = at("head");
  add((skullShape ??= sculptSkull()).clone().scale(size, size, size).translate(root.x, root.y, root.z), "head", BONE);
  const hinge = at("head", 0, 0.03, 0.012);
  const place = (x: number, y: number, z: number) => at("head", x, y, z);
  const drop = (x: number, y: number, z: number) => place(x, y, z).sub(hinge).applyAxisAngle(new Vector3(1, 0, 0), GAPE).add(hinge);
  for (const sign of [1, -1]) stroke([place(0.068 * sign, 0.052, 0.02), place(0.068 * sign, 0.028, 0.05), place(0.052 * sign, 0.028, 0.074)], "head", { thick: () => 0.0065 });
  stroke([drop(0.062, 0.04, 0.014), drop(0.056, -0.022, 0.026), drop(0.04, -0.046, 0.07), drop(0, -0.054, 0.09), drop(-0.04, -0.046, 0.07), drop(-0.056, -0.022, 0.026), drop(-0.062, 0.04, 0.014)], "head", { thick: (share) => 0.0075 + 0.003 * Math.exp(-(((share - 0.5) / 0.12) ** 2)), tall: 2, segments: 28, sides: 8 });
  const fang = (spot: Vector3, long: number, tip: number) => add(new ConeGeometry(0.0046 * size, long * size, 5).rotateX(tip).translate(spot.x, spot.y, spot.z), "head", TOOTH);
  /// Зуби різної довжини, двох бракує.
  const LONG = [0.019, 0.014, 0.022, 0.012, 0, 0.018, 0.021, 0.013, 0.016, 0];
  LONG.forEach((long, i) => {
    const turn = (i - 4.5) * 0.15, x = Math.sin(turn) * 0.044, z = 0.052 + Math.cos(turn) * 0.047;
    if (long) fang(place(x, -0.022, z - 0.006), long, Math.PI);
    if (LONG[(i + 3) % LONG.length]) fang(drop(x * 0.86, -0.034, z - 0.016), LONG[(i + 3) % LONG.length] * 0.85, GAPE);
  });
}

/// Шмат тканини з рваним низом; верхній край — у точці place.
function buildRag(wide: number, long: number): BufferGeometry {
  const cloth = new PlaneGeometry(wide, long, TORN.length - 1, 3), corners = cloth.getAttribute("position");
  for (let i = 0; i < corners.count; i += 1) {
    const column = i % TORN.length, down = 0.5 - corners.getY(i) / long;
    corners.setXYZ(i, corners.getX(i) * (1 - 0.25 * down), -down * long * (1 - TORN[column] * down), Math.sin(column * 2.1) * 0.01 * down);
  }
  cloth.computeVertexNormals();
  return cloth;
}

function addBelt({ at, add, size }: Frame) {
  const hip = at("pelvis", 0, 0.045, -0.005), wide = Math.abs(at("thigh_l").x) * 1.5;
  add(new TorusGeometry(wide, 0.016 * size, 6, 24).rotateX(Math.PI / 2).scale(1, 1.6, 0.72).translate(hip.x, hip.y, hip.z), "pelvis", LEATHER);
  add(new TorusGeometry(0.024 * size, 0.006 * size, 6, 12).translate(hip.x, hip.y, hip.z + wide * 0.74), "pelvis", RUST);
  for (const [x, z, broad, long, color] of [[-0.05, 0.088, 0.085, 0.3, RAG], [0.02, 0.094, 0.1, 0.4, RAG], [0.078, 0.078, 0.07, 0.2, LEATHER], [-0.035, -0.092, 0.11, 0.36, LEATHER], [0.055, -0.088, 0.09, 0.28, RAG]] as const) {
    const place = at("pelvis", x, 0.045, z);
    add(buildRag(broad * size, long * size).translate(place.x, place.y, place.z), "pelvis", color);
  }
}

/// Іржавий наруч на одній руці й понож на одній нозі, з нерівним краєм.
function addGuards({ at, add, size }: Frame) {
  for (const [from, to, bone, wide, color] of [["lowerarm_l", "hand_l", "lowerarm_l", 0.031, RUST], ["calf_r", "foot_r", "calf_r", 0.046, IRON]] as const) {
    const way = at(to).sub(at(from)), middle = at(from).addScaledVector(way, 0.6);
    const shell = new CylinderGeometry(wide * size, wide * 0.7 * size, way.length() * 0.6, 18, 3, true);
    const corners = shell.getAttribute("position");
    for (let i = 0; i < corners.count; i += 1) if (corners.getY(i) > way.length() * 0.29) corners.setY(i, corners.getY(i) - Math.abs(Math.sin(i * 2.7)) * 0.04 * size);
    shell.applyQuaternion(new Quaternion().setFromUnitVectors(UP, way.normalize().negate())).translate(middle.x, middle.y, middle.z);
    add(shell, bone, color);
  }
}

/// Перевʼязь навскоси через ребра й клапоть на плечі.
function addStrap({ at, add, stroke, size }: Frame) {
  const shoulder = at("upperarm_r", 0.05, 0.03, 0), hip = at("pelvis", 0.09, 0.05, 0), chest = at("spine_03");
  for (const depth of [0.135, -0.082]) {
    stroke([shoulder, new Vector3(shoulder.x * 0.45, chest.y + 0.03 * size, chest.z + depth * size), new Vector3(hip.x * 0.4, chest.y - 0.12 * size, chest.z + depth * size), hip], "spine_03", { thick: () => 0.006, tall: 3.6, color: LEATHER });
  }
  const pin = at("upperarm_r", 0.05, 0.045, 0.095);
  add(buildRag(0.13 * size, 0.27 * size).rotateX(-0.1).translate(pin.x, pin.y, pin.z), "spine_03", RAG);
}

/// Купольна смуга металу з вмʼятинами й щербатим нижнім краєм.
function hammerPlate(radius: number, from: number, to: number): BufferGeometry {
  const plate = new SphereGeometry(radius, 36, 10, 0, Math.PI * 2, from * Math.PI, (to - from) * Math.PI), corners = plate.getAttribute("position");
  const low = radius * Math.cos(to * Math.PI), spot = new Vector3();
  for (let i = 0; i < corners.count; i += 1) {
    spot.fromBufferAttribute(corners, i);
    const dent = 1 + 0.045 * Math.sin(spot.x * 190 + 1) * Math.sin(spot.y * 170) * Math.sin(spot.z * 150 + 2);
    const nick = spot.y < low + radius * 0.02 ? Math.max(0, Math.sin(i * 5.7)) * radius * 0.13 : 0;
    corners.setXYZ(i, spot.x * dent, spot.y * dent + nick, spot.z * dent);
  }
  plate.computeVertexNormals();
  return plate;
}

/// Рештки обладунку: шолом з наносником набакир і пластинчастий наплічник.
function addArmour({ at, add, stroke, blob, size }: Frame) {
  const crown = at("head", 0, 0.092, 0.004);
  const tip = (geometry: BufferGeometry) => geometry.rotateZ(0.12).rotateX(-0.12).translate(crown.x, crown.y, crown.z);
  add(tip(hammerPlate(0.093 * size, 0, 0.47).scale(0.92, 1.16, 1.14)), "head", IRON);
  add(tip(new TorusGeometry(0.093 * size, 0.0085 * size, 6, 36).rotateX(Math.PI / 2).scale(0.93, 1, 1.15).translate(0, 0.012 * size, 0)), "head", RUST);
  add(tip(new TorusGeometry(0.094 * size, 0.006 * size, 5, 24, Math.PI).rotateY(Math.PI / 2).scale(1, 1.16, 1.13)), "head", RUST);
  stroke([at("head", -0.004, 0.11, 0.108), at("head", 0, 0.07, 0.118), at("head", 0.003, 0.03, 0.112)], "head", { thick: () => 0.011, tall: 0.35, color: IRON });
  const shoulder = at("upperarm_l", 0.004, -0.008, 0);
  for (const [from, to, step] of [[0, 0.24, 0], [0.22, 0.36, 1], [0.34, 0.47, 2]] as const) {
    const lame = hammerPlate(0.066 * size, from, to).scale(1.2, 0.72, 1.1).rotateZ(-0.62);
    add(lame.translate(shoulder.x + step * 0.008 * size, shoulder.y - step * 0.008 * size, shoulder.z), "upperarm_l", step === 1 ? RUST : IRON);
    blob(shoulder.clone().add(new Vector3(0.012 + 0.02 * step, 0.058 - 0.026 * step, 0.052).multiplyScalar(size)), 0.006, 0.006, 0.006, "upperarm_l", RUST);
  }
}
