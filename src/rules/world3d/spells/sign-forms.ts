export const SYMBOL_GLYPHS = ["death", "discord", "fear", "hopelessness", "insanity", "pain", "sleep", "stunning"] as const;
export type SymbolGlyph = (typeof SYMBOL_GLYPHS)[number];
export const SIGN_FORMS = ["circle", "rune", "seal", "star", "band", "script", "paw", ...SYMBOL_GLYPHS] as const;
export type SignForm = (typeof SIGN_FORMS)[number];
export type SignPoint = readonly [x: number, z: number];
/// Штрихи йдуть у тому порядку, в якому їх веде рука; усе вміщається в коло радіуса 1. width — товщина лінії.
export type SignStroke = { points: readonly SignPoint[]; width: number };

const TURN = Math.PI * 2;
const ARC_STEP = 0.12;
const FINE = 0.013, BOLD = 0.021;

/// Кутасті знаки в квадраті 1×1: кожен — кілька ламаних.
const RUNES: readonly (readonly (readonly SignPoint[])[])[] = [
  [[[-0.3, 0.5], [-0.3, -0.5]], [[-0.3, -0.5], [0.3, -0.1]], [[-0.3, 0], [0.3, 0.4]]],
  [[[0, 0.5], [0, -0.5]], [[-0.35, -0.15], [0, -0.5], [0.35, -0.15]]],
  [[[-0.3, 0.5], [-0.3, -0.5], [0.3, 0.5], [0.3, -0.5]]],
  [[[0, -0.5], [0.35, 0], [0, 0.5], [-0.35, 0], [0, -0.5]], [[-0.35, 0], [0.35, 0]]],
  [[[-0.25, -0.5], [0.25, -0.2], [-0.25, 0.1], [0.25, 0.5]]],
  [[[0, 0.5], [0, -0.5]], [[0, -0.3], [0.35, -0.5]], [[0, 0], [0.35, -0.2]]],
  [[[-0.35, -0.5], [0, 0], [0.35, -0.5]], [[0, 0], [0, 0.5]], [[-0.2, 0.25], [0.2, 0.25]]],
  [[[-0.3, 0.5], [0, -0.5], [0.3, 0.5]], [[-0.18, 0.1], [0.18, 0.1]]],
];

const BUILDERS: Record<SignForm, () => SignStroke[]> = {
  circle: drawTravelCircle, rune: () => placeRune(0, 0, 0, 1.6, 0, 0.075), seal: drawSeal, star: drawStar, band: drawBand, script: drawScript, paw: drawPaw,
  death: () => carveGlyph(drawSkull), discord: () => carveGlyph(drawClashingBolts), fear: () => carveGlyph(drawStaringEye), hopelessness: () => carveGlyph(drawTears),
  insanity: () => carveGlyph(drawBrokenSpiral), pain: () => carveGlyph(drawBarbedThorns), sleep: () => carveGlyph(drawShutEyeUnderMoon), stunning: () => carveGlyph(drawImpactCracks),
};

export const listSignStrokes = (form: SignForm): SignStroke[] => BUILDERS[form]();

const findPoint = (radius: number, turn: number): SignPoint => [Math.cos(turn) * radius, Math.sin(turn) * radius];

function drawArc(radius: number, from: number, to: number, width: number): SignStroke {
  const steps = Math.max(1, Math.ceil(Math.abs(to - from) / ARC_STEP));
  return { width, points: Array.from({ length: steps + 1 }, (_, index) => findPoint(radius, from + ((to - from) * index) / steps)) };
}

/// Верх руни дивиться від центра кола, turn — кут її місця.
function placeRune(which: number, x: number, z: number, size: number, turn: number, width: number): SignStroke[] {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  return RUNES[which % RUNES.length].map((line) => ({ width, points: line.map(([aside, down]) => [x + (aside * cos - down * sin) * size, z + (aside * sin + down * cos) * size] as const) }));
}

const listAround = <Item>(count: number, build: (turn: number, index: number) => Item[]): Item[] => Array.from({ length: count }, (_, index) => build((index / count) * TURN - Math.PI / 2, index)).flat();
const placeRunes = (count: number, radius: number, size: number, width: number, shift = 0) => listAround(count, (turn, index) => placeRune(index, ...findPoint(radius, turn + shift), size, turn + shift + Math.PI / 2, width));

function drawPolygon(corners: number, skip: number, radius: number, width: number): SignStroke[] {
  return Array.from({ length: corners }, (_, index) => {
    const [from, to] = [index * skip, (index + 1) * skip].map((corner) => findPoint(radius, (corner / corners) * TURN - Math.PI / 2));
    return { width, points: [from, to] };
  });
}

