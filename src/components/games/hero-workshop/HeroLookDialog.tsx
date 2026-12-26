"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { reloadIfOnline } from "@/lib/offline/chunk-load-error";
import type { HeroWorkshopProps } from "../world3d/workshop/HeroWorkshop";

type Props = HeroWorkshopProps & { portraitUrl: string | null; isOpen: boolean; onOpenChange: (isOpen: boolean) => void };
const loadHeroWorkshop = () => import("../world3d/workshop/HeroWorkshop").then(({ HeroWorkshop }) => HeroWorkshop);

/// Аркуш монтує це вікно одразу, тож навіть легка оболонка їде лише після відкриття.
export function HeroLookDialog({ isOpen, onOpenChange, portraitUrl, ...workshop }: Props) {
  const [shell, setShell] = useState<typeof import("./WorkshopDialog") | null>(null);
  useEffect(() => {
    if (!isOpen || shell) return;
    import("./WorkshopDialog").then(setShell, () => {
      onOpenChange(false);
      toast.error("Майстерня не завантажилася. Перевірте звʼязок і оновіть сторінку.", { action: { label: "Оновити", onClick: () => void reloadIfOnline() } });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- нова функція onOpenChange не привід просити оболонку вдруге
  }, [isOpen, shell]);
  return shell && <shell.WorkshopDialog title={workshop.name} portraitUrl={portraitUrl} loadWorkshop={loadHeroWorkshop} workshop={workshop} isOpen={isOpen} onOpenChange={onOpenChange} />;
}
