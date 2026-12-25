import { CanvasTexture, LinearMipmapLinearFilter, SRGBColorSpace } from "three";
import { findInitials, type PersonTone } from "./people";

export const PORTRAIT_ASPECT = 0.74;
const SIZE = { width: 384, height: Math.round(384 / PORTRAIT_ASPECT) };
const BACKDROPS: Record<PersonTone, [string, string]> = { own: ["#3c5160", "#141c24"], ally: ["#3d5546", "#141f19"], foe: ["#66342f", "#231110"], neutral: ["#57493a", "#1f1913"] };

/// Зображення йде через оптимізатор сайту: той самий домен, менший файл і дозволене читання на канвасі.
const buildPortraitUrl = (url: string) => (/^(data|blob):/.test(url) ? url : `/_next/image?url=${encodeURIComponent(url)}&w=640&q=75`);

export async function paintPortrait(imageUrl: string | null, name: string, tone: PersonTone): Promise<CanvasTexture> {
  const canvas = document.createElement("canvas");
  Object.assign(canvas, SIZE);
  const pen = canvas.getContext("2d")!;
  paintBackdrop(pen, tone);
  const image = imageUrl ? await loadImage(buildPortraitUrl(imageUrl)) : null;
  if (image) coverWithImage(pen, image);
  else paintInitials(pen, findInitials(name));
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  return texture;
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

function paintBackdrop(pen: CanvasRenderingContext2D, tone: PersonTone) {
  const [light, dark] = BACKDROPS[tone];
  const glow = pen.createRadialGradient(SIZE.width / 2, SIZE.height * 0.36, 20, SIZE.width / 2, SIZE.height * 0.5, SIZE.height * 0.68);
  glow.addColorStop(0, light);
  glow.addColorStop(1, dark);
  pen.fillStyle = glow;
  pen.fillRect(0, 0, SIZE.width, SIZE.height);
}

/// Обличчя на портретах майже завжди вгорі, тож зайве зрізаємо переважно знизу.
function coverWithImage(pen: CanvasRenderingContext2D, image: HTMLImageElement) {
  const scale = Math.max(SIZE.width / image.naturalWidth, SIZE.height / image.naturalHeight);
  const [width, height] = [image.naturalWidth * scale, image.naturalHeight * scale];
  pen.imageSmoothingQuality = "high";
  pen.drawImage(image, (SIZE.width - width) / 2, (SIZE.height - height) * 0.2, width, height);
}

function paintInitials(pen: CanvasRenderingContext2D, initials: string) {
  pen.fillStyle = "#ead9b5";
  pen.font = `600 ${Math.round(SIZE.width * 0.42)}px ${getComputedStyle(document.body).fontFamily}`;
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.fillText(initials, SIZE.width / 2, SIZE.height * 0.5);
}
