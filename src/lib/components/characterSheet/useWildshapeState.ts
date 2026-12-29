"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { useLatestMutation } from "@/hooks/useLatestMutation";
import { DROPPED_ACTION_TOAST_ID, isOfflineActionError } from "@/lib/offline/action-guard";
import type { ActiveBeastForm, AttachedForm, WildshapeStanding } from "@/server/db/wildshape";
import type { WildshapeUses } from "@/server/db/wildshape-uses";
import { loadWildshapeForms } from "@/server/db/wildshape-actions";

/// Стан Дикої форми завантажується один раз на лист, а не окремо картці й окремо другому шару:
/// картка на слайді Спорядження й підміна `pers` у каруселі мусять бачити ту саму активну форму,
/// інакше лист показуватиме звіра, якого вже скинули.

export type WildshapeState = {
  forms: AttachedForm[];
  standing: WildshapeStanding | null;
  active: ActiveBeastForm | null;
  uses: WildshapeUses | null;
  isLoaded: boolean;
  isPending: boolean;
  reload: () => void;
  /// Оптимістичний залишок пулу: кнопка лічильника малює нове число до відповіді сервера, а на
  /// невдачі повертає старе тим самим викликом.
  applyUsesRemaining: (remaining: number) => void;
};

export function useWildshapeState(persId: number): WildshapeState {
  const [forms, setForms] = useState<AttachedForm[]>([]);
  const [standing, setStanding] = useState<WildshapeStanding | null>(null);
  const [active, setActive] = useState<ActiveBeastForm | null>(null);
  const [uses, setUses] = useState<WildshapeUses | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isPending, startTransition] = useTransition();
  const hasWildshape = useRef(false);
  const staleNoticeId = useRef<string | number>(undefined);
  const { startMutation, finishMutation } = useLatestMutation();

  useEffect(() => {
    let cancelled = false;
    if (!navigator.onLine) {
      setIsLoaded(true);
      return;
    }

    loadWildshapeForms(persId)
      .then((result) => {
        if (cancelled) return;
        if (result.ok) {
          setForms(result.forms);
          setStanding(result.standing);
          hasWildshape.current = result.standing?.limits != null;
          setActive(result.active);
          setUses(result.uses);
        }
        setIsLoaded(true);
      })
      .catch(() => {
        // Без мережі дія не доходить до сервера — картка Дикої форми чесно лишається порожньою.
        if (!cancelled) setIsLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [persId]);

  const hideStaleNotice = useCallback(() => {
    if (staleNoticeId.current === undefined) return;
    toast.dismiss(staleNoticeId.current);
    // sonner ховає із затримкою, тож новому повідомленню потрібен новий id.
    staleNoticeId.current = undefined;
  }, []);

  const reload = useCallback(() => {
    const version = startMutation(RELOAD);
    startTransition(async () => {
      const result = navigator.onLine ? await loadWildshapeForms(persId).catch(hideDroppedActionNotice) : null;
      if (!finishMutation(RELOAD, version)) return;
      if (!result?.ok) {
        if (hasWildshape.current) staleNoticeId.current = showStaleNotice(staleNoticeId.current, reload);
        return;
      }
      hideStaleNotice();
      setForms(result.forms);
      setStanding(result.standing);
      hasWildshape.current = result.standing?.limits != null;
      setActive(result.active);
      setUses(result.uses);
    });
  }, [persId, startMutation, finishMutation, hideStaleNotice]);

  useEffect(
    () => () => {
      startMutation(RELOAD);
      hideStaleNotice();
    },
    [persId, startMutation, hideStaleNotice]
  );

  const applyUsesRemaining = useCallback((remaining: number) => {
    setUses((current) =>
      current ? { ...current, remaining: Math.max(0, Math.min(current.max, remaining)) } : current
    );
  }, []);

  return { forms, standing, active, uses, isLoaded, isPending, reload, applyUsesRemaining };
}

const RELOAD = "reload";

function showStaleNotice(shownId: string | number | undefined, retry: () => void) {
  const id = toast.warning("Дика форма на листі не оновилася", {
    id: shownId,
    description: "Показано попередній стан. Перевірте звʼязок і повторіть.",
    duration: Infinity,
    action: {
      label: "Повторити",
      onClick: (event) => {
        event.preventDefault();
        toast.loading("Оновлюю Дику форму…", { id, description: undefined, action: undefined });
        retry();
      },
    },
  });
  return id;
}

/// Обірване перечитування перехоплювач називає невиконаною дією, а сама дія вже на сервері.
function hideDroppedActionNotice(error: unknown): null {
  if (isOfflineActionError(error)) toast.dismiss(DROPPED_ACTION_TOAST_ID);
  return null;
}
