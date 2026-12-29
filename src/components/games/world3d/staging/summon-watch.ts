import { toast } from "sonner";
import { cancelSummonCast, holdSummonCast, useSummonCastStore } from "@/lib/components/game/summon-cast";
import type { WorldContext, WorldExtension } from "../session/world-extension";
import { showOwnCard } from "./leap-watch";

/// Прикликання з листа відкриває картку свого героя з вибором істоти й місця; вихід зі світу без істоти повертає слот.
export function openSummonWatch(context: Pick<WorldContext, "hud" | "crew" | "readView" | "findOwnKey" | "wake">): WorldExtension {
  const off = useSummonCastStore.subscribe(({ cast }, before) => {
    if (!cast || before.cast) return;
    const own = context.findOwnKey();
    if (own) return showOwnCard(context, own);
    holdSummonCast().keep();
    cancelSummonCast();
    toast.info("Вашого героя ще немає у світі", { description: context.readView().myRole === "GM" ? "Закляття спрацювало, а істоту можна додати із «Загону»." : "Закляття спрацювало, а істоту поставить майстер." });
  });
  return { dispose: () => { off(); cancelSummonCast(); } };
}
