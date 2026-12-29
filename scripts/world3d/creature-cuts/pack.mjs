/// Вирізи істот для фігурок на 3D-полі: node scripts/world3d/creature-cuts/pack.mjs
/// Постать знаходить Vision із macOS (потрібен swiftc); картинки без придатної постаті дістають суцільну маску, і гра робить із них круглий жетон.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";

const SIDE = 320;
const SOLID = 127;
const IMAGES = "public/images/creatures/";
const CUTS = "public/images/creatures-cut/";
const CATALOGUES = ["src/lib/generated/creatures.json", "src/lib/generated/creatures2024.json"];
/// Переглянуто очима: зграя на суцільному тлі, уривки, туман.
const TOKENS_BY_EYE = new Set(["mm-bat-bf1171e9ee.webp", "swarm-bats.webp", "steam-mephit.webp", "vgm-orc-claw-of-luthic-1c9ea67f3d.webp", "xmm-commoner-c196b7bf41.webp", "scion-of-grolantor.webp", "skulk.webp", "2024/quaggoth.webp", "2024/spirit-naga.webp", "2024/green-dragon.webp", "2024/mm-plesiosaurus-50c0cb40a2.webp", "2014/mm-plesiosaurus-50c0cb40a2.webp"]);

/// Бліді істоти: світла пляма біля краю — їхнє власне тіло, а не акварель тла.
const PALE_BY_EYE = /\/(banshee|unicorn|pegasus|yeti|fox|cave-fisher|air-elemental|gelatinous-cube|bone-devil|demilich|ki-rin|phase-spider|polar-bear|winter-wolf|ghost|.*-(hare|draconic-shard|dolphin-delighter|giant-goose|topaz-dragon-wyrmling|runic-colossus)-[0-9a-f]+)\.webp$/;

const work = mkdtempSync(path.join(tmpdir(), "creature-cuts-"));
const pictures = listPictures();
findBodies(pictures.filter(({ isRound }) => !isRound));
let tokens = 0;
for (let at = 0; at < pictures.length; at += 8) await Promise.all(pictures.slice(at, at + 8).map(packCut));
console.log(`картинок ${pictures.length}, постатей ${pictures.length - tokens}, жетонів ${tokens}`);

function listPictures() {
  const found = new Map();
  for (const file of CATALOGUES) {
    const data = JSON.parse(readFileSync(file, "utf8"));
    for (const { imageUrl, imageShape } of data) {
      if (!imageUrl) continue;
      const source = `public${imageUrl.split("?")[0]}`;
      if (found.has(source)) continue;
      found.set(source, { source, isRound: imageShape === "round", cut: source.replace(IMAGES, CUTS), raw: path.join(work, `${found.size}.png`) });
    }
  }
  return [...found.values()];
}

function findBodies(list) {
  const tool = path.join(work, "cut"), order = path.join(work, "list.txt");
  writeFileSync(order, list.map(({ source, raw }) => `${source}\t${raw}`).join("\n"));
  execFileSync("swiftc", ["-O", path.join(import.meta.dirname, "cut.swift"), "-o", tool], { stdio: "inherit" });
  execFileSync(tool, [order], { stdio: "inherit" });
}

async function packCut({ source, isRound, cut, raw }) {
  mkdirSync(path.dirname(cut), { recursive: true });
  const isToken = isRound || [1, 2].some((parts) => TOKENS_BY_EYE.has(source.split("/").slice(-parts).join("/"))) || !existsSync(raw);
  const body = isToken ? null : await readBody(source, raw);
  if (body && !isCropped(body)) return saveMask(cut, body);
  tokens += 1;
  return saveMask(cut, { width: 8, height: 8, alpha: new Uint8Array(64).fill(255) });
}

async function readBody(source, raw) {
  const { width: fullWidth, height: fullHeight } = await sharp(source).metadata();
  const scale = Math.min(1, SIDE / Math.max(fullWidth, fullHeight));
  const [width, height] = [Math.round(fullWidth * scale), Math.round(fullHeight * scale)];
  const pixels = await sharp(source).ensureAlpha().resize(width, height, { fit: "fill" }).raw().toBuffer();
  const mask = await sharp(raw).resize(width, height, { fit: "fill" }).extractChannel(0).raw().toBuffer();
  const alpha = Uint8Array.from(mask, (value, at) => Math.min(value, pixels[at * 4 + 3]));
  if (PALE_BY_EYE.test(source)) return { width, height, alpha };
  clearGaps({ width, height, alpha, pixels });
  clearWash({ width, height, alpha, pixels: await sharp(pixels, { raw: { width, height, channels: 4 } }).blur(1.2).raw().toBuffer() });
  return { width, height, alpha };
}

