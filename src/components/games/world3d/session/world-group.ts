import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findGroupPlaces, type StandingPlace } from "@/rules/world3d/movement/place";
import { GROUP_LIMIT } from "@/rules/world3d/path";
import { findDistanceMm, type Vec3Mm } from "@/rules/world3d/units";
import { listSolidZones } from "@/rules/world3d/zone-space";
import type { ActorCrew, CrewActor } from "../actors/actor-crew";
import { GroupGhosts } from "../group-ghosts";
import type { WorldStage } from "../world-stage";
import { canLead } from "./can-lead";
import { isSceneFighting } from "./scene-fight";
import type { WorldHudStore } from "./world-hud-store";
import { SAME_PLACE_MM } from "./world-route";
import type { WorldSync } from "./world-sync";

type Kit = { stage: WorldStage; crew: ActorCrew; sync: WorldSync; hud: WorldHudStore };

const IN_COMBAT = "Загін ходить разом лише поза боєм";
const NEARBY_MM = 9000;

/// Кілька учасників, яких ведуть разом: хто йде, куди й де кожен стане. Місця рахує те саме правило, що й на сервері.
export class WorldGroup {
  private readonly ghosts = new GroupGhosts();
  private keys: string[] = [];
  private places: ReadonlyMap<string, StandingPlace> = new Map();
  private crampedNote: string | null = null;
  goal: Vec3Mm | null = null;

  constructor(private readonly kit: Kit) {
    kit.stage.scene.add(this.ghosts.root);
  }

  isActive = () => this.keys.length > 0;
  isAt = (at: Vec3Mm) => this.goal !== null && findDistanceMm(this.goal, at) < SAME_PLACE_MM;
  listKeys = () => this.keys;
  canGo = () => this.goal !== null && this.keys.length > 1 && this.keys.every((key) => this.places.has(key));

  /// Від героя починають усім загоном: зайвого зняти простіше, ніж збирати по одному.
  start(key: string): boolean {
    if (this.refuseHelpless(key)) return false;
    const first = this.kit.crew.find(key);
    const mates = first ? this.kit.crew.list().filter((actor) => isMate(first, actor)).map((actor) => actor.key).sort((a, b) => Number(isHero(b)) - Number(isHero(a))) : [];
    return this.take([key, ...mates].slice(0, GROUP_LIMIT));
  }

  toggle(key: string, seedKey: string | null = null): boolean {
    const { crew, hud } = this.kit;
    const actor = crew.find(key);
    if (!actor) return false;
    if (!actor.view.canMove) {
      hud.setState({ problem: `«${actor.person.name}» ходить не з вашої руки` });
      return false;
    }
    if (this.refuseHelpless(key)) return false;
    if (this.keys.includes(key)) return this.take(this.keys.filter((other) => other !== key));
    const seed = !this.isActive() && seedKey && seedKey !== key && crew.find(seedKey)?.view.canMove ? [seedKey] : this.keys;
    if (seed.length >= GROUP_LIMIT) {
      hud.setState({ problem: `У загоні не більше ${GROUP_LIMIT}` });
      return false;
    }
    return this.take([...seed, key]);
  }

  preview(goal: Vec3Mm) {
    this.goal = goal;
    this.paint();
  }

  dropGoal() {
    this.goal = null;
    this.paint();
  }

  clear() {
    if (!this.isActive()) return;
    this.keys = [];
    this.goal = null;
    this.paint();
  }

  refresh() {
    if (!this.isActive()) return;
    const isFighting = isSceneFighting();
    this.keys = isFighting ? [] : this.keys.filter((key) => { const actor = this.kit.crew.find(key); return actor !== null && canLead(actor); });
    if (!this.isActive()) this.goal = null;
    const { problem } = this.kit.hud.getState();
    this.paint(problem === this.crampedNote ? null : problem);
    if (isFighting && useGameSessionLiveStore.getState().view?.myRole !== "GM") this.kit.hud.setState({ problem: IN_COMBAT });
  }

  dispose() {
    this.ghosts.dispose();
  }

  private refuseHelpless(key: string): boolean {
    const actor = this.kit.crew.find(key);
    if (!actor || canLead(actor)) return false;
    this.kit.hud.setState({ problem: `${actor.person.name} зараз не може діяти` });
    return true;
  }

  private take(keys: string[]): boolean {
    if (isSceneFighting()) {
      this.kit.hud.setState({ problem: IN_COMBAT });
      return false;
    }
    this.keys = keys;
    if (!keys.length) this.goal = null;
    this.paint();
    return true;
  }

  /// note — чужа відмова, яку оновлення світу не має стерти.
  private paint(note: string | null = null) {
    const { crew, hud, stage, sync } = this.kit;
    const members = this.keys.flatMap((key) => crew.find(key) ?? []);
    const outsiders = crew.list().filter(({ key }) => !this.keys.includes(key)).map((actor) => ({ at: actor.view.at, body: findBody(actor), isHostile: true }));
    this.places = this.goal ? findGroupPlaces(stage.space, this.goal, members.map((actor) => ({ key: actor.key, from: actor.view.at, body: findBody(actor) })), [...outsiders, ...listSolidZones(sync.snapshot.zones)]) : new Map();
    this.ghosts.show(members.map((actor) => ({ at: actor.view.at, body: findBody(actor) })), members.flatMap((actor) => {
      const place = this.places.get(actor.key);
      return place ? [{ at: place.at, body: findBody(actor) }] : [];
    }));
    const homeless = this.goal ? members.filter(({ key }) => !this.places.has(key)).map(({ person }) => person.name) : [];
    this.crampedNote = homeless.length ? `Тут не стане місця для всіх: ${homeless.join(", ")}` : null;
    hud.setState({
      group: members.length ? { members: members.map(({ key, person: { name, persId, creatureId } }) => ({ key, name, persId, creatureId })), others: this.listOthers(), hasGoal: this.goal !== null, canGo: this.canGo() } : null,
      problem: this.crampedNote ?? note,
    });
  }

  /// Свої, яких ще можна взяти: на телефоні зняти й повернути в картці легше, ніж влучати у фігурку.
  private listOthers() {
    const isFoe = this.kit.crew.find(this.keys[0])?.view.isFoe ?? false;
    return this.kit.crew.list().filter((actor) => canLead(actor) && actor.view.isFoe === isFoe && !this.keys.includes(actor.key)).map(({ key, person }) => ({ key, name: person.name }));
  }
}

const isHero = (key: string) => key.startsWith("hero:");

/// Разом ходить одна сторона: герої звідусіль, решта — лише ті, хто стоїть поруч із першим.
const isMate = (first: CrewActor, other: CrewActor) =>
  other.key !== first.key && canLead(other) && other.view.isFoe === first.view.isFoe
  && ((isHero(first.key) && isHero(other.key)) || findDistanceMm(first.view.at, other.view.at) <= NEARBY_MM);

const findBody = (actor: CrewActor) => findActorBody(actor.view.size);
