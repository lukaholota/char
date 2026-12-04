"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Pencil, ScrollText } from "lucide-react";
import { ModeLink as Link } from "@/components/no-ai/ModeLink";
import { Button } from "@/components/ui/button";
import type { CreatureData } from "@/lib/bestiaryData";
import type { MapCreatureView } from "@/rules/game-map-creatures";

const CreatureStatblockEditor = dynamic(() => import("./CreatureStatblockEditor").then((module) => module.CreatureStatblockEditor), { ssr: false });

type Props = { sessionId: number; creature: MapCreatureView; statblock: CreatureData };

/// НІП із листа персонажа змінюється в листі, решта істот — тут же.
export function CreatureStatblockEditButton({ sessionId, creature, statblock }: Props) {
  const [isEditing, setIsEditing] = useState(false);
  if (statblock.persId) {
    return (
      <Button asChild variant="outline" className="h-11 gap-2 justify-self-start">
        <Link href={`/char/${statblock.persId}`} target="_blank">
          <ScrollText className="h-4 w-4" aria-hidden />
          Відкрити лист персонажа
        </Link>
      </Button>
    );
  }
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setIsEditing(true)} className="h-11 gap-2 justify-self-start">
        <Pencil className="h-4 w-4" aria-hidden />
        Редагувати статблок
      </Button>
      {isEditing ? <CreatureStatblockEditor sessionId={sessionId} creature={creature} statblock={statblock} onClose={() => setIsEditing(false)} /> : null}
    </>
  );
}
