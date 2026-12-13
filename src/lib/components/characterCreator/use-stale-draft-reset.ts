"use client";

import { useEffect, useRef } from "react";
import { findStaleDraftReset } from "@/lib/components/characterCreator/creation-draft-reset";
import { usePersFormStore } from "@/lib/stores/persFormStore";

export function useStaleDraftReset(): void {
  const { formData, isHydrated, resetNonce, updateFormData } = usePersFormStore();
  const previousDraftRef = useRef<{ formData: typeof formData; resetNonce: number } | null>(null);

  useEffect(() => {
    if (!isHydrated) {
      previousDraftRef.current = null;
      return;
    }
    const previous = previousDraftRef.current;
    previousDraftRef.current = { formData, resetNonce };
    if (!previous || previous.resetNonce !== resetNonce) return;
    const staleReset = findStaleDraftReset(previous.formData, formData);
    if (Object.keys(staleReset).length) updateFormData(staleReset);
  }, [formData, isHydrated, resetNonce, updateFormData]);
}
