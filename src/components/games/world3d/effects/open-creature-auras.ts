import type { CrewActor } from "../actors/actor-crew";
import { insist } from "../insist";
import type { WorldContext, WorldExtension } from "../session/world-extension";
import type { DeathAura } from "./death-aura";

type AuraHost = Pick<WorldContext, "stage" | "crew" | "quality" | "isCalm" | "wake">;

const isHaunting = ({ view, person }: CrewActor) => Boolean(view.aura) && !person.isDown;

/// Аура епічного ворога горить сама, доки він на ногах. Її код і програми приїздять лише тоді, коли такий є на полі.
export function openCreatureAuras({ stage, crew, quality, isCalm, wake }: AuraHost): WorldExtension {
  const leaving = new AbortController();
  /// null — ще збирається (або не завантажилась, і тоді не просимо щокадру).
  const auras = new Map<string, DeathAura | null>();
  const raise = async (key: string) => {
    auras.set(key, null);
    try {
      const { DeathAura } = await insist(() => import("./death-aura"), leaving.signal);
      const aura = new DeathAura(stage.shared, quality, isCalm);
      await stage.settlePart([aura.root]).catch(() => undefined);
      if (leaving.signal.aborted) return aura.dispose();
      stage.scene.add(aura.root);
      auras.set(key, aura);
      wake();
    } catch (error) {
      if (!leaving.signal.aborted) console.error("Аура істоти не завантажилась", error);
    }
  };
  const update = (seconds: number) => {
    const actors = crew.list();
    actors.forEach((actor) => { if (isHaunting(actor) && !auras.has(actor.key)) void raise(actor.key); });
    let isChanging = false;
    for (const [key, aura] of auras) {
      if (!aura) continue;
      const owner = crew.find(key);
      const isAlive = owner !== null && isHaunting(owner);
      if (owner) aura.follow(owner, actors, stage.space, seconds);
      isChanging = aura.advance(seconds, isAlive) || isChanging;
      if (isAlive || !aura.isGone) continue;
      aura.dispose();
      auras.delete(key);
    }
    return isChanging;
  };
  const dispose = () => {
    leaving.abort();
    auras.forEach((aura) => aura?.dispose());
    auras.clear();
  };
  return { update, dispose };
}
