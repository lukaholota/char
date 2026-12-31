export const SIGN_FORMS = ["circle", "rune", "seal", "star", "band", "script", "paw"] as const;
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
