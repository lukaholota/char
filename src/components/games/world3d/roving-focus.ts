import { useEffect, useRef, type KeyboardEvent } from "react";

const ITEMS = "button:not(:disabled)";
const stepOn = (index: number, count: number) => (index + 1) % count;
const stepBack = (index: number, count: number) => (index - 1 + count) % count;
const STEPS: Record<string, (index: number, count: number) => number> = {
  ArrowDown: stepOn, ArrowRight: stepOn, ArrowUp: stepBack, ArrowLeft: stepBack,
  Home: () => 0,
  End: (_, count) => count - 1,
};

/// Стовпчик чи ряд кнопок — одна зупинка Tab; далі стрілки, Home та End. `homeSelector` — куди Tab приводить уперше.
export function useRovingFocus(homeSelector?: string) {
  const ref = useRef<HTMLDivElement>(null);
  const stop = useRef<HTMLElement | null>(null);
  const listItems = () => [...(ref.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])];
  const moveStop = (next: HTMLElement | null) => {
    stop.current = next;
    for (const item of listItems()) item.tabIndex = item === next ? 0 : -1;
  };
  /// Кнопки зʼявляються, зникають і вимикаються, тож зупинку звіряємо після кожного рендера.
  useEffect(() => {
    const items = listItems();
    if (!stop.current || !items.includes(stop.current)) stop.current = (homeSelector && ref.current?.querySelector<HTMLElement>(homeSelector)) || items[0] || null;
    moveStop(stop.current);
  });
  const onKeyDown = (event: KeyboardEvent) => {
    const items = listItems();
    const index = items.indexOf(event.target as HTMLElement);
    const step = STEPS[event.key];
    if (!step || index < 0 || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    items[step(index, items.length)].focus();
  };
  const onFocus = ({ target }: { target: EventTarget }) => {
    if (listItems().includes(target as HTMLElement)) moveStop(target as HTMLElement);
  };
  return { props: { ref, onKeyDown, onFocus }, focusStop: () => stop.current?.focus() };
}
