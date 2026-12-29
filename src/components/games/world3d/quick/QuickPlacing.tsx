"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { RotateCw } from "lucide-react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { findBuildLabel, listBuildSpots, type LiveBuild, type PassageGoal } from "@/rules/world3d/combat/live-builds";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { GameSessionView } from "@/server/db/game-sessions";
import { ToolPanel } from "../../MapToolbar";
import type { WorldHudStore } from "../session/world-hud-store";
import type { WorldSession } from "../session/world-session";
import { LootSpot } from "../staging/loot-spot";
import { buildPassage, buildRemoval, type QuickEdit } from "./quick-edit";

type Props = { session: WorldSession; hud: WorldHudStore; edit: QuickEdit; onClose(): void };
type ListMarks = NonNullable<ConstructorParameters<typeof LootSpot>[2]>;
const PART_MARK = { radius: 550, height: 300 };
const PASSAGE_MARK = { radius: 1000, height: 300 };
const TURN = 45;

export function BuildPlacing({ build, session, hud, edit, onClose }: Props & { build: LiveBuild }) {
  const isBusy = useStore(hud, (state) => state.isBusy);
  const [yaw, setYaw] = useState(0);
  const listMarks = useMemo<ListMarks>(() => (at) => listBuildSpots(build, at, yaw).map((spot) => ({ at: spot, body: PART_MARK })), [build, yaw]);
  const at = useGroundSpot(session, listMarks);
  const name = findBuildLabel(build);
  const place = async () => {
    if (at && (await edit.change({ kind: "live-place", build, at: [...at], yaw }, { text: `Поставлено: ${name}`, order: buildRemoval }))) onClose();
  };
  return (
    <ToolPanel title={name} onClose={onClose}>
      <SpotHint at={at} />
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="h-11 gap-2" onClick={() => setYaw((yaw + TURN) % 360)}><RotateCw className="h-4 w-4" aria-hidden />Повернути</Button>
        <Button type="button" className="h-11 flex-1" disabled={isBusy || !at} onClick={() => void place()}>Поставити</Button>
      </div>
    </ToolPanel>
  );
}

const markPassage: ListMarks = (at) => [{ at, body: PASSAGE_MARK }];

export function PassagePlacing({ view, session, hud, edit, onClose }: Props & { view: GameSessionView }) {
  const isBusy = useStore(hud, (state) => state.isBusy);
  const [entry, setEntry] = useState<Vec3Mm | null>(null);
  const at = useGroundSpot(session, markPassage);
  const scenes = view.scenes.filter(({ id }) => id !== session.context.world.sceneId);
  const create = async (from: Vec3Mm, to: PassageGoal) => {
    if (await edit.change(buildPassage(from, to), { text: `Поставлено: ${findBuildLabel("passage")}`, order: buildRemoval })) onClose();
  };
  if (entry) {
    return (
      <ToolPanel title="Куди веде перехід" onClose={onClose}>
        <SpotHint at={at} />
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="h-11" onClick={() => setEntry(null)}>Інший вхід</Button>
          <Button type="button" className="h-11 flex-1" disabled={isBusy || !at} onClick={() => at && void create(entry, { at })}>Створити</Button>
        </div>
      </ToolPanel>
    );
  }
  return (
    <ToolPanel title="Звідки веде перехід" onClose={onClose}>
      <SpotHint at={at} />
      <Button type="button" className="h-11 w-full" disabled={!at} onClick={() => setEntry(at)}>Вибрати вихід на цій сцені</Button>
      {scenes.length ? (
        <section aria-label="Вихід на іншій сцені" className="space-y-1.5">
          <h3 className="text-sm text-slate-400">Або одразу на іншу сцену</h3>
          {scenes.map(({ id, name }) => <Button key={id} type="button" variant="outline" className="h-11 w-full justify-start" disabled={isBusy || !at} onClick={() => at && void create(at, { scene: id })}><span className="truncate">{name}</span></Button>)}
        </section>
      ) : null}
    </ToolPanel>
  );
}

const SpotHint = ({ at }: { at: Vec3Mm | null }) => <p className="text-sm text-slate-300">{at ? "Стане там, де кільця. Торкніться іншого місця, щоб пересунути." : "Торкніться землі, де це стане."}</p>;

/// Поки вибирають місце, дотики й стрілки у світі належать йому.
function useGroundSpot(session: WorldSession, listMarks: ListMarks): Vec3Mm | null {
  const [spot, setSpot] = useState<Vec3Mm | null>(null);
  const tool = useRef<LootSpot | null>(null);
  const first = useRef(listMarks);
  useEffect(() => {
    const opened = new LootSpot(session.context, setSpot, first.current);
    tool.current = opened;
    session.takeTool(opened);
    return () => {
      session.takeTool(null);
      opened.dispose();
      tool.current = null;
    };
  }, [session]);
  useEffect(() => tool.current?.outline(listMarks), [listMarks]);
  return spot;
}
