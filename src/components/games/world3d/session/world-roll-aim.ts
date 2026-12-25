import { confirmBlessing, pickMapTarget, unpickMapTarget, useMapTargetingStore, type MapTargeting } from "@/lib/components/game/map-targeting";
import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import type { ActorCrew } from "../actors/actor-crew";
import { findRollerKey, listTargetKeys } from "../staging/target-cycle";
import type { WorldHudStore } from "./world-hud-store";
import { findSpotMm, type WorldNavigator } from "./world-navigator";
import type { Picked } from "./world-picker";

type Kit = { crew: ActorCrew; navigator: WorldNavigator; hud: WorldHudStore; host: HTMLElement; findOwnKey(): string | null };

export const isTargeting = () => useMapTargetingStore.getState().targeting !== null;

/// Кидок чекає на ціль: дотик, Tab, пробіл і Enter обирають, у кого він летить.
export class WorldRollAim {
  constructor(private readonly kit: Kit) {}

  pick(key: string) {
    const target = this.kit.crew.find(key)?.person.target;
    const targeting = useMapTargetingStore.getState().targeting;
    if (!target || !targeting || ("isHeal" in targeting && targeting.isHeal && !("persId" in target))) return;
    const isFull = targeting.picks.length >= targeting.maxPicks;
    if (isFull && targeting.maxPicks === 1) unpickMapTarget(targeting.picks[0]);
    pickMapTarget(target);
  }

  /// На малому екрані фігури збігаються: дотик в атаці — у ворога, а в себе лише тоді, коли під пальцем нікого іншого.
  sortUnder(under: Picked[]): Picked[] {
    const { targeting } = useMapTargetingStore.getState();
    const actors = under.filter((picked) => picked.kind === "actor");
    if (!targeting || !("roll" in targeting) || targeting.isHeal) return actors;
    const rollerKey = findRollerKey(targeting.roll, this.kit.findOwnKey());
    const isRoller = ({ key }: { key: string }) => Number(key === rollerKey);
    return actors.toSorted((left, right) => isRoller(left) - isRoller(right) || left.gapPx - right.gapPx || left.share - right.share);
  }

  /// Tab перебирає цілі по одній, а за останньою віддає фокус кнопкам панелі.
  focus(step: number): boolean {
    const { crew, host, hud, navigator, findOwnKey } = this.kit;
    const { targeting } = useMapTargetingStore.getState();
    if (!targeting || (document.activeElement !== host && document.activeElement !== document.body)) return false;
    const roller = crew.find("roll" in targeting ? findRollerKey(targeting.roll, findOwnKey()) : findOwnKey());
    const keys = listTargetKeys(crew.list(), roller, !("roll" in targeting) || targeting.isHeal);
    const at = keys.indexOf(hud.getState().focusKey ?? "");
    const actor = crew.find(keys[at < 0 && step < 0 ? keys.length - 1 : at + step] ?? null);
    hud.setState({ focusKey: actor?.key ?? null });
    crew.mark({ hoveredKey: actor?.key ?? null });
    if (!actor) return false;
    navigator.attend(actor.key, findSpotMm(actor));
    if ("roll" in targeting && targeting.maxPicks === 1) this.pick(actor.key);
    return true;
  }

  pickFocused(): boolean {
    const { focusKey } = this.kit.hud.getState();
    if (!focusKey || !useMapTargetingStore.getState().targeting) return false;
    this.pick(focusKey);
    return true;
  }

  /// Коли всі цілі кидка обрано, Enter належить кнопці «Кинути» на панелі.
  confirm(targeting: MapTargeting): boolean {
    const { view } = useGameSessionLiveStore.getState();
    if ("roll" in targeting) return targeting.picks.length < targeting.maxPicks && this.pickFocused();
    if (targeting.picks.length && view) void confirmBlessing(view);
    return true;
  }
}
