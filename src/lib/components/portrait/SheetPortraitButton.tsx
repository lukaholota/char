"use client";

import { useState } from "react";
import { UserRound } from "lucide-react";
import { useFileDrop } from "@/components/games/use-file-drop";
import { FramedIllustration } from "@/components/ui/FramedIllustration";
import { buildMediaImageUrl } from "@/lib/media-url";
import { PRIVATE_ELEMENT_CLASS } from "@/lib/monitoring/session-replay";
import { cn } from "@/lib/utils";
import { PortraitDialog } from "./PortraitDialog";

type Props = {
  persId: number;
  name: string;
  portraitKey: string | null;
  canEdit: boolean;
  onPortraitChange: (portraitKey: string | null) => void;
};

export function SheetPortraitButton({ persId, name, portraitKey, canEdit, onPortraitChange }: Props) {
  const [open, setOpen] = useState(false);
  const [dropped, setDropped] = useState<{ file: File | null; count: number }>({ file: null, count: 0 });
  const { isOver, bindDrop } = useFileDrop((file) => {
    setDropped(({ count }) => ({ file, count: count + 1 }));
    setOpen(true);
  }, !canEdit);
  if (!canEdit && !portraitKey) return null;

  return (
    <>
      <button type="button" {...bindDrop} onClick={() => setOpen(true)} className={cn("aspect-square w-12 shrink-0 transition hover:brightness-110 sm:w-16 md:w-20", isOver && "ring-2 ring-arcane-400", PRIVATE_ELEMENT_CLASS)} aria-label={canEdit ? "Портрет персонажа: змінити" : "Портрет персонажа"}>
        <FramedIllustration
          src={portraitKey ? buildMediaImageUrl(portraitKey, "full") : null}
          alt={`Портрет: ${name}`}
          provenance="drawn"
          sizes="80px"
          chamfer="sm"
          vignette="sm"
          fallback={<UserRound className="absolute inset-0 m-auto h-1/2 w-1/2 text-slate-500" aria-hidden />}
        />
      </button>
      <PortraitDialog
        key={dropped.count}
        droppedFile={dropped.file}
        persId={persId}
        name={name}
        portraitKey={portraitKey}
        canEdit={canEdit}
        open={open}
        onOpenChange={setOpen}
        onPortraitChange={onPortraitChange}
      />
    </>
  );
}
