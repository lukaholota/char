"use client";

import { useState } from "react";
import type { PersWithRelations } from "@/lib/actions/pers";
import { listMagicItemsCardLinks } from "@/lib/logic/magic-weapon-links";

export function useMagicItemSelection(pers: PersWithRelations) {
  const [selection, setSelection] = useState<{ linkId: number; open: boolean } | null>(null);
  const [removingIds, setRemovingIds] = useState<Set<number>>(() => new Set());
  const links = listMagicItemsCardLinks(pers);
  const selected = links.find((link) => link.persMagicItemId === selection?.linkId) ?? null;

  const openDetails = (linkId: number) => setSelection({ linkId, open: true });
  const closeDetails = (linkId: number) =>
    setSelection((current) => current?.linkId === linkId ? { ...current, open: false } : current);
  const markDeleted = (linkId: number) => setRemovingIds((current) => new Set(current).add(linkId));

  return { links, selected, hasOpened: selection !== null, isOpen: Boolean(selection?.open && selected), removingIds, openDetails, closeDetails, markDeleted };
}
