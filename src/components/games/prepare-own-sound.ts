import { toast } from "sonner";
import { readAudioDuration } from "@/lib/components/game/scene-sounds";
import { isChunkLoadError } from "@/lib/offline/chunk-load-error";
import { offerReopening } from "@/lib/offline/offer-reopening";
import { OWN_SOUND_LIMITS } from "@/rules/game-atmosphere";
import { isMp3, MAX_COMPRESSED_SECONDS } from "@/rules/sound-compression";

/// shortcut: M4A і WAV розкодовуються цілком, тож довші за пів години забрали б понад 0,5 ГБ памʼяті; MP3 ріжеться до розкодування.
const MAX_WHOLE_DECODE_SECONDS = 30 * 60;

/// Завеликий звук стискається без питань: різниці на слух немає. null — файл не вдалося підготувати.
export async function prepareOwnSound(file: File, onProgress: (percent: number) => void): Promise<File | null> {
  if (file.size <= OWN_SOUND_LIMITS.bytes) return file;
  const duration = await measureFile(file);
  if (!duration) return reportFailure("Браузер не зміг відкрити цей файл — спробуйте інший");
  if (duration > MAX_WHOLE_DECODE_SECONDS && !isMp3(file)) return reportFailure("M4A і WAV довші за 30 хвилин не стиснути — завантажте MP3");
  try {
    const { compressSound } = await import("@/lib/components/game/compress-sound");
    const sound = await compressSound(file, duration, onProgress);
    if (duration > MAX_COMPRESSED_SECONDS) toast(`Файл задовгий — залишили перші ${MAX_COMPRESSED_SECONDS / 60} хвилин`);
    return sound;
  } catch (error) {
    if (isChunkLoadError(error)) return offerReopening("З вашим файлом усе гаразд: відкрийте сторінку наново й додайте його ще раз."), null;
    console.error("Не вдалося стиснути звук", error);
    return reportFailure("Не вдалося стиснути файл — спробуйте інший");
  }
}

function reportFailure(message: string): null {
  toast.error(message);
  return null;
}

async function measureFile(file: File): Promise<number | null> {
  const url = URL.createObjectURL(file);
  try {
    return await readAudioDuration(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}
