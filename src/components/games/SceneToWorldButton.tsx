"use client";

import { useRef, useState } from "react";
import { Box } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { GameSessionView } from "@/server/db/game-sessions";
import { FlatSceneToWorld } from "./FlatSceneToWorld";

const TITLE = "Створити 3D із цієї сцени";

/// Стоїть поруч із назвою відкритої 2D-сцени; для інших сцен та сама дія є в їхніх налаштуваннях.
export function SceneToWorldButton({ view }: { view: GameSessionView }) {
  const [isOpen, setIsOpen] = useState(false);
  const isCreatingRef = useRef(false);
  const scene = view.scenes.find(({ id }) => id === view.viewedSceneId);
  if (!view.canBuildWorlds || !scene?.hasMap || scene.isWorld) return null;
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setIsOpen(true)} aria-haspopup="dialog" aria-label={TITLE} title={TITLE} className="h-11 shrink-0 gap-1.5 px-3">
        <Box className="h-4 w-4 shrink-0" aria-hidden />
        <span><span className="hidden sm:inline">Створити </span>3D</span>
      </Button>
      <Dialog open={isOpen} onOpenChange={(next) => (next || !isCreatingRef.current) && setIsOpen(next)}>
        <DialogContent aria-describedby={undefined} className="flex max-h-[90dvh] scroll-pb-24 flex-col overflow-y-auto bg-slate-950 sm:max-w-2xl">
          <DialogTitle className="sr-only">{TITLE}</DialogTitle>
          <FlatSceneToWorld sessionId={view.id} sceneId={scene.id} onDone={() => setIsOpen(false)} onCreatingChange={(isCreating) => { isCreatingRef.current = isCreating; }} />
        </DialogContent>
      </Dialog>
    </>
  );
}
