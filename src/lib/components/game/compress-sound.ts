import { createMp3Encoder } from "wasm-media-encoders";
import { isMp3, MAX_COMPRESSED_SECONDS, planSoundCompression } from "@/rules/sound-compression";
import { decodeSound } from "./scene-sounds";

const MAX_BLOCKING_MS = 40;

export async function compressSound(file: File, duration: number, onProgress: (percent: number) => void): Promise<File> {
  const audio = await decodeSound(new OfflineAudioContext(1, 1, planSoundCompression(duration).sampleRate), await cutLongMp3(file, duration).arrayBuffer());
  const plan = planSoundCompression(audio.duration);
  const samples = readSamples(audio, plan.channels);
  const encoder = await createMp3Encoder();
  encoder.configure({ sampleRate: audio.sampleRate, channels: samples.length === 1 ? 1 : 2, bitrate: plan.bitrate });
  const end = Math.floor(plan.seconds * audio.sampleRate);
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let pausedAt = performance.now();
  for (let from = 0; from < end; from += audio.sampleRate) {
    const to = Math.min(end, from + audio.sampleRate);
    parts.push(encoder.encode(samples.map((channel) => channel.subarray(from, to))).slice());
    if (performance.now() - pausedAt < MAX_BLOCKING_MS) continue;
    onProgress(Math.round((to / end) * 100));
    await new Promise((resolve) => setTimeout(resolve));
    pausedAt = performance.now();
  }
  parts.push(encoder.finalize().slice());
  return new File(parts, file.name, { type: "audio/mpeg" });
}

/// Година розкодованого звуку — понад 1 ГБ памʼяті. MP3 читається з будь-якого шматка, тож решту не розкодовуємо.
function cutLongMp3(file: File, duration: number): Blob {
  if (!isMp3(file) || duration <= MAX_COMPRESSED_SECONDS) return file;
  return file.slice(0, Math.ceil((file.size * MAX_COMPRESSED_SECONDS * 1.1) / duration));
}

function readSamples(audio: AudioBuffer, channels: 1 | 2): Float32Array[] {
  const left = audio.getChannelData(0);
  if (audio.numberOfChannels === 1) return [left];
  const right = audio.getChannelData(1);
  if (channels === 2) return [left, right];
  for (let index = 0; index < left.length; index++) left[index] = (left[index] + right[index]) / 2;
  return [left];
}
