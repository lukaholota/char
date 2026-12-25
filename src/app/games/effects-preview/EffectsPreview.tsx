"use client";

import dynamic from "next/dynamic";

export const EffectsPreview = dynamic(() => import("@/components/games/world3d/effects/gallery/EffectGallery").then(({ EffectGallery }) => EffectGallery), { ssr: false });
