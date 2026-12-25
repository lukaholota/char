"use client";

import type { HeroWorkshopProps } from "../world3d/workshop/HeroWorkshop";
import { WorkshopDialog } from "./WorkshopDialog";

type Props = HeroWorkshopProps & { portraitUrl: string | null; isOpen: boolean; onOpenChange: (isOpen: boolean) => void };
const loadHeroWorkshop = () => import("../world3d/workshop/HeroWorkshop").then(({ HeroWorkshop }) => HeroWorkshop);

export const HeroLookDialog = ({ isOpen, onOpenChange, portraitUrl, ...workshop }: Props) => (
  <WorkshopDialog title={workshop.name} portraitUrl={portraitUrl} loadWorkshop={loadHeroWorkshop} workshop={workshop} isOpen={isOpen} onOpenChange={onOpenChange} />
);
