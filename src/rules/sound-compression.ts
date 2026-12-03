import { OWN_SOUND_LIMITS } from "./game-atmosphere";

export const MAX_COMPRESSED_SECONDS = 10 * 60;

const QUALITIES = [
  { bitrate: 128, channels: 2, sampleRate: 44100 },
  { bitrate: 96, channels: 2, sampleRate: 44100 },
  { bitrate: 64, channels: 1, sampleRate: 32000 },
] as const;

/// Найкраща якість, за якої звук вміщається в ліміт; довший за 10 хвилин обрізається.
export function planSoundCompression(duration: number) {
  const seconds = Math.min(duration, MAX_COMPRESSED_SECONDS);
  const quality = QUALITIES.find(({ bitrate }) => ((seconds + 1) * bitrate * 1000) / 8 <= OWN_SOUND_LIMITS.bytes) ?? QUALITIES[QUALITIES.length - 1];
  return { seconds, ...quality };
}

export const isMp3 = ({ type, name }: { type: string; name: string }) => type === "audio/mpeg" || /\.mp3$/i.test(name);
