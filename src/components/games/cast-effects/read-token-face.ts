import type { TokenFace } from "@/rules/cast-show";
import type { TokenPosition } from "@/rules/game-map";
import type { PlacedToken } from "../MapTokenSlot";

interface FaceScene { board: HTMLElement; toShare: (point: { clientX: number; clientY: number }) => TokenPosition | null }

/// Картинка фігури шукається за місцем на дошці, а не за розміткою: герой, істота й постать за дозволами намальовані по-різному.
export function readTokenFace({ board, toShare }: FaceScene, { name, position, screenPx }: PlacedToken): TokenFace {
  const { width, height } = board.getBoundingClientRect();
  const picture = [...board.querySelectorAll("img")].findLast((image) => {
    const box = image.getBoundingClientRect(), middle = toShare({ clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 });
    if (!middle || !image.complete || !image.naturalWidth || image.closest("[data-token-shadow]")) return false;
    const apart = Math.hypot((middle.x - position.x) * width, (middle.y - position.y) * height);
    return apart < screenPx * 0.25 && box.width > screenPx * 0.6 && box.width < screenPx * 1.6;
  }) ?? null;
  return { picture, isRound: !picture || getComputedStyle(picture.parentElement!).overflow !== "visible", name };
}
