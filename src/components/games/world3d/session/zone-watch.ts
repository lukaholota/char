import { publishSpellCast } from "@/lib/components/game/open-room-roll";
import { isZoneOrderLate, noteStandingZones, registerZoneForms, settleZone, trackZone, useZoneOrderStore, type QueuedZone, type ZoneForm } from "@/lib/components/game/zone-orders";
import { isConcentrationSaved, readOfflineQueue, subscribeToOfflineQueue } from "@/lib/offline/queue";
import { toEntitySlug } from "@/lib/slug-utils";
import type { AreaShape } from "@/rules/game-areas";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import { findGrownSize, findSpatialProfile } from "@/rules/world3d/spells/spatial-profile";
import { isSpellChoice } from "@/rules/world3d/spells/spell-choices";
import { findWall } from "@/rules/world3d/spells/wall-forms";
import { findZoneRule } from "@/rules/world3d/spells/zone-rules";
import { listZoneReminders, type ZoneMomentScene, type ZoneReminder } from "@/rules/world3d/zone-reminders";
import { HotSide } from "../hot-side";
import type { WorldContext, WorldExtension } from "./world-extension";
import { toRef } from "./world-hands";
import { TABLE_BUSY, ZONE_UNSENT, ZONE_WAITS } from "./world-hud-store";

const REMINDERS_LIMIT = 4;
/// Знімок має прийти вже після кінця зони, а годинники столу й сервера трохи розходяться.
const END_SLACK_MS = 500;
const STANDING_OPACITY = 0.16;
const LONGEST_TIMER_MS = 2 ** 31 - 1;
const AREA_SHAPES: Record<string, AreaShape> = { sphere: "circle", cylinder: "circle", cube: "square", cone: "cone", line: "line" };

