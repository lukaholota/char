"use client";

import { memo, useId, type CSSProperties } from "react";
import { buildBuildingShadows, buildOpenAirPath, type ObjectShadow, type ShadowScene } from "@/rules/object-shadow";
import { MapSvg } from "./MapOverlay";

const LONGEST_SHADOW_STEP = 0.2;

/// Кожна drop-shadow подвоює вже намальоване, тож кілька фільтрів тягнуть силует суцільною смугою від основи обʼєкта до кінця тіні.
/// cqw — сота частка ширини обʼєкта: тінь росте разом із ним і з мапою.
export function buildShadowFilter({ x, y, blur }: ObjectShadow): string {
  const passes = Math.max(1, Math.ceil(Math.log2(Math.hypot(x, y) / LONGEST_SHADOW_STEP + 1)));
  const steps = 2 ** passes - 1;
  const stretches = Array.from({ length: passes }, (_, pass) => `drop-shadow(${((x * 100) / steps) * 2 ** pass}cqw ${((y * 100) / steps) * 2 ** pass}cqw 0 black)`);
  return ["brightness(0)", ...stretches, `blur(${blur * 50}cqw)`].join(" ");
}

type ObjectShadowProps = { shadow: ObjectShadow; imageUrl: string; aspect: number; shape: CSSProperties | undefined; imageOpacity: number };

/// Фільтр поза поворотом: обʼєкт крутиться, а тінь падає туди само.
export function ObjectShadowImage({ shadow, imageUrl, aspect, shape, imageOpacity }: ObjectShadowProps) {
  return (
    <div aria-hidden data-object-shadow className="pointer-events-none absolute inset-0" style={{ filter: buildShadowFilter(shadow), opacity: shadow.opacity * imageOpacity }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- та сама картинка, що й в обʼєкта: другого завантаження немає */}
      <img src={imageUrl} alt="" width={512} height={Math.round(512 / aspect)} draggable={false} className="block h-auto w-full select-none" style={shape} />
    </div>
  );
}

/// Тінь будівель від денного світла: лягає просто неба, а всередину не заходить — там світло рахують стіни.
export const MapBuildingShadows = memo(function MapBuildingShadows({ scene }: { scene: ShadowScene }) {
  const clipId = useId();
  const shadows = buildBuildingShadows(scene);
  if (!shadows.length) return null;
  const buildings = scene.lights.find((light) => light.buildings)?.buildings ?? [];
  return (
    <MapSvg aspect={scene.aspect} className="overflow-hidden">
      <clipPath id={clipId}><path d={buildOpenAirPath(buildings)} clipRule="evenodd" /></clipPath>
      <g data-building-shadows clipPath={`url(#${CSS.escape(clipId)})`}>
        {shadows.map(({ path, opacity }, index) => <path key={index} d={path} fill="black" fillOpacity={opacity} />)}
      </g>
    </MapSvg>
  );
});
