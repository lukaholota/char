import type { GameSessionView } from "@/server/db/game-sessions";
import { listWorldPeople } from "../actors/people";
import type { WorldContext, WorldExtension } from "../session/world-extension";
import type { SustainedAura } from "./effect-cue";

/// Аура живе стільки, скільки триває концентрація: перелік щоразу складається з того, що кімната знає про героїв.
export function openAuras({ effects, readView }: WorldContext): WorldExtension {
  let auras: readonly SustainedAura[] = [];
  const showPeople = (view: GameSessionView) => {
    auras = [...listWorldPeople(view).values()].flatMap(({ key, lasting }) => (lasting ? [{ key, ...lasting }] : []));
    effects.sustain(auras);
  };
  showPeople(readView());
  /// Скасований кидок стирає зі сцени все, тож чинне нагадуємо щокадру: той самий перелік нічого не коштує.
  return { showPeople, update: () => { effects.sustain(auras); return false; }, dispose: () => effects.sustain([]) };
}