/// Веде зони закляття: ставить замовлені з листа й статблока, нагадує про ті, крізь які пройшли, і вчасно просить свіжий знімок.
export function openZoneWatch({ sync, hud, stage, world, findOwnKey, readView }: WorldContext): WorldExtension {
  let before: ZoneMomentScene | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const sent = new Set<string>();
  const unanswered = new Set<string>();
  const hotSides = new Map<number, HotSide>();

  const findRuleset = (actorKey: string | null) => sync.snapshot.actors.find(({ key }) => key === actorKey)?.ability?.ruleset ?? "RULES_2014";

  const findForm = (engName: string, slotLevel: number): ZoneForm | null => {
    return buildZoneForm(findRuleset(findOwnKey() ?? hud.getState().selectedKey), toEntitySlug(engName), slotLevel);
  };

  const findPersId = (actorKey: string) => readView().members.find(({ heroId }) => `hero:${heroId}` === actorKey)?.persId ?? undefined;

  /// Чи прихована зона, вирішує сервер, тож запис чекає, доки вона зʼявиться у знімку: прихована в журнал не йде.
  /// Зона, що вже стоїть, доводить прийняту команду й тоді, коли відповідь загубилась.
  const settleStanding = () => {
    for (const order of useZoneOrderStore.getState().queue) {
      const { sceneId, commandId, actorKey, entry, known } = order;
      if (sceneId !== world.sceneId || !known || unanswered.has(commandId)) continue;
      const zone = sync.snapshot.zones.find(({ id, spell, ownerKey }) => spell === order.spell && ownerKey === actorKey && !known.includes(id));
      if (zone && !zone.isHidden && entry) publishSpellCast({ ...entry, slotLabel: null, persId: findPersId(actorKey) });
      if (zone || (order.isPlaced && isZoneOrderLate(order))) settleZone(commandId);
    }
  };

  const place = async (queued: QueuedZone) => {
    const order = { ...queued, known: queued.known ?? sync.snapshot.zones.map(({ id }) => id) };
    const { actorKey, spell, volume, rollKey, entry, commandId } = order;
    /// Давнє закляття героя 2024 має варіанти, яких нова редакція не знає: зона стає без варіанта.
    const choice = order.choice && isSpellChoice(findRuleset(actorKey), spell, order.choice) ? order.choice : undefined;
    unanswered.add(commandId);
    trackZone(commandId, { known: order.known });
    hud.setState({ isBusy: true, problem: null });
    const reply = await sync.order({ kind: "zone-cast", actor: toRef(actorKey), spell, volume, rollKey, ...(choice ? { choice } : {}) }, commandId);
    unanswered.delete(commandId);
    if (reply?.ok && entry) trackZone(commandId, { isPlaced: true });
    else if (reply) settleZone(commandId);
    settleStanding();
    hud.setState({ isBusy: false, ...(!reply ? { problem: sync.isTableBusy ? TABLE_BUSY : ZONE_UNSENT, retry: () => void place(order) } : reply.ok ? {} : { problem: reply.message }) });
    void sync.refresh();
  };
  const isCastSaved = ({ actorKey }: QueuedZone) => {
    const persId = findPersId(actorKey);
    return !persId || isConcentrationSaved(persId);
  };
  /// Лист, що дописав би те саме чаклування після зони, стер би її: спершу запис концентрації, тоді зона.
  /// Замовлення без відповіді повторює лише кнопка або новий вхід у світ: інакше зламаний стіл слухав би його без кінця.
  const placeOrdered = () => {
    for (const order of useZoneOrderStore.getState().queue) {
      if (order.sceneId !== world.sceneId || order.isPlaced || sent.has(order.commandId)) continue;
      const isLate = isZoneOrderLate(order);
      if (!isLate && !isCastSaved(order)) {
        if (readOfflineQueue().length > 0) hud.setState({ problem: ZONE_WAITS });
        continue;
      }
      sent.add(order.commandId);
      if (!isLate) void place(order);
      else {
        settleZone(order.commandId);
        hud.setState({ problem: "Зона закляття не встигла стати на поле: минуло понад 10 хвилин" });
      }
    }
  };

  const showHotSides = ({ zones }: WorldSnapshot) => {
    const burning = zones.filter(({ volume }) => volume.side !== undefined);
    for (const [id, drawn] of hotSides) if (!burning.some((zone) => zone.id === id) && hotSides.delete(id)) drawn.dispose();
    for (const { id, volume, ruleset, spell } of burning) {
      const drawn = hotSides.get(id) ?? new HotSide(STANDING_OPACITY);
      hotSides.set(id, drawn);
      drawn.show(volume, stage.space, findZoneRule(ruleset, spell)?.on.end ?? 0);
      stage.scene.add(drawn.root);
    }
  };

  const releases = [registerZoneForms(findForm), useZoneOrderStore.subscribe(placeOrdered), subscribeToOfflineQueue(placeOrdered)];
  return {
    showWorld: (snapshot) => {
      settleStanding();
      placeOrdered();
      showHotSides(snapshot);
      const after = readMoments(snapshot);
      const fresh = before ? listZoneReminders(before, after, stage.space) : [];
      const kept = before?.turnKey === after.turnKey ? hud.getState().reminders.filter(({ zoneId }) => after.zones.some(({ id }) => id === zoneId)) : [];
      before = after;
      hud.setState({ zones: snapshot.zones, reminders: addReminders(kept, fresh) });
      noteStandingZones(snapshot.zones.map(({ spell }) => spell));
      clearTimeout(timer);
      const endsInMs = findNextEndMs(snapshot);
      if (endsInMs !== null) timer = setTimeout(() => void sync.refresh(), Math.min(endsInMs + END_SLACK_MS, LONGEST_TIMER_MS));
    },
    dispose: () => {
      clearTimeout(timer);
      hotSides.forEach((drawn) => drawn.dispose());
      releases.forEach((release) => release());
      noteStandingZones([]);
    },
  };
}

function buildZoneForm(ruleset: ZoneForm["ruleset"], spell: string, slotLevel: number): ZoneForm | null {
  if (!findZoneRule(ruleset, spell)) return null;
  const wall = findWall(ruleset, spell);
  if (wall) return { ruleset, shape: "line", sizeFeet: wall.forms[0].sizeFeet };
  const shape = findSpatialProfile(ruleset, spell)?.shape;
  return shape ? { ruleset, shape: AREA_SHAPES[shape.shape], sizeFeet: findGrownSize(spell, shape.sizeFeet, slotLevel) } : null;
}

const readMoments = ({ zones, actors, turn }: WorldSnapshot): ZoneMomentScene => ({ zones, actors, turnKey: turn?.key ?? null });

function findNextEndMs({ zones }: WorldSnapshot): number | null {
  const ends = zones.flatMap(({ remains }) => (remains && "ms" in remains ? [remains.ms] : []));
  return ends.length ? Math.min(...ends) : null;
}

/// Одне нагадування на учасника й зону: «увійшов» і «почав хід» кидають ту саму шкоду.
function addReminders(kept: readonly ZoneReminder[], fresh: readonly ZoneReminder[]): readonly ZoneReminder[] {
  return [...new Map([...kept, ...fresh].map((reminder) => [`${reminder.zoneId}:${reminder.actorKey}`, reminder])).values()].slice(-REMINDERS_LIMIT);
}
