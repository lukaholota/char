import { ContentImage } from "@/components/no-ai/ContentImage";
import type { TokenPosition } from "@/rules/game-map";
import type { ShadowScene } from "@/rules/object-shadow";
import { findTokenShadow, type TokenShadow } from "@/rules/token-shadow";
import { buildShadowFilter } from "./MapShadows";
import type { TokenLayout } from "./MapTokenSlot";
import { findTokenRotationStyle } from "./TokenTransformControls";

type PlacedCaster = { at: TokenPosition; cells: number; screenPx: number; elevationFeet: number };

export function findPlacedTokenShadow({ screenPx, ...caster }: PlacedCaster, layout: TokenLayout, scene: ShadowScene | null | undefined): TokenShadow | null {
  if (!scene || !layout.boardPx) return null;
  return findTokenShadow({ ...caster, widthShare: screenPx / (layout.boardPx * layout.zoom) }, scene);
}

type Props = { shadow: TokenShadow | null | undefined; cutout: { src: string; sizes: string } | null; rotation: number };

/// Прозорий токен кидає тінь свого силуету, круглий — витягнутий круг. Повертається лише силует, а тінь падає від світла.
export function TokenShadowLayer({ shadow, cutout, rotation }: Props) {
  if (!shadow) return null;
  const shift = `translate(${shadow.offset.x * 100}cqw, ${shadow.offset.y * 100}cqw)`;
  const length = Math.hypot(shadow.x, shadow.y);
  return (
    <div aria-hidden data-token-shadow={cutout ? "cutout" : "round"} className="pointer-events-none absolute inset-0 -z-10 [container-type:size]">
      {cutout ? (
        <div className="absolute inset-0" style={{ transform: shift, filter: buildShadowFilter(shadow), opacity: shadow.opacity }}>
          <div className="relative h-full w-full" style={findTokenRotationStyle(rotation)}>
            <ContentImage src={cutout.src} alt="" provenance="manual" fill sizes={cutout.sizes} draggable={false} className="object-contain" />
          </div>
        </div>
      ) : (
        <div className="absolute left-0 top-0 h-full rounded-[50cqw] bg-black" style={{ width: `${(1 + length) * 100}cqw`, transformOrigin: "50cqw 50%", transform: `${shift} rotate(${Math.atan2(shadow.y, shadow.x)}rad)`, filter: `blur(${shadow.blur * 50}cqw)`, opacity: shadow.opacity }} />
      )}
    </div>
  );
}
