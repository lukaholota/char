/**
 * Малює власні безшовні плитки місцевості в public/map-tiles: tsx scripts/generate-map-tiles.ts
 * Плитка — 512 px на 4 клітинки; смуга стіни — 512 × 64 px. Опис плиток — у src/lib/refs/map-tiles.ts.
 */
import { mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

type Color = [number, number, number];
type Sample = { color: Color; height: number };
type Paint = (u: number, v: number) => Sample;
type Recipe = { width: number; height: number; relief: number; paint: Paint };

const OUT_DIR = path.resolve(process.cwd(), "public/map-tiles");
const SIZE = 512;
const STRIP_HEIGHT = 64;

const hex = (value: string): Color => [1, 3, 5].map((start) => parseInt(value.slice(start, start + 2), 16) / 255) as Color;
const mixNumber = (from: number, to: number, share: number) => from + (to - from) * share;
const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const mix = (from: Color, to: Color, share: number): Color => from.map((channel, index) => mixNumber(channel, to[index], clamp(share))) as Color;
const shade = (color: Color, factor: number): Color => color.map((channel) => channel * factor) as Color;
const smooth = (from: number, to: number, value: number) => { const share = clamp((value - from) / (to - from)); return share * share * (3 - 2 * share); };
const wrap = (value: number, period: number) => ((value % period) + period) % period;

function hash(x: number, y: number, seed: number): number {
  let value = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

function noise(u: number, v: number, periodX: number, periodY: number, seed: number): number {
  const [x, y] = [u * periodX, v * periodY];
  const [left, top] = [Math.floor(x), Math.floor(y)];
  const at = (dx: number, dy: number) => hash(wrap(left + dx, periodX), wrap(top + dy, periodY), seed);
  const [shareX, shareY] = [smooth(0, 1, x - left), smooth(0, 1, y - top)];
  return mixNumber(mixNumber(at(0, 0), at(1, 0), shareX), mixNumber(at(0, 1), at(1, 1), shareX), shareY);
}

function cloud(u: number, v: number, periodX: number, seed: number, octaves = 4, periodY = periodX): number {
  let [total, weight, sum] = [0, 0.5, 0];
  for (let octave = 0; octave < octaves; octave += 1) {
    total += noise(u, v, periodX << octave, periodY << octave, seed + octave) * weight;
    sum += weight;
    weight /= 2;
  }
  return total / sum;
}

/// Клітинки навколо розкиданих точок: каміння, тріщини, листя.
function cells(u: number, v: number, period: number, seed: number, jitter = 0.8) {
  const [x, y] = [u * period, v * period];
  let [nearest, second, id] = [9, 9, 0];
  for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
    const [cellX, cellY] = [Math.floor(x) + dx, Math.floor(y) + dy];
    const [keyX, keyY] = [wrap(cellX, period), wrap(cellY, period)];
    const distance = Math.hypot(cellX + 0.5 + (hash(keyX, keyY, seed) - 0.5) * jitter - x, cellY + 0.5 + (hash(keyX, keyY, seed + 1) - 0.5) * jitter - y);
    if (distance < nearest) [nearest, second, id] = [distance, nearest, hash(keyX, keyY, seed + 2)];
    else if (distance < second) second = distance;
  }
  return { nearest, edge: second - nearest, id };
}

/// Прямокутна кладка зі зсувом рядів.
function bricks(u: number, v: number, columns: number, rows: number, offset: number, seed: number, aspect = 1) {
  const row = Math.floor(v * rows);
  const x = u * columns + (row % 2) * offset;
  const column = wrap(Math.floor(x), columns);
  const [inX, inY] = [x - Math.floor(x), v * rows - row];
  const ratio = columns / rows / aspect;
  return { edge: Math.min(Math.min(inX, 1 - inX) / ratio, Math.min(inY, 1 - inY)), inX, inY, id: hash(column, row, seed) };
}

const grass = (dark: string, light: string, dry: string, seed: number): Recipe => ({ width: SIZE, height: SIZE, relief: 1.5, paint: (u, v) => {
  const patches = cloud(u, v, 4, seed);
  const blades = noise(u + cloud(u, v, 8, seed + 7) * 0.05, v, 128, 48, seed + 3) * 0.6 + noise(u, v + cloud(u, v, 8, seed + 9) * 0.05, 64, 160, seed + 4) * 0.4;
  const color = mix(mix(hex(dark), hex(light), patches * 0.5 + blades * 0.6), hex(dry), smooth(0.58, 0.85, cloud(u, v, 6, seed + 20)) * 0.6);
  return { color: shade(color, 0.82 + blades * 0.36), height: blades * 0.5 };
} });

const ground = (dark: string, light: string, stone: string, stones: number, seed: number, relief = 2): Recipe => ({ width: SIZE, height: SIZE, relief, paint: (u, v) => {
  const soil = cloud(u, v, 5, seed, 6);
  const pebble = cells(u, v, 26, seed + 11);
  const isPebble = pebble.id < stones ? smooth(0.34, 0.2, pebble.nearest) : 0;
  return { color: mix(mix(hex(dark), hex(light), smooth(0.25, 0.75, soil)), shade(hex(stone), 0.75 + pebble.id / Math.max(stones, 0.01) * 0.4), isPebble), height: soil * 0.8 + isPebble * 0.5 };
} });

const rubble = (joint: string, dark: string, light: string, count: number, seed: number, gap = 0.12): Recipe => ({ width: SIZE, height: SIZE, relief: 3, paint: (u, v) => {
  const bend = 0.03;
  const stone = cells(u + cloud(u, v, 8, seed + 5) * bend, v + cloud(u, v, 8, seed + 6) * bend, count, seed, 0.7);
  const body = smooth(gap * 0.4, gap * 2, stone.edge);
  const grain = cloud(u, v, 16, seed + 9, 5);
  return { color: mix(hex(joint), shade(mix(hex(dark), hex(light), stone.id), 0.8 + grain * 0.4), body), height: body * 0.7 + grain * 0.35 };
} });

const slabs = (joint: string, dark: string, light: string, columns: number, rows: number, offset: number, seed: number, gap = 0.03): Recipe => ({ width: SIZE, height: SIZE, relief: 2.5, paint: (u, v) => {
  const slab = bricks(u, v, columns, rows, offset, seed);
  const chip = cloud(u, v, 24, seed + 4, 3) * gap * 1.6;
  const body = smooth(chip, chip + gap, slab.edge);
  const grain = cloud(u, v, 12, seed + 9, 6);
  const crack = smooth(0.035, 0, cells(u, v, 5, seed + 30).edge) * (slab.id > 0.6 ? 0.5 : 0);
  return { color: mix(hex(joint), shade(mix(hex(dark), hex(light), slab.id * 0.6 + grain * 0.4), 0.85 + grain * 0.3 - crack * 0.4), body), height: body * 0.6 + grain * 0.3 - crack * 0.4 };
} });

const planks = (dark: string, light: string, rows: number, seed: number): Recipe => ({ width: SIZE, height: SIZE, relief: 1.6, paint: (u, v) => {
  const board = bricks(u, v, 2, rows, 0.5, seed);
  const wave = cloud(u, v, 4, seed + 2, 3) * 0.35;
  const grain = noise(u, wrap(v + wave * 0.06 + board.id, 1), 6, 180, seed + 3) * 0.6 + noise(u, v, 12, 256, seed + 4) * 0.4;
  const knot = cells(u, v, 6, seed + 15);
  const body = smooth(0.005, 0.06, Math.min(board.inY, 1 - board.inY)) * smooth(0.001, 0.008, Math.min(board.inX, 1 - board.inX));
  const color = shade(mix(hex(dark), hex(light), board.id * 0.5 + grain * 0.5), 1 - (knot.id > 0.8 ? smooth(0.16, 0.05, knot.nearest) * 0.4 : 0));
  return { color: shade(color, 0.3 + body * 0.7), height: body * 0.5 + grain * 0.25 };
} });

const liquid = (deep: string, light: string, foam: string, seed: number, glow = 0): Recipe => ({ width: SIZE, height: SIZE, relief: 0.8, paint: (u, v) => {
  const bend = 0.12;
  const [x, y] = [u + cloud(u, v, 3, seed) * bend, v + cloud(u, v, 3, seed + 8) * bend];
  const ripple = smooth(0.16, 0, cells(x, y, 7, seed + 1).edge) * 0.6 + smooth(0.12, 0, cells(x, y, 13, seed + 2).edge) * 0.4;
  const depth = cloud(u, v, 3, seed + 4, 4);
  return { color: mix(mix(hex(deep), hex(light), depth), hex(foam), ripple * (0.25 + glow + depth * 0.3)), height: ripple * 0.2 };
} });

const lava: Recipe = { width: SIZE, height: SIZE, relief: 3, paint: (u, v) => {
  const crust = cells(u + cloud(u, v, 6, 301) * 0.08, v + cloud(u, v, 6, 302) * 0.08, 7, 303);
  const heat = smooth(0.24, 0.02, crust.edge);
  const grain = cloud(u, v, 12, 304, 5);
  const fire = mix(hex("#b92a08"), hex("#ffcf4a"), smooth(0.45, 1, heat) * 0.7 + grain * 0.3);
  return { color: mix(shade(mix(hex("#2a1614"), hex("#5a2a1c"), grain), 0.7 + crust.id * 0.4), fire, heat), height: (1 - heat) * 0.5 + grain * 0.3 };
} };

const ice: Recipe = { width: SIZE, height: SIZE, relief: 1, paint: (u, v) => {
  const bend = cloud(u, v, 5, 401) * 0.08;
  const crack = smooth(0.025, 0, cells(u + bend, v + bend, 5, 402).edge);
  const body = cloud(u, v, 4, 403, 5);
  return { color: mix(mix(hex("#8fb9d1"), hex("#cfe6f0"), body), hex("#f4fbff"), crack * 0.8), height: body * 0.2 - crack * 0.2 };
} };

const thatch: Recipe = { width: SIZE, height: SIZE, relief: 2, paint: (u, v) => {
  const row = wrap(v * 6 + cloud(u, v, 10, 501) * 0.25, 1);
  const straw = noise(u, v, 150, 10, 502) * 0.6 + noise(u, v, 80, 16, 503) * 0.4;
  return { color: shade(mix(hex("#7d6233"), hex("#d0ad63"), straw), 0.6 + row * 0.45), height: straw * 0.4 + row * 0.3 };
} };

const shingles = (dark: string, light: string, seed: number): Recipe => ({ width: SIZE, height: SIZE, relief: 2.5, paint: (u, v) => {
  const tile = bricks(u, v, 12, 12, 0.5, seed);
  const round = tile.inY - 0.75 + Math.abs(tile.inX - 0.5) ** 2 * 1.6;
  const body = smooth(0.2, 0.05, round);
  const grain = cloud(u, v, 24, seed + 5, 4);
  return { color: shade(mix(hex(dark), hex(light), tile.id * 0.7 + grain * 0.3), (0.45 + body * 0.35) * (0.75 + tile.inY * 0.6)), height: body * 0.5 + tile.inY * 0.4 + grain * 0.2 };
} });

const strip = (paint: (u: number, v: number) => Sample, relief = 2.5): Recipe => ({ width: SIZE, height: STRIP_HEIGHT, relief, paint: (u, v) => {
  const sample = paint(u, v);
  const rim = smooth(0, 0.14, Math.min(v, 1 - v));
  return { color: shade(sample.color, 0.5 + rim * 0.5), height: sample.height + rim * 0.4 };
} });

const wallStones = (joint: string, dark: string, light: string, columns: number, seed: number) => strip((u, v) => {
  const stone = bricks(u, v, columns, 2, 0.5, seed, SIZE / STRIP_HEIGHT);
  const grain = cloud(u, v, 32, seed + 3, 4, 4);
  const body = smooth(0.02, 0.16, stone.edge + grain * 0.05 - 0.02);
  return { color: mix(hex(joint), shade(mix(hex(dark), hex(light), stone.id * 0.7 + grain * 0.3), 0.8 + grain * 0.4), body), height: body * 0.6 + grain * 0.3 };
});

const wallTimber = (dark: string, light: string, seed: number) => strip((u, v) => {
  const beam = bricks(u, v, 2, 1, 0, seed);
  const grain = noise(u, v, 10, 22, seed + 1) * 0.6 + noise(u, v, 24, 32, seed + 2) * 0.4;
  const body = smooth(0.002, 0.012, Math.min(beam.inX, 1 - beam.inX));
  return { color: shade(mix(hex(dark), hex(light), grain * 0.7 + beam.id * 0.3), 0.4 + body * 0.6), height: grain * 0.35 + body * 0.3 };
});

const wallRock = strip((u, v) => {
  const rock = cells(u * 8 % 1, v, 4, 601, 0.9);
  const grain = cloud(u, v, 24, 602, 5, 3);
  const facet = noise(u, v, 22, 3, 603);
  return { color: shade(mix(hex("#4a4540"), hex("#8d857a"), facet * 0.6 + grain * 0.4), 0.8 + rock.id * 0.1 + grain * 0.2), height: facet * 0.8 + grain * 0.5 };
}, 4);

const RECIPES: Record<string, Recipe> = {
  grass: grass("#3f5f26", "#7f9c48", "#9aa457", 11),
  "grass-lush": grass("#234a1e", "#4f8634", "#6b9a3c", 31),
  "grass-dry": grass("#7c7138", "#b5a35a", "#c7b273", 51),
  moss: grass("#33452a", "#667a45", "#5a5f43", 71),
  dirt: ground("#4b3624", "#80603f", "#8c8071", 0.08, 91),
  mud: ground("#30251a", "#57442f", "#4c4032", 0.03, 111, 3),
  sand: ground("#c3a468", "#e2c98f", "#b89f72", 0.02, 131, 1),
  gravel: ground("#5e594f", "#7d776a", "#a19a8c", 0.95, 151, 3),
  rock: rubble("#3a3835", "#5f5b55", "#8a857c", 7, 171, 0.05),
  cobble: rubble("#38332c", "#6c665c", "#a0988a", 12, 191),
  "cave-floor": rubble("#26221f", "#3f3934", "#5c544b", 5, 211, 0.04),
  flagstone: slabs("#3b3833", "#77736a", "#a5a093", 4, 4, 0, 231),
  "dungeon-slabs": slabs("#201f20", "#4a4a4d", "#6f6f70", 4, 8, 0.5, 251),
  marble: slabs("#8d877c", "#d5cfc3", "#f0ece2", 4, 4, 0, 271, 0.015),
  "brick-floor": slabs("#54463a", "#8a4c34", "#b76d4b", 8, 16, 0.5, 291, 0.06),
  planks: planks("#6a4626", "#a97a46", 8, 311),
  "planks-dark": planks("#35241a", "#5f432d", 8, 331),
  "planks-grey": planks("#5c564d", "#938b7c", 8, 351),
  water: liquid("#2a6377", "#4c94a3", "#c5e8ea", 371),
  "water-deep": liquid("#12304a", "#1f526f", "#6fa7bd", 391),
  swamp: liquid("#2d3a22", "#55633a", "#8a9257", 411),
  lava,
  snow: ground("#d3dfe8", "#f6fafc", "#e6eef3", 0.02, 431, 1.2),
  ice,
  "roof-clay": shingles("#7f3b25", "#bb6a45", 451),
  "roof-slate": shingles("#333c46", "#63707c", 471),
  "roof-thatch": thatch,
  "wall-stone": wallStones("#2b2825", "#69645b", "#a09a8d", 16, 491),
  "wall-dungeon": wallStones("#161516", "#3a3a3d", "#626264", 12, 511),
  "wall-brick": wallStones("#4b3b30", "#7f412b", "#b0644a", 24, 531),
  "wall-wood": wallTimber("#4d311b", "#8d6238", 551),
  "wall-rock": wallRock,
};

async function drawTile(name: string, { width, height, relief, paint }: Recipe) {
  const samples = Array.from({ length: width * height }, (_, index) => paint((index % width) / width, Math.floor(index / width) / height));
  const heightAt = (x: number, y: number) => samples[wrap(y, height) * width + wrap(x, width)].height;
  const pixels = Buffer.alloc(width * height * 3);
  samples.forEach(({ color }, index) => {
    const [x, y] = [index % width, Math.floor(index / width)];
    const slope = heightAt(x - 1, y) - heightAt(x + 1, y) + heightAt(x, y - 1) - heightAt(x, y + 1);
    const light = clamp(1 - slope * relief * 0.35, 0.55, 1.5);
    color.forEach((channel, part) => { pixels[index * 3 + part] = Math.round(clamp(channel * light) * 255); });
  });
  const image = sharp(pixels, { raw: { width, height, channels: 3 } });
  await image.clone().webp({ quality: 78 }).toFile(path.join(OUT_DIR, `${name}.webp`));
  await image.clone().resize(96, height === width ? 96 : 24, { fit: "cover" }).webp({ quality: 78 }).toFile(path.join(OUT_DIR, `${name}-96.webp`));
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  for (const [name, recipe] of Object.entries(RECIPES)) await drawTile(name, recipe);
  console.log(`Плиток: ${Object.keys(RECIPES).length}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
