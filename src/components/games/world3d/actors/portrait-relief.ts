import { BufferGeometry, Float32BufferAttribute } from "three";

export type AlphaGrid = { width: number; height: number; alpha: Uint8Array };
/// figure — постать за власним обрисом; token — круглий жетон, коли тло картинки не відрізнити від істоти.
export type PortraitCut = "figure" | "token";

const SOLID = 110;
const ROUND_REACH = 0.46;
const BACK_TONE = 0.2;
const RELIEFS: Record<PortraitCut, { front: number; back: number; reach: number; blurs: number }> = {
  figure: { front: 0.085, back: 0.05, reach: 0.15, blurs: 3 },
  token: { front: 0.02, back: 0.045, reach: 0.045, blurs: 0 },
};

/// Залите коло всередині картинки буває лише в жетона чи картини з тлом: жодна постать його не заповнює.
export function findPortraitCut({ width, height, alpha }: AlphaGrid): PortraitCut {
  const isSolid = (_: unknown, step: number) => {
    const turn = (step / 48) * Math.PI * 2;
    const [x, y] = [Math.floor(width * (0.5 + Math.cos(turn) * ROUND_REACH)), Math.floor(height * (0.5 + Math.sin(turn) * ROUND_REACH))];
    return alpha[y * width + x] > SOLID;
  };
  return Array.from({ length: 48 }).every(isSolid) ? "token" : "figure";
}

/// Обʼєм за обрисом: що далі від краю, то опукліше. Точний край вирізає сама картинка, сітка лише несе форму.
export function buildRelief(grid: AlphaGrid, size: { width: number; height: number }, cut: PortraitCut): BufferGeometry {
  const { front, back } = RELIEFS[cut];
  const side = Math.max(size.width, size.height);
  const swell = findSwell(grid, cut);
  const faces = [buildFace(grid, size, swell, front * side, 1), buildFace(grid, size, swell, -back * side, BACK_TONE)];
  const shift = grid.width * grid.height;
  const join = (part: "position" | "normal" | "uv" | "color") => faces.flatMap((face) => face[part]);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(join("position"), 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(join("normal"), 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(join("uv"), 2));
  geometry.setAttribute("color", new Float32BufferAttribute(join("color"), 3));
  geometry.setIndex(listCells(grid).flatMap(([a, b, c, d]) => [a, c, b, b, c, d, ...[a, b, c, b, d, c].map((at) => at + shift)]));
  return geometry;
}

function findSwell(grid: AlphaGrid, cut: PortraitCut) {
  const { reach, blurs } = RELIEFS[cut];
  const full = reach * Math.max(grid.width, grid.height);
  let swell = findDepths(grid).map((depth) => Math.sqrt(Math.min(1, depth / full)));
  for (let pass = 0; pass < blurs; pass += 1) swell = blur(swell, grid);
  return swell;
}

/// Відстань до краю обрису в клітинках: прохід згори вниз і назад.
function findDepths({ width, height, alpha }: AlphaGrid) {
  const depths = Float32Array.from(alpha, (value) => (value > SOLID ? Infinity : 0));
  const relax = (x: number, y: number, step: number) => {
    const at = y * width + x;
    if (!depths[at]) return;
    for (const [dx, dy, cost] of [[-step, 0, 1], [0, -step, 1], [-step, -step, 1.41], [step, -step, 1.41]]) {
      const isInside = x + dx >= 0 && x + dx < width && y + dy >= 0 && y + dy < height;
      depths[at] = Math.min(depths[at], (isInside ? depths[at + dy * width + dx] : 0) + cost);
    }
  };
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) relax(x, y, 1);
  for (let y = height - 1; y >= 0; y -= 1) for (let x = width - 1; x >= 0; x -= 1) relax(x, y, -1);
  return depths;
}

function blur(values: Float32Array<ArrayBuffer>, { width, height }: AlphaGrid) {
  return values.map((value, at) => {
    if (!value) return 0;
    const [x, y] = [at % width, Math.floor(at / width)];
    return (value * 4 + (x ? values[at - 1] : 0) + (x < width - 1 ? values[at + 1] : 0) + (y ? values[at - width] : 0) + (y < height - 1 ? values[at + width] : 0)) / 8;
  });
}

function buildFace({ width, height }: AlphaGrid, size: { width: number; height: number }, swell: Float32Array, depth: number, tone: number) {
  const face = { position: [] as number[], normal: [] as number[], uv: [] as number[], color: [] as number[] };
  const [stepX, stepY] = [size.width / width, size.height / height];
  const read = (x: number, y: number) => swell[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))] * depth;
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const [u, v] = [(x + 0.5) / width, 1 - (y + 0.5) / height];
    const [slopeX, slopeY] = [(read(x + 1, y) - read(x - 1, y)) / (2 * stepX), (read(x, y - 1) - read(x, y + 1)) / (2 * stepY)];
    const [way, length] = [Math.sign(depth), Math.hypot(slopeX, slopeY, 1)];
    face.position.push((u - 0.5) * size.width, (v - 0.5) * size.height, read(x, y));
    face.normal.push((-slopeX * way) / length, (-slopeY * way) / length, way / length);
    face.uv.push(u, v);
    face.color.push(tone, tone, tone);
  }
  return face;
}

function listCells({ width, height, alpha }: AlphaGrid): number[][] {
  const cells: number[][] = [];
  for (let y = 0; y < height - 1; y += 1) for (let x = 0; x < width - 1; x += 1) {
    const at = y * width + x;
    const corners = [at, at + 1, at + width, at + width + 1];
    if (corners.some((corner) => alpha[corner] > 0)) cells.push(corners);
  }
  return cells;
}
