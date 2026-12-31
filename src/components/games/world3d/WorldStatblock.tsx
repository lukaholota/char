"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { useModeRouter } from "@/components/no-ai/NoAiModeProvider";
import { renameMapCreatureAction, setMapCreatureControllerAction, setMapCreatureNameHiddenAction } from "@/lib/actions/game-sessions";
import { useOwnCreatureRolls } from "@/lib/components/game/open-room-roll";
import type { HitPointChange } from "@/rules/creature-hit-points";
import type { CreatureBorderColor, CreatureTokenSize, MapCreatureView } from "@/rules/game-map-creatures";
import type { TokenConditionChange } from "@/rules/token-conditions";
import type { GameSessionView } from "@/server/db/game-sessions";
import { CreatureSheet, CreatureTokenSettings, MapCreatureStatblockDialog, type CreatureControls } from "../MapCreatureStatblockDialog";
import { Segmented, ToolPanel } from "../MapToolbar";
import { useToolPanelSlot } from "../room-tabs";
import { buildCreatureTargetControl, useRollTargetCreatureId } from "../RollTargetControls";
import { useCreatureLooks } from "../use-creature-looks";
import { useShownConditions, useTokenConditionChanges } from "../use-token-conditions";
import { toRef } from "./session/world-hands";
import type { WorldSession } from "./session/world-session";

type Props = { view: GameSessionView; creature: MapCreatureView; session: WorldSession; isWide: boolean; isAiming: boolean; onClose: () => void };

/// Той самий статблок, що й на пласкій мапі: кидки з нього йдуть від цієї істоти.
export function WorldStatblock({ view, creature: known, session, isWide, isAiming, onClose }: Props) {
  const looks = useCreatureLooks(view);
  const creature = looks.applyPendingLook(looks.applyPendingHitPoints(known));
  const controls = useCreatureControls({ view, creature, looks, session, onClose });
  const slot = useToolPanelSlot(!isWide, onClose);
  const isShown = !isWide || slot !== null;
  useOwnCreatureRolls(isShown && creature.creatureKey ? creature.id : null, view.myRole === "GM");
  if (isWide) return slot && createPortal(<StatblockPanel creature={creature} sessionId={view.id} controls={controls} isAiming={isAiming} onClose={onClose} />, slot);
  /// На телефоні картка вибраної фігурки закрила б ціль саме тоді, коли закляття летить.
  return <MapCreatureStatblockDialog creature={creature} onClose={onClose} onCast={() => session.hands.select(null)} sessionId={view.id} controls={controls} />;
}

type PanelProps = { creature: MapCreatureView; sessionId: number; controls: CreatureControls; isAiming: boolean; onClose: () => void };

/// Збоку, а не вікном: з картки кидають, поки ціль вибирають у світі.
function StatblockPanel({ creature, sessionId, controls, isAiming, onClose }: PanelProps) {
  const [tab, setTab] = useState<"sheet" | "token">("sheet");
  return (
    <ToolPanel title={creature.label} onClose={onClose} keepsOnEscape={isAiming}>
      {controls.size ? <Segmented label="Розділ" value={tab} options={[{ value: "sheet", label: "Статблок" }, { value: "token", label: "Фігурка" }]} onChange={setTab} /> : null}
      {tab === "sheet" ? <CreatureSheet creature={creature} controls={controls} /> : <CreatureTokenSettings creature={creature} sessionId={sessionId} controls={controls} />}
    </ToolPanel>
  );
}

type ControlsInput = { view: GameSessionView; creature: MapCreatureView; looks: ReturnType<typeof useCreatureLooks>; session: WorldSession; onClose: () => void };

/// Ті самі права, що й на пласкій мапі: майстер править усе, власник прикликаної істоти — її хіти й стани.
function useCreatureControls({ view, creature, looks, session, onClose }: ControlsInput): CreatureControls {
  const router = useModeRouter();
  const changeConditions = useTokenConditionChanges(view.id, view.viewedSceneId);
  const token = { kind: "creature", id: creature.id } as const;
  const conditions = useShownConditions(token, creature.conditions);
  const targetId = useRollTargetCreatureId(view.id);
  const canEdit = view.myRole === "GM" && !view.isArchived;
  const canCommand = canEdit || (!view.isArchived && creature.controllerHeroId !== null);
  const myHeroName = view.members.find((member) => member.userId === view.myUserId && member.persId !== null)?.persName ?? null;
  const heroes = view.members.flatMap((member) => (member.persId === null ? [] : [{ id: member.heroId, name: member.persName ?? member.name }]));
  const refreshAfter = async (pending: Promise<{ ok: true } | { ok: false; error: string }>) => {
    const result = await pending.catch(() => ({ ok: false as const, error: "Немає звʼязку — зміну не збережено" }));
    if (result.ok) router.refresh();
    else toast.error(result.error);
    return result.ok;
  };
  const remove = () => {
    onClose();
    void session.hands.send({ kind: "remove", actor: toRef(`creature:${creature.id}`) });
  };
  return {
    editSessionId: canEdit ? view.id : null,
    copyToScene: null,
    startsAtActions: view.viewedSceneId === view.combat?.sceneId,
    target: myHeroName ? buildCreatureTargetControl(view.id, creature.id, targetId, myHeroName) : null,
    conditions: { value: conditions, onChange: canCommand ? (change: TokenConditionChange) => void changeConditions(token, creature.conditions, change) : null },
    hitPoints: canCommand ? { value: creature.hitPoints, allowNegative: view.houseRules.deathHpThreshold != null, onChange: (change: HitPointChange) => void looks.sendHitPointChange(creature, change) } : null,
    resources: canCommand ? { sessionId: view.id, creatureId: creature.id, resources: creature.resources ?? [] } : null,
    onRemove: canEdit ? remove : null,
    controller: canEdit ? { value: creature.controllerHeroId, heroes, onChange: (heroId: number | null) => void refreshAfter(setMapCreatureControllerAction(view.id, creature.id, heroId)) } : null,
    size: canEdit ? { value: looks.findSize(creature), onChange: (size: CreatureTokenSize) => void looks.sendSize(creature.id, size) } : null,
    cutout: canEdit ? { value: creature.isCutout, onChange: (isCutout: boolean) => void looks.sendCutout(creature, isCutout) } : null,
    naming: canEdit ? { value: creature.customName, isHidden: creature.isNameHidden, onSave: (name: string) => refreshAfter(renameMapCreatureAction(view.id, creature.id, name)), onHiddenChange: (isHidden: boolean) => refreshAfter(setMapCreatureNameHiddenAction(view.id, creature.id, isHidden)) } : null,
    borderColor: canEdit ? { value: creature.borderColor, onChange: (color: CreatureBorderColor) => void looks.sendBorderColor(creature, color) } : null,
  };
}
