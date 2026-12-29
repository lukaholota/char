import { useLiveActorEmotes } from "@/lib/components/game/live-actor-emotes";
import { findEmote } from "@/rules/world3d/emotes";
import type { WorldContext, WorldExtension } from "./world-extension";

/// Свою емоцію гравець бачить тим самим шляхом, що й решта столу.
export function openEmoteWatch({ crew, wake }: Pick<WorldContext, "crew" | "wake">): WorldExtension {
  const off = useLiveActorEmotes.subscribe(({ last }) => {
    if (!last) return;
    crew.act(last.key, findEmote(last.emote)!.act, null);
    wake();
  });
  return { dispose: off };
}
