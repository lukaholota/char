"use client";

import { useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { listScenesOfOtherCampaignsAction } from "@/lib/actions/game-sessions";
import type { CampaignWithScenes } from "@/server/db/game-campaign-copy";

type Campaigns = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; campaigns: CampaignWithScenes[] };

export function CampaignScenePicker({ sessionId, isBusy, onBack, onPick }: { sessionId: number; isBusy: boolean; onBack: () => void; onPick: (sceneId: number) => void }) {
  const [state, setState] = useState<Campaigns>({ status: "loading" });
  useEffect(() => {
    let isStale = false;
    listScenesOfOtherCampaignsAction(sessionId)
      .then((result) => !isStale && setState(result.ok ? { status: "ready", campaigns: result.value } : { status: "error", message: result.error }))
      .catch(() => !isStale && setState({ status: "error", message: "Не вдалося завантажити сцени — спробуйте ще раз" }));
    return () => void (isStale = true);
  }, [sessionId]);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-1 pr-10">
        <Button type="button" variant="ghost" onClick={onBack} disabled={isBusy} className="h-11 gap-1 px-2 text-slate-300">
          <ChevronLeft className="h-4 w-4" aria-hidden />
          Назад
        </Button>
        <h3 className="font-rpg-display text-lg text-slate-100">Сцена з іншої кампанії</h3>
      </div>
      <p role="status" className="text-sm text-slate-300">{isBusy ? "Копіюємо сцену…" : "Скопіюється все, крім персонажів гравців."}</p>
      {state.status === "loading" ? <p className="text-sm text-slate-400">Завантажуємо сцени…</p> : null}
      {state.status === "error" ? <p role="alert" className="text-sm text-rose-200">{state.message}</p> : null}
      {state.status === "ready" && state.campaigns.length === 0 ? <p className="text-sm text-slate-300">В інших ваших кампаніях ще немає сцен.</p> : null}
      {state.status === "ready" ? state.campaigns.map((campaign) => (
        <section key={campaign.id} aria-label={campaign.name} className="space-y-2">
          <h4 className="break-words text-sm font-semibold text-slate-200">{campaign.name}</h4>
          <ul className="grid gap-2 sm:grid-cols-2">
            {campaign.scenes.map((scene) => (
              <li key={scene.id}>
                <Button type="button" variant="outline" onClick={() => onPick(scene.id)} disabled={isBusy} className="h-auto min-h-12 w-full justify-start whitespace-normal break-words px-3 py-2 text-left text-base">
                  {scene.name}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )) : null}
    </div>
  );
}
