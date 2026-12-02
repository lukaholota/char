import { CLIENT_PORTRAIT_EDGE, CLIENT_SCREENSHOT_EDGE, DETAILED_MAP_PIXELS, findFittedSize, MAX_IMAGE_UPLOAD_BYTES, MAX_MAP_UPLOAD_BYTES } from "@/lib/media-upload-limits";
import type { SourceSquare } from "./crop-geometry";

const OUTPUT_TYPE = "image/webp";
const PORTRAIT_PASSES = [
  { edge: CLIENT_PORTRAIT_EDGE, quality: 0.8 },
  { edge: CLIENT_PORTRAIT_EDGE, quality: 0.6 },
  { edge: 384, quality: 0.5 },
];

export async function cropImageForUpload(bitmap: ImageBitmap, square: SourceSquare): Promise<Blob> {
  const [firstPass, ...remainingPasses] = PORTRAIT_PASSES;
  let encoded = await encodeCanvas(drawSquareCrop(bitmap, square, firstPass.edge), firstPass.quality);
  for (const pass of remainingPasses) {
    if (encoded.size <= MAX_IMAGE_UPLOAD_BYTES) return encoded;
    encoded = await encodeCanvas(drawSquareCrop(bitmap, square, pass.edge), pass.quality);
  }
  return encoded;
}

function drawSquareCrop(bitmap: ImageBitmap, square: SourceSquare, maxEdge: number): HTMLCanvasElement {
  const edge = Math.max(1, Math.min(maxEdge, Math.round(square.size)));
  const canvas = document.createElement("canvas");
  canvas.width = edge;
  canvas.height = edge;
  canvas.getContext("2d")?.drawImage(bitmap, square.x, square.y, square.size, square.size, 0, 0, edge, edge);
  return canvas;
}

/// Скріншот стискається двома заходами: спершу м\u02bcяко, а якщо не влізає в ліміт дії — сильніше.
type ShrinkPass = { quality: number; edge?: number; pixels?: number };

const SCREENSHOT_PASSES: ShrinkPass[] = [
  { edge: CLIENT_SCREENSHOT_EDGE, quality: 0.8 },
  { edge: 1200, quality: 0.6 },
];

const DETAILED_MAP_PASSES: ShrinkPass[] = [
  { pixels: DETAILED_MAP_PIXELS, quality: 0.9 },
  { pixels: DETAILED_MAP_PIXELS, quality: 0.8 },
  { pixels: DETAILED_MAP_PIXELS / 4, quality: 0.8 },
];

/// Мапа, що вже не більша за потрібну, їде як є: сервер усе одно перекодує її один раз.
export async function shrinkDetailedMapForUpload(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const fitted = findFittedSize(bitmap.width, bitmap.height, { maxPixels: DETAILED_MAP_PIXELS });
  const fitsAsIs = fitted.width === bitmap.width && fitted.height === bitmap.height && file.size <= MAX_MAP_UPLOAD_BYTES;
  bitmap.close();
  return fitsAsIs ? file : shrinkScreenshotForUpload(file, DETAILED_MAP_PASSES, MAX_MAP_UPLOAD_BYTES);
}

export async function shrinkScreenshotForUpload(file: Blob, passes = SCREENSHOT_PASSES, maxBytes = MAX_IMAGE_UPLOAD_BYTES): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    let smallest: Blob | null = null;
    for (const pass of passes) {
      const encoded = await encodeOpaqueCanvas(drawFitted(bitmap, pass.edge, pass.pixels), pass.quality);
      if (encoded.size <= maxBytes) return encoded;
      smallest = encoded;
    }
    return smallest ?? file;
  } finally {
    bitmap.close();
  }
}

function drawFitted(bitmap: ImageBitmap, maxEdge?: number, maxPixels?: number): HTMLCanvasElement {
  const size = findFittedSize(bitmap.width, bitmap.height, { maxEdge, maxPixels });
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function shrinkObjectImageForUpload(file: File): Promise<Blob> {
  if (file.size <= MAX_IMAGE_UPLOAD_BYTES) return file;
  const bitmap = await createImageBitmap(file);
  try {
    const full = await encodeCanvas(drawFitted(bitmap, CLIENT_PORTRAIT_EDGE), 0.85);
    return full.size <= MAX_IMAGE_UPLOAD_BYTES ? full : encodeCanvas(drawFitted(bitmap, 384), 0.75);
  } finally {
    bitmap.close();
  }
}

const VIDEO_STILL_AT_SECONDS = 0.1;
const VIDEO_STILL_TIMEOUT_MS = 15_000;

/// Кадр відео лишає прозорість — з нього сервер робить мініатюру, а мапа показує його, де відео не грає.
export async function captureVideoStillForUpload(file: Blob): Promise<Blob> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  const url = URL.createObjectURL(file);
  try {
    await seekVideoForStill(video, url);
    const bitmap = await createImageBitmap(video);
    try {
      return await encodeCanvas(drawFitted(bitmap, CLIENT_PORTRAIT_EDGE), 0.85);
    } finally {
      bitmap.close();
    }
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

function seekVideoForStill(video: HTMLVideoElement, url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Браузер не відкрив відео")), VIDEO_STILL_TIMEOUT_MS);
    video.onerror = () => {
      clearTimeout(timer);
      reject(new Error("Браузер не відкрив відео"));
    };
    video.onloadeddata = () => {
      video.currentTime = Math.min(VIDEO_STILL_AT_SECONDS, video.duration / 2 || 0);
    };
    video.onseeked = () => {
      clearTimeout(timer);
      resolve();
    };
    video.preload = "auto";
    video.src = url;
  });
}

function encodeCanvas(canvas: HTMLCanvasElement, quality: number, type = OUTPUT_TYPE): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Браузер не зміг стиснути картинку"))), type, quality);
  });
}

/// Safari не кодує webp і мовчки віддає PNG — для мапи це мегабайти; без прозорості JPEG стискає не гірше.
async function encodeOpaqueCanvas(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  const encoded = await encodeCanvas(canvas, quality);
  return encoded.type === OUTPUT_TYPE ? encoded : encodeCanvas(canvas, quality, "image/jpeg");
}
