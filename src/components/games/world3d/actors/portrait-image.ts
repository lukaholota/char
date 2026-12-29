import { buildSiteImageUrl } from "@/lib/media-url";
import { findInitials, type PersonTone } from "./people";
import { findPortraitCut, type AlphaGrid, type PortraitCut } from "./portrait-relief";

export type Portrait = { canvas: HTMLCanvasElement; cut: PortraitCut; grid: AlphaGrid; aspect: number };
type Picture = HTMLCanvasElement;
type Box = { x: number; y: number; width: number; height: number };

const PICTURE_WIDTH = 640;
const SIDE = 448;
const MARGIN = 10;
const OUTLINE = 6;
const GRID_SIDE = 30;
/// Суцільна маска 8×8 з pack.mjs: істоту не відділити від тла.
const TOKEN_MASK = 8;
const EDGE = "#17110c";
const CATALOGUE = "/images/creatures/";
const CUTS = "/images/creatures-cut/";
const BACKDROPS: Record<PersonTone, [string, string]> = { own: ["#3c5160", "#141c24"], ally: ["#3d5546", "#141f19"], foe: ["#66342f", "#231110"], neutral: ["#57493a", "#1f1913"] };

export async function paintPortrait(imageUrl: string | null, name: string, tone: PersonTone): Promise<Portrait> {
  const { picture, cut } = (imageUrl && await loadCutPicture(imageUrl)) || { picture: null, cut: "token" };
  const canvas = picture && cut === "figure" ? paintBody(picture) : paintToken(picture ?? paintInitials(findInitials(name), tone));
  return { canvas, cut, grid: readAlphaGrid(canvas), aspect: canvas.width / canvas.height };
}

/// Істоти бестіарію мають готову маску постаті; чужа картинка вирізана лише тоді, коли сама прозора.
async function loadCutPicture(imageUrl: string): Promise<{ picture: Picture; cut: PortraitCut } | null> {
  const address = imageUrl.split("?")[0];
  const isCatalogue = address.startsWith(CATALOGUE);
  const [image, mask] = await Promise.all([loadImage(buildSiteImageUrl(imageUrl, PICTURE_WIDTH)), isCatalogue ? loadImage(address.replace(CATALOGUE, CUTS)) : null]);
  if (!image) return null;
  const scale = Math.min(1, PICTURE_WIDTH / Math.max(image.naturalWidth, image.naturalHeight));
  const { canvas, pen } = openCanvas(image.naturalWidth * scale, image.naturalHeight * scale);
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  if (!mask) return { picture: canvas, cut: findPortraitCut(readAlphaGrid(canvas)) };
  pen.globalCompositeOperation = "destination-in";
  pen.drawImage(mask, 0, 0, canvas.width, canvas.height);
  return { picture: canvas, cut: mask.naturalWidth === TOKEN_MASK ? "token" : "figure" };
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image.naturalWidth ? image : null);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

function openCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  Object.assign(canvas, { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) });
  const pen = canvas.getContext("2d", { willReadFrequently: true })!;
  pen.imageSmoothingQuality = "high";
  return { canvas, pen };
}

function readAlpha(canvas: HTMLCanvasElement): Uint8Array {
  const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
  return Uint8Array.from({ length: data.length / 4 }, (_, at) => data[at * 4 + 3]);
}

function readAlphaGrid(picture: Picture): AlphaGrid {
  const scale = GRID_SIDE / Math.max(picture.width, picture.height);
  const { canvas, pen } = openCanvas(picture.width * scale, picture.height * scale);
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return { width: canvas.width, height: canvas.height, alpha: readAlpha(canvas) };
}

/// Ноги мають торкатися підставки, тож порожні поля картинки зрізаємо, а темний край малюємо навколо самої постаті.
function paintBody(picture: Picture): HTMLCanvasElement {
  const box = findBodyBox(picture);
  const scale = (SIDE - MARGIN * 2) / Math.max(box.width, box.height);
  const [width, height] = [box.width * scale, box.height * scale];
  const { canvas, pen } = openCanvas(width + MARGIN * 2, height + MARGIN * 2);
  const shadow = paintShadow(picture);
  const put = (source: Picture, x: number, y: number) => pen.drawImage(source, box.x, box.y, box.width, box.height, MARGIN + x, MARGIN + y, width, height);
  for (let turn = 0; turn < Math.PI * 2; turn += Math.PI / 8) put(shadow, Math.cos(turn) * OUTLINE, Math.sin(turn) * OUTLINE);
  put(picture, 0, 0);
  return canvas;
}

function findBodyBox(picture: Picture): Box {
  const alpha = readAlpha(picture);
  let [left, top, right, bottom] = [picture.width, picture.height, 0, 0];
  alpha.forEach((value, at) => {
    if (value < 128) return;
    const [x, y] = [at % picture.width, Math.floor(at / picture.width)];
    [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x + 1), Math.max(bottom, y + 1)];
  });
  return right > left ? { x: left, y: top, width: right - left, height: bottom - top } : { x: 0, y: 0, width: picture.width, height: picture.height };
}

function paintShadow(picture: Picture): Picture {
  const { canvas, pen } = openCanvas(picture.width, picture.height);
  pen.drawImage(picture, 0, 0);
  pen.globalCompositeOperation = "source-in";
  pen.fillStyle = EDGE;
  pen.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

/// Обличчя на портретах майже завжди вгорі, тож зайве зрізаємо переважно знизу.
function paintToken(picture: Picture): HTMLCanvasElement {
  const { canvas, pen } = openCanvas(SIDE, SIDE);
  const [middle, radius, side] = [SIDE / 2, SIDE / 2 - MARGIN, Math.min(picture.width, picture.height)];
  pen.beginPath();
  pen.arc(middle, middle, radius, 0, Math.PI * 2);
  pen.fillStyle = EDGE;
  pen.fill();
  pen.clip();
  pen.drawImage(picture, (picture.width - side) / 2, (picture.height - side) * 0.2, side, side, MARGIN, MARGIN, radius * 2, radius * 2);
  pen.lineWidth = OUTLINE * 4;
  pen.strokeStyle = EDGE;
  pen.stroke();
  return canvas;
}

function paintInitials(initials: string, tone: PersonTone): Picture {
  const { canvas, pen } = openCanvas(SIDE, SIDE);
  const [light, dark] = BACKDROPS[tone];
  const glow = pen.createRadialGradient(SIDE / 2, SIDE * 0.4, 20, SIDE / 2, SIDE / 2, SIDE * 0.6);
  glow.addColorStop(0, light);
  glow.addColorStop(1, dark);
  pen.fillStyle = glow;
  pen.fillRect(0, 0, SIDE, SIDE);
  pen.fillStyle = "#ead9b5";
  pen.font = `600 ${Math.round(SIDE * 0.42)}px ${getComputedStyle(document.body).fontFamily}`;
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.fillText(initials, SIDE / 2, SIDE / 2);
  return canvas;
}