const SEGMENTS = 8;
const SEGMENT_GAP = 0.05;
function drawTravelCircle(): SignStroke[] {
  const share = TURN / SEGMENTS;
  return [
    ...listAround(SEGMENTS, (turn) => [drawArc(0.97, turn + SEGMENT_GAP, turn + share - SEGMENT_GAP, BOLD), drawArc(0.72, turn + SEGMENT_GAP, turn + share - SEGMENT_GAP, FINE)]),
    ...listAround(SEGMENTS, (turn) => [{ width: FINE, points: [findPoint(0.72, turn), findPoint(0.97, turn)] }]),
    ...placeRunes(SEGMENTS, 0.845, 0.17, FINE, share / 2),
    ...drawPolygon(SEGMENTS, 3, 0.7, FINE),
    drawArc(0.27, -Math.PI / 2, TURN - Math.PI / 2, BOLD),
  ];
}

function drawSeal(): SignStroke[] {
  return [drawArc(0.95, -Math.PI / 2, TURN - Math.PI / 2, 0.05), ...drawPolygon(3, 1, 0.93, 0.045), ...placeRune(3, 0, 0.02, 0.62, 0, 0.06)];
}

function drawStar(): SignStroke[] {
  return [...drawPolygon(5, 2, 0.93, 0.045), drawArc(0.95, -Math.PI / 2, TURN - Math.PI / 2, 0.05)];
}

function drawBand(): SignStroke[] {
  return [drawArc(0.97, -Math.PI / 2, TURN - Math.PI / 2, FINE), ...placeRunes(20, 0.86, 0.14, 0.012), drawArc(0.75, -Math.PI / 2, TURN - Math.PI / 2, FINE)];
}

const LINES = [-0.42, 0, 0.42];
const LETTERS = 7;
function drawScript(): SignStroke[] {
  return LINES.flatMap((z, row) => Array.from({ length: LETTERS }, (_, index) => placeRune(index * 3 + row * 5, (index / (LETTERS - 1) - 0.5) * 1.4, z, 0.24, 0, 0.032)).flat());
}

/// Лапа з кігтями: спершу подушка, тоді пальці від краю до краю.
function drawPaw(): SignStroke[] {
  const toes = [-0.62, -0.32, 0, 0.32, 0.62].map((aside) => ({ aside, up: 0.52 - aside * aside * 0.75 }));
  return [
    { width: 0.42, points: [[-0.3, 0.32], [0, 0.18], [0.3, 0.32]] },
    { width: 0.34, points: [[-0.16, 0.5], [0.16, 0.5]] },
    ...toes.map(({ aside, up }): SignStroke => ({ width: 0.22, points: [[aside * 0.96, -up + 0.12], [aside, -up]] })),
    ...toes.map(({ aside, up }): SignStroke => ({ width: 0.05, points: [[aside * 1.08, -up - 0.17], [aside * 1.14, -up - 0.3]] })),
  ];
}

/// Товщина штриха: на початку, в кінці й наскільки він повніший посередині.
type Nib = readonly [start: number, end: number, belly: number];
const CHISEL_STEP = 0.05;

function chisel(points: readonly SignPoint[], [start, end, belly]: Nib): SignStroke[] {
  const lengths = points.slice(1).map((to, index) => Math.hypot(to[0] - points[index][0], to[1] - points[index][1]));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  let done = 0;
  return lengths.flatMap((length, index) => {
    const [from, to] = [points[index], points[index + 1]];
    const cuts = Math.ceil(length / CHISEL_STEP);
    const pieces = Array.from({ length: cuts }, (_, cut) => {
      const share = (done + (length * (cut + 0.5)) / cuts) / total;
      const at = (part: number): SignPoint => [from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part];
      return { points: [at(cut / cuts), at((cut + 1) / cuts)], width: start + (end - start) * share + belly * Math.sin(Math.PI * share) };
    });
    done += length;
    return pieces;
  });
}

const traceCurve = (build: (share: number) => SignPoint, steps = 24): SignPoint[] => Array.from({ length: steps + 1 }, (_, index) => build(index / steps));
const traceArc = (x: number, z: number, radius: number, from: number, to: number) => traceCurve((share) => {
  const [right, down] = findPoint(radius, from + (to - from) * share);
  return [x + right, z + down];
});
const mirror = (points: readonly SignPoint[]): SignPoint[] => points.map(([x, z]) => [-x, z]);

/// Спершу обвід із двох нерівних дуг, тоді сам знак.
function carveGlyph(drawHeart: () => SignStroke[]): SignStroke[] {
  return [...chisel(traceArc(0, 0, 0.88, -1.45, 1.35), [0.03, 0.05, 0.11]), ...chisel(traceArc(0, 0, 0.88, 1.65, 4.6), [0.05, 0.03, 0.11]), ...drawHeart()];
}

