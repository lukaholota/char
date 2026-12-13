"use client";

import { useRef, type ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { MapSeenImage } from "./MapLighting";
import { MapTerrainImage, MapWaterLayer } from "./MapTerrain";
import type { BoardTerrain } from "./use-board-terrain";

type Props = Pick<ComponentProps<typeof MapSeenImage>, "src" | "fog" | "sight"> & {
  aspect: number | null;
  terrain: BoardTerrain;
  onAspect: (aspect: number) => void;
  onBroken: () => void;
};

/// Картинка мапи, намальована поверх неї місцевість і вода; fog і sight — те, що ховає мапу від глядача.
export function MapGround({ src, aspect, fog, sight, terrain, onAspect, onBroken }: Props) {
  const seenMaskRef = useRef<HTMLCanvasElement | null>(null);
  const { isMapWithheld, picture, items, waterMotion } = terrain;
  const isMasked = Boolean(fog || sight);
  const readAspect = (image: HTMLImageElement) => onAspect(image.naturalWidth / image.naturalHeight);
  return (
    <>
      {aspect && !isMapWithheld ? null : <span className="absolute inset-0 grid place-items-center text-sm text-slate-400">Мапа завантажується…</span>}
      {/* eslint-disable-next-line @next/next/no-img-element -- мапа вже стиснута до webp на сервері, оптимізатор Next її лише повторно перекодував би */}
      <img
        ref={(image) => {
          if (image?.complete && image.naturalWidth > 0) readAspect(image);
        }}
        src={src}
        alt="Мапа сцени" draggable={false}
        onLoad={(event) => readAspect(event.currentTarget)}
        onError={onBroken}
        className={cn("absolute inset-0 h-full w-full rounded-xl border border-white/10 object-contain", (isMasked || isMapWithheld) && "invisible")}
      />
      {!aspect || isMapWithheld ? null : isMasked ? <MapSeenImage src={src} aspect={aspect} fog={fog} sight={sight} overlay={picture} seenMaskRef={seenMaskRef} /> : picture ? <MapTerrainImage picture={picture} /> : null}
      {aspect && items && waterMotion?.isOn ? <MapWaterLayer items={items} walls={terrain.walls} aspect={aspect} cellUnits={terrain.cellUnits} isMasked={isMasked} seenMaskRef={seenMaskRef} /> : null}
    </>
  );
}
