"use client";

import { Box } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useModeRouter } from "@/components/no-ai/NoAiModeProvider";
import { HeroLookDialog } from "./HeroLookDialog";

export function HeroLookButton({ persId, name, portraitUrl }: { persId: number; name: string; portraitUrl: string | null }) {
  const [isOpen, setIsOpen] = useState(false);
  const router = useModeRouter();
  return (
    <>
      <Button type="button" variant="outline" className="h-11 gap-2" onClick={() => setIsOpen(true)}><Box className="h-4 w-4" aria-hidden />Зовнішність у 3D</Button>
      <HeroLookDialog persId={persId} name={name} portraitUrl={portraitUrl} isOpen={isOpen} onOpenChange={setIsOpen} onPortraitChange={() => router.refresh()} />
    </>
  );
}
