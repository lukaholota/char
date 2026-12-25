"use client";

import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { AssetVersion } from "@/rules/world3d/assets/asset-address";
import { changeCreatureModel } from "../../assets/library-client";
import type { WorldRef } from "../../../world-client";
import { useNewerVersion } from "./newer-version";

type CreatureProps = { world: WorldRef; creatureId: number; model: AssetVersion | null; onSaved: () => void };

/// Істота лишається на своїй версії, доки майстер не натисне.
export function CreatureModelUpdate({ world, creatureId, model, onSaved }: CreatureProps) {
  const newer = useNewerVersion(world.sessionId, model);
  const [isSaving, setSaving] = useState(false);
  if (!newer) return null;
  const update = async () => {
    setSaving(true);
    try {
      await changeCreatureModel(world, creatureId, newer.assetId);
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Не вдалося оновити модель. Спробуйте ще раз.");
    } finally {
      setSaving(false);
    }
  };
  return <Button type="button" variant="outline" disabled={isSaving} onClick={() => void update()} className="h-11 gap-2"><RefreshCw className="h-4 w-4" aria-hidden />Оновити до версії {newer.version}</Button>;
}
