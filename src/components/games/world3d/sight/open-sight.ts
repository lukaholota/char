import { Vector3 } from "three";
import { findActorBody, findEyePoint } from "@/rules/world3d/actor-body";
import { EMPTY_RUNTIME, findLitSettings, type WorldDocument, type WorldRuntime } from "@/rules/world3d/nodes";
import { projectWorldForPlayer } from "@/rules/world3d/projection";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import { findSkyLighting, type WorldLamp } from "@/rules/world3d/sight/light";
import { buildWorldSight, findCarriedLamp, type SightEye, type WorldSightView } from "@/rules/world3d/sight/sight";
import type { WorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";
import { isInMurk, listSightWalls } from "@/rules/world3d/zone-space";
import type { ZoneView } from "@/rules/world3d/zones";
import { toVec3Mm, type CrewActor } from "../actors/actor-crew";
import type { WorldContext, WorldExtension } from "../session/world-extension";
import { buildBlockerGeometry } from "./blockers";
import { BlockerScene, EyeMap } from "./eye-map";
import { SeenKeeper } from "./seen-keeper";
import { SeenMap } from "./seen-map";
import { BLIND, listShiningLayers, MAX_EYES, SightVeil, type ShiningLamp } from "./sight-veil";
import { findActorShowing, findSightViewer, keepSameNodes, type SightViewer } from "./viewer";

const FADE_SECONDS = 0.18;
const LOOK_SECONDS = 0.1;
const SCAN_STEP_METERS = 0.5;
const SKY_SHARE = { bright: 1, dim: 0.5, dark: 0 };
const PRESETS = { high: { map: 512, taps: 8 }, light: { map: 256, taps: 3 } };

type Shown = { document: WorldDocument; runtime: WorldRuntime };

export const openSight = (context: WorldContext): WorldExtension => new Sight(context);

/// Туман війни: на відеокарті малює те, що бачать очі, а учасників ховає за тими самими правилами, що й сервер.
class Sight implements WorldExtension {
  private readonly veil: SightVeil;
  private readonly blockers = new BlockerScene();
  private readonly maps: EyeMap[] = [];
  private world: Shown = { document: { settings: { hour: 12 } as WorldDocument["settings"], nodes: [] }, runtime: EMPTY_RUNTIME };
  private shown: Shown = this.world;
  private shining: { shown: Shown; lamps: readonly ShiningLamp[] } = { shown: this.world, lamps: [] };
  private geometry = "";
  private zones: readonly ZoneView[] = [];
  private murk: { key: string; zones: readonly ZoneView[] } = { key: "", zones: [] };
  private seen: { key: string; map: SeenMap; keeper: SeenKeeper } | null = null;
  private blockedSpace: WorldSpace | null = null;
  private projectedSpace: WorldSpace | null = null;
  private sight: WorldSightView | null = null;
  private hiddenKeys: ReadonlySet<string> = new Set();
  private scannedFrom: Vector3[] = [];
  private lookIn = 0;

  constructor(private readonly context: WorldContext) {
    this.veil = new SightVeil(context.stage.shared, PRESETS[context.quality].taps);
    context.stage.scene.add(this.veil.depth.mesh, this.veil.mesh);
  }

  showWorld(snapshot: WorldSnapshot, document: WorldDocument) {
    this.world = { document, runtime: snapshot.runtime };
    this.geometry = snapshot.geometryKey;
    this.zones = listSightWalls(snapshot.zones);
    this.seen?.keeper.resume();
    if (!this.projectedSpace) this.shown = this.world;
    this.lookIn = 0;
  }

  showPeople() {
    this.lookIn = 0;
  }

  update(seconds: number): boolean {
    const { navigator, crew, readView } = this.context;
    const viewer = findSightViewer(readView(), navigator.mode === "eyes" ? crew.hiddenKey : null);
    this.project(viewer);
    const eyes = viewer?.eyeKeys.flatMap((key) => crew.find(key) ?? []) ?? [];
    const isFogged = eyes.length > 0 && this.shown.document.settings.sight === "heroes";
    if (viewer && isFogged) this.look(viewer, eyes, seconds);
    this.hideActors(viewer, isFogged, seconds);
    return this.fade(isFogged ? 1 : 0, seconds) || (isFogged && !!this.seen?.map.isScanning);
  }

  dispose() {
    this.context.stage.cutaway.veil = null;
    this.veil.mesh.removeFromParent();
    this.veil.depth.mesh.removeFromParent();
    [this.veil, this.blockers, ...this.maps, this.seen?.keeper, this.seen?.map].forEach((part) => part?.dispose());
  }

  /// «Очима героя» для майстра — той самий світ, що в гравця: без таємних дверей, льохів і позначок.
  private project(viewer: SightViewer | null) {
    const { stage } = this.context;
    if (!viewer?.isMasterLooking) {
      if (this.projectedSpace === stage.space && this.shown !== this.world) stage.show(this.world.document, this.world.runtime);
      this.projectedSpace = null;
      this.shown = this.world;
      return;
    }
    if (this.projectedSpace === stage.space) return;
    const { document, runtime } = projectWorldForPlayer(this.world.document, this.world.runtime);
    this.shown = { document: keepSameNodes(document, this.world.document), runtime };
    const [shown, whole] = [this.shown.document, this.world.document];
    const isSame = shown.settings.underlay === whole.settings.underlay && shown.nodes.length === whole.nodes.length && shown.nodes.every((node, index) => node === whole.nodes[index]);
    if (!isSame) stage.show(this.shown.document, runtime);
    this.projectedSpace = stage.space;
  }

  private look(viewer: SightViewer, actors: readonly CrewActor[], seconds: number) {
    const { stage } = this.context;
    if (this.hasNewMurk(viewer) || this.blockedSpace !== stage.space) {
      this.blockedSpace = stage.space;
      this.blockers.show(buildBlockerGeometry(this.shown.document.nodes, this.shown.runtime, stage.world.ground, stage.space.findThingRise, this.murk.zones.map(({ volume }) => volume)));
      this.scannedFrom = [];
      this.lookIn = 0;
    }
    /// shortcut: загін із понад трьох очей показує перші три; більше потребує атласу карт замість окремих кубів.
    const placed = actors.slice(0, MAX_EYES).map((actor) => ({ actor, eye: this.buildEye(actor) }));
    const views = placed.map(({ actor, eye }, index) => {
      const map = this.findMap(index);
      const point = findEyePoint(eye.at, eye.body, eye.isProne);
      const at = toMeters(point);
      map.draw(stage.renderer, this.blockers, at, at.y - eye.at[1] / 1000);
      return { at, feet: actor.spot.y, darkvision: eye.isBlinded || isInMurk(this.murk.zones, point) ? BLIND : (eye.darkvisionFeet * 304.8) / 1000, map: map.target.texture };
    });
    const carried = this.listCarried();
    this.veil.setEyes(views);
    this.veil.setLight(SKY_SHARE[findSkyLighting(findLitSettings(this.shown.document.settings, this.shown.runtime))], carried.map(({ at, dimMm }) => ({ at: toMeters(at), reach: dimMm / 1000 })));
    if (this.shining.shown !== this.shown) this.shining = { shown: this.shown, lamps: listShiningLayers(this.shown.document, this.shown.runtime) };
    this.veil.setShining(this.shining.lamps, views[0].at);
    if ((this.lookIn -= seconds) <= 0) {
      this.lookIn = LOOK_SECONDS;
      this.sight = buildWorldSight({ space: stage.space, ...this.shown, eyes: placed.map(({ eye }) => eye), carried, zones: this.murk.zones });
    }
    this.scan(viewer, views.map(({ at }) => at));
  }

  /// Прихованої зони гравець не бачить, тож і майстрові його очима вона не заважає.
  private hasNewMurk({ isMasterLooking, eyeKeys }: SightViewer): boolean {
    const zones = this.zones.filter(({ isHidden, ownerKey }) => !isHidden || !isMasterLooking || eyeKeys.includes(ownerKey ?? ""));
    const key = JSON.stringify(zones.map(({ spell, volume }) => [spell, volume]));
    if (key === this.murk.key) return false;
    this.murk = { key, zones };
    return true;
  }

  private scan(viewer: SightViewer, eyes: Vector3[]) {
    const { stage, world, wake } = this.context;
    const volume = stage.volume!;
    const key = `${viewer.key}:${this.geometry}`;
    if (this.seen?.key !== key || !this.seen.map.isFor(volume.min, volume.size)) {
      this.seen?.keeper.dispose();
      this.seen?.map.dispose();
      const map = new SeenMap(volume.min.clone(), volume.size.clone());
      this.seen = { key, map, keeper: new SeenKeeper({ world, viewer, geometry: this.geometry, map, wake }) };
      this.scannedFrom = [];
      this.veil.setSeen(this.seen.map.texture);
    }
    const { map, keeper } = this.seen;
    const hasMoved = this.scannedFrom.length !== eyes.length || eyes.some((eye, index) => eye.distanceTo(this.scannedFrom[index]) > SCAN_STEP_METERS);
    if (!map.isScanning && hasMoved) {
      this.scannedFrom = eyes;
      map.startScan(eyes);
    }
    if (map.isScanning && this.sight && map.scan(stage.space, this.sight)) keeper.noteNews();
  }

  private hideActors(viewer: SightViewer | null, isFogged: boolean, seconds: number) {
    const { stage, crew, readView } = this.context;
    if (!viewer || !(isFogged || viewer.isMasterLooking)) {
      this.hiddenKeys = new Set();
      stage.cutaway.veil = null;
      return;
    }
    if (!isFogged) this.lookIn = this.lookIn <= 0 ? LOOK_SECONDS : this.lookIn - seconds;
    if (this.lookIn !== LOOK_SECONDS && stage.cutaway.veil) return;
    const view = readView();
    const isHidden = (actor: CrewActor) => {
      const showing = findActorShowing(view, viewer, actor.key);
      return showing === "never" || (showing === "bySight" && isFogged && !this.sight?.isBodySeen({ at: toVec3Mm(actor.spot), body: findActorBody(actor.view.size) }));
    };
    this.hiddenKeys = new Set(crew.list().filter(isHidden).map(({ key }) => key));
    stage.cutaway.veil ??= ([x, , z]) => this.hiddenKeys.size > 0 && crew.list().some(({ key, spot }) => this.hiddenKeys.has(key) && Math.abs(spot.x * 1000 - x) < 1 && Math.abs(spot.z * 1000 - z) < 1);
  }

  private fade(goal: number, seconds: number): boolean {
    const { power } = this.veil;
    if (power === goal) return false;
    this.veil.setPower(goal > power ? Math.min(goal, power + seconds / FADE_SECONDS) : Math.max(goal, power - seconds / FADE_SECONDS));
    return true;
  }

  private buildEye({ key, spot, view }: CrewActor): SightEye {
    const member = this.context.readView().members.find(({ heroId }) => `hero:${heroId}` === key);
    return { at: toVec3Mm(spot), body: findActorBody(view.size), darkvisionFeet: member?.darkvisionFeet ?? 0, isBlinded: member?.conditions.conditions.includes("blinded"), isProne: member?.conditions.conditions.includes("prone") };
  }

  private listCarried(): WorldLamp[] {
    const { crew, readView } = this.context;
    const { members, creatures } = readView();
    const holders = [...members.map(({ heroId, light }) => ({ key: `hero:${heroId}`, light })), ...creatures.map(({ id, light }) => ({ key: `creature:${id}`, light }))];
    return holders.flatMap(({ key, light }) => {
      const actor = light.brightFeet + light.dimFeet > 0 ? crew.find(key) : null;
      return actor ? [findCarriedLamp({ at: toVec3Mm(actor.spot), body: findActorBody(actor.view.size) }, light)] : [];
    });
  }

  private findMap(index: number): EyeMap {
    return (this.maps[index] ??= new EyeMap(PRESETS[this.context.quality].map));
  }
}

const toMeters = ([x, y, z]: Vec3Mm) => new Vector3(x / 1000, y / 1000, z / 1000);