/// Vision лишає між рукою й тулубом латки білого тла: прибираємо суцільні плями кольору краю.
function clearGaps({ width, height, alpha, pixels }) {
  const paper = readPaper(width, height, pixels);
  if (!paper) return;
  const isPaper = (at) => paper.every((value, channel) => Math.abs(pixels[at * 4 + channel] - value) < 15);
  const seen = new Uint8Array(alpha.length);
  for (let start = 0; start < alpha.length; start += 1) {
    if (seen[start] || alpha[start] < 20 || !isPaper(start)) continue;
    const patch = [start];
    seen[start] = 1;
    for (let next = 0; next < patch.length; next += 1) {
      const at = patch[next], x = at % width;
      for (const near of [x ? at - 1 : -1, x < width - 1 ? at + 1 : -1, at - width, at + width]) {
        if (near < 0 || near >= alpha.length || seen[near] || !isPaper(near)) continue;
        seen[near] = 1;
        patch.push(near);
      }
    }
    if (patch.length > alpha.length * 0.0012) for (const at of patch) alpha[at] = 0;
  }
}

/// Акварельна пляма за спиною: зрізаємо світле й нейтральне від краю обрису всередину, доки не дійдемо до самої істоти.
function clearWash({ width, alpha, pixels }) {
  const isWash = (at) => {
    const tones = [pixels[at * 4], pixels[at * 4 + 1], pixels[at * 4 + 2]];
    return Math.min(...tones) > 205 && Math.max(...tones) - Math.min(...tones) < 40;
  };
  const edge = [...alpha.keys()].filter((at) => alpha[at] < SOLID);
  const seen = new Uint8Array(alpha.length);
  for (const at of edge) seen[at] = 1;
  for (let next = 0; next < edge.length; next += 1) {
    const at = edge[next], x = at % width;
    for (const near of [x ? at - 1 : -1, x < width - 1 ? at + 1 : -1, at - width, at + width]) {
      if (near < 0 || near >= alpha.length || seen[near] || !isWash(near)) continue;
      seen[near] = 1;
      alpha[near] = 0;
      edge.push(near);
    }
  }
}

function readPaper(width, height, pixels) {
  const edge = [];
  for (let x = 0; x < width; x += 1) edge.push(x, (height - 1) * width + x);
  for (let y = 0; y < height; y += 1) edge.push(y * width, y * width + width - 1);
  const solid = edge.filter((at) => pixels[at * 4 + 3] > 250);
  const light = solid.filter((at) => Math.min(pixels[at * 4], pixels[at * 4 + 1], pixels[at * 4 + 2]) > 236);
  if (solid.length >= edge.length * 0.5 && light.length <= solid.length * 0.6) return null;
  if (light.length <= 20) return [255, 255, 255];
  return [0, 1, 2].map((channel) => light.map((at) => pixels[at * 4 + channel]).sort((a, b) => a - b)[light.length >> 1]);
}

/// Постать, яку рівно зрізав край картини, фігуркою виглядає зламаною. Знизу зріз не заважає: там підставка.
function isCropped({ width, height, alpha }) {
  const isSolid = (x, y) => alpha[y * width + x] > SOLID;
  let [left, right, top, area] = [0, 0, 0, 0];
  const [xs, ys] = [new Set(), new Set()];
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if (isSolid(x, y)) { area += 1; xs.add(x); ys.add(y); }
  if (area < width * height * 0.035) return true;
  const [bodyWidth, bodyHeight] = [xs, ys].map((spots) => Math.max(...spots) - Math.min(...spots) + 1);
  for (let y = 0; y < height; y += 1) { left += isSolid(1, y); right += isSolid(width - 2, y); }
  for (let x = 0; x < width; x += 1) top += isSolid(x, 1);
  return Math.max(left, right) / bodyHeight > 0.3 || (left + right) / bodyHeight > 0.42 || top / bodyWidth > 0.3 || area / (bodyWidth * bodyHeight) > 0.86;
}

function saveMask(file, { width, height, alpha }) {
  const pixels = Buffer.alloc(alpha.length * 4, 255);
  alpha.forEach((value, at) => { pixels[at * 4 + 3] = value; });
  return sharp(pixels, { raw: { width, height, channels: 4 } }).webp({ quality: 1, alphaQuality: 60, effort: 6 }).toFile(file);
}
