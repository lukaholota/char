import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { canAct } from "@/rules/world3d/turn";
import type { CrewActor } from "../actors/actor-crew";

export const HELPLESS = "Зараз не може діяти";

type Actor = Pick<CrewActor, "person"> & { view: Pick<CrewActor["view"], "canMove"> };
const isMaster = () => useGameSessionLiveStore.getState().view?.myRole === "GM";

/// Ті самі умови, що в refuseDown і refuseIdle на сервері: тіло без свідомості переносить лише майстер.
export const canLead = ({ view, person }: Actor) => view.canMove && (isMaster() || !person.isDown);
export const canUseHands = (actor: Actor) => canLead(actor) && (isMaster() || canAct(actor.person.conditions));