function drawSkull(): SignStroke[] {
  const bone: SignPoint[] = [[-0.24, 0.62], [-0.26, 0.34], [-0.5, 0.2], ...traceArc(0, -0.12, 0.54, -1.57, 1.57), [0.5, 0.2], [0.26, 0.34], [0.24, 0.62], [-0.24, 0.62]];
  const socket: SignPoint[] = [[-0.25, -0.1], [-0.19, -0.06]];
  return [
    ...chisel(bone, [0.09, 0.09, 0.03]), ...chisel(socket, [0.25, 0.23, 0]), ...chisel(mirror(socket), [0.25, 0.23, 0]),
    ...chisel([[0, 0.08], [0, 0.22]], [0.02, 0.14, 0]), ...[-0.08, 0.08].flatMap((x) => chisel([[x, 0.42], [x, 0.6]], [0.06, 0.05, 0])),
  ];
}

function drawClashingBolts(): SignStroke[] {
  const bolt: SignPoint[] = [[-0.56, -0.56], [-0.02, -0.26], [-0.26, 0.04], [0.46, 0.6]];
  return [bolt, mirror(bolt)].flatMap((path) => [
    ...chisel(path, [0.19, 0.03, 0.06]),
    ...chisel([[path[0][0] * 1.24, path[0][1] * 0.5], path[0], [path[0][0] * 0.45, path[0][1] * 1.22]], [0.03, 0.03, 0.12]),
  ]);
}

function drawStaringEye(): SignStroke[] {
  const lid = (side: number) => traceCurve((share) => [-0.68 + 1.36 * share, side * 0.4 * Math.sin(Math.PI * share)]);
  return [
    ...chisel(lid(-1), [0.03, 0.03, 0.14]), ...chisel(lid(1), [0.03, 0.03, 0.14]), ...chisel([[0, -0.3], [0, 0.3]], [0.03, 0.03, 0.22]),
    ...[-0.46, -0.2, 0.06, 0.32].flatMap((x, index) => chisel([[x, -0.44], [x * 1.25 + 0.08, index % 2 ? -0.72 : -0.62]], [0.1, 0.015, 0])),
    ...[-0.3, 0.3].flatMap((x) => chisel([[x, 0.43], [x * 1.3, 0.66]], [0.1, 0.015, 0])),
  ];
}

function drawTears(): SignStroke[] {
  const arch = traceCurve((share) => [-0.66 + 1.32 * share, 0.04 - 0.58 * Math.sin(Math.PI * share)]);
  return [
    ...chisel([[-0.52, 0.3], ...arch, [0.52, 0.3]], [0.03, 0.03, 0.17]),
    ...([[-0.28, -0.22, 0.34], [0, -0.3, 0.64], [0.28, -0.22, 0.42]] as const).flatMap(([x, from, to]) => chisel([[x, from], [x, to]], [0.015, 0.19, 0])),
  ];
}

function drawBrokenSpiral(): SignStroke[] {
  const coil = traceCurve((share) => findPoint(0.06 + 0.5 * share, share * TURN * 2.15), 80);
  const [x, z] = coil.at(-1)!;
  return [...chisel(coil, [0.04, 0.15, 0.02]), ...chisel([[x, z], [x + 0.18, z + 0.04], [x - 0.02, z + 0.2], [x + 0.14, z + 0.3]], [0.15, 0.015, 0])];
}

function drawBarbedThorns(): SignStroke[] {
  return [-Math.PI / 2, Math.PI / 6, (Math.PI * 5) / 6].flatMap((turn) => [
    ...chisel([findPoint(0.72, turn), findPoint(0.34, turn + Math.PI)], [0.015, 0.05, 0.16]),
    ...[-1, 1].flatMap((side) => chisel([findPoint(0.42, turn), findPoint(0.56, turn + side * 0.5)], [0.11, 0.012, 0])),
  ]);
}

function drawShutEyeUnderMoon(): SignStroke[] {
  const lid = traceCurve((share) => [-0.5 + share, 0.26 + 0.18 * Math.sin(Math.PI * share)]);
  return [
    ...chisel(traceArc(0.06, -0.26, 0.36, 0.75, 4.85), [0.012, 0.012, 0.24]), ...chisel(lid, [0.04, 0.04, 0.12]),
    ...[-0.34, -0.12, 0.12, 0.34].flatMap((x) => chisel([[x, 0.4 + 0.04 * (1 - Math.abs(x) * 2)], [x * 1.3, 0.66]], [0.09, 0.015, 0])),
  ];
}

function drawImpactCracks(): SignStroke[] {
  const hit: SignPoint = [-0.14, 0.1];
  const cracks: SignPoint[][] = [
    [[-0.3, -0.3], [-0.16, -0.42], [-0.34, -0.68]], [[0.14, -0.1], [0.18, -0.34], [0.46, -0.52]], [[0.3, 0.2], [0.44, 0.1], [0.72, 0.22]],
    [[0.04, 0.34], [0.24, 0.44], [0.26, 0.68]], [[-0.34, 0.34], [-0.3, 0.52], [-0.48, 0.62]], [[-0.44, 0.02], [-0.56, 0.14], [-0.74, 0.04]],
  ];
  return cracks.flatMap((crack, index) => chisel([hit, ...crack], [0.2 - (index % 3) * 0.035, 0.012, 0]));
}
