"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useModeRouter } from "@/components/no-ai/NoAiModeProvider";
import { usePersFormStore } from "@/lib/stores/persFormStore";
import type { IdentityChangeResult } from "@/server/db/identity-change";

export function useOriginChangeSubmission(persId: number, onSave: () => Promise<IdentityChangeResult>) {
  const router = useModeRouter();
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const isSavedRef = useRef(false);

  // Чернетку чистимо, коли сторінка зникає: інакше перед переходом блимає перший крок.
  useEffect(() => () => {
    if (isSavedRef.current) clearDraft();
  }, []);

  const save = async () => {
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    setIsSaving(true);
    const result = await onSave().catch((): IdentityChangeResult => ({ success: false, error: "Не вдалося зберегти. Перевірте звʼязок і спробуйте ще раз." }));
    if (result.success) {
      isSavedRef.current = true;
      usePersFormStore.persist.clearStorage();
      toast.success("Готово, лист оновлено.");
      result.notices.forEach((notice) => toast.info(notice, { duration: 12_000 }));
      router.push(`/char/${persId}`);
      router.refresh();
      return;
    }
    toast.error(result.error);
    isSavingRef.current = false;
    setIsSaving(false);
  };

  return { isSaving, save };
}

function clearDraft(): void {
  usePersFormStore.getState().resetForm();
  usePersFormStore.persist.clearStorage();
}
