"use client";

import { toast } from "sonner";
import { ImageCropDialog } from "@/lib/components/portrait/ImageCropDialog";
import { uploadPersPortrait } from "@/lib/actions/pers-portraits";

type Props = { persId: number; file: File | null; onClose: () => void; onPortraitChange: (portraitKey: string | null) => void };

/// Портрет міняється лише тут: знімок → рамка → підтвердження людини.
export function PortraitMaker({ persId, file, onClose, onPortraitChange }: Props) {
  const upload = async (blob: Blob) => {
    onClose();
    const form = new FormData();
    form.set("persId", String(persId));
    form.set("file", blob, "portrait.webp");
    const result = await uploadPersPortrait(form).catch(() => ({ success: false as const, error: "Портрет не збережено. Перевірте звʼязок і спробуйте ще раз." }));
    if (!result.success) return void toast.error(result.error);
    onPortraitChange(result.portraitKey);
    toast.success("Портрет оновлено");
  };
  return <ImageCropDialog file={file} title="Новий портрет із 3D" onCancel={onClose} onCropped={upload} onUnreadable={() => (onClose(), toast.error("Знімок не вдався. Спробуйте ще раз."))} />;
}
