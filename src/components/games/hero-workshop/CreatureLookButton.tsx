"use client";

import { Box } from "lucide-react";
import { useState } from "react";
import { useModeRouter } from "@/components/no-ai/NoAiModeProvider";
import { Button } from "@/components/ui/button";
import type { CreatureWorkshopProps } from "../world3d/workshop/creature/CreatureWorkshop";
import { WorkshopDialog } from "./WorkshopDialog";

const loadCreatureWorkshop = () => import("../world3d/workshop/creature/CreatureWorkshop").then(({ CreatureWorkshop }) => CreatureWorkshop);

export function CreatureLookButton(props: Omit<CreatureWorkshopProps, "onImageChange">) {
  const [isOpen, setIsOpen] = useState(false);
  const router = useModeRouter();
  return (
    <>
      <Button type="button" variant="outline" className="h-11 gap-2" onClick={() => setIsOpen(true)}><Box className="h-4 w-4" aria-hidden />Вигляд у 3D</Button>
      <WorkshopDialog title={props.creature.label} portraitUrl={props.creature.imageUrl} loadWorkshop={loadCreatureWorkshop} workshop={{ ...props, onImageChange: () => router.refresh() }} isOpen={isOpen} onOpenChange={setIsOpen} />
    </>
  );
}
