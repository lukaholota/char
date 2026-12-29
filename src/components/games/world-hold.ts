type Listener = (isHeld: boolean, heldSeconds: number) => void;

const holds = new Set<symbol>();
const listeners = new Set<Listener>();
let heldAt = 0;

/// Поки світ закрито повноекранним вікном, малювати його нікому. Кожен знімає лише власну затримку, тож дві причини одна одну не скасують.
export function holdWorld(reason: string): () => void {
  const hold = Symbol(reason);
  if (!isWorldHeld()) heldAt = performance.now();
  holds.add(hold);
  if (holds.size === 1) announce();
  return () => {
    if (holds.delete(hold) && !isWorldHeld()) announce();
  };
}

export const isWorldHeld = () => holds.size > 0;

/// Каже лише про початок і кінець; heldSeconds — скільки тримали.
export function watchWorldHold(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

const announce = () => listeners.forEach((listener) => listener(isWorldHeld(), (performance.now() - heldAt) / 1000));
