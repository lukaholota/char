import type { ReactNode } from "react";

/// У гравця нема «Розмістити», тож його герой чекає в куті мапи, доки не стане на неї.
export function WaitingHeroTray({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <div role="group" aria-label="Ваш герой поза мапою" className="absolute bottom-2 left-2 z-10 flex max-w-[min(18rem,calc(100%-4.5rem))] items-center gap-3 rounded-2xl bg-slate-950/90 p-3 shadow-xl shadow-black/50">
      {children}
      <p className="text-sm text-slate-300">Перетягніть свого героя на мапу.</p>
    </div>
  );
}
