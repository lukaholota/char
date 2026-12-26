"use client";

import { HelpCircle } from "lucide-react";
import React from "react";
import { MENU_PANEL } from "@/components/ui/menu-panel";
import { cn } from "@/lib/utils";

/// Український термін з англійським оригіналом поруч ([Р20](../../../docs/DECISIONS.md#р20)).
///
/// Оригінал показується **плаваючою** підказкою: наведення відкриває її мишею, дотик —
/// перемикає на телефоні, де наведення не існує взагалі. Підказка лежить поза потоком
/// (`absolute`), тому не зсуває ані рядок, ані абзац. Попередня версія дописувала «[Insight]»
/// звичайним текстом — на статблоці з десятком термінів кожне натискання перекладало весь
/// текст після нього, і читач губив рядок, який читав.
///
/// Рідна підказка браузера (`<abbr title>`) тут не годиться: вона зʼявляється із затримкою
/// в секунду, не стилізується й на дотику не показується ніколи.
///
/// Позначка — надрядкове «en», а не підкреслення (власник, 2026-09-20). Крапкова лінія
/// лишилася рівно за посиланнями на правила (`RuleTermAnchor`): доти обидва малювалися
/// однаково, і читач не міг знати, відкриється щось чи ні. «en» називає те, що покаже
/// підказка, і не читається як сумнів перекладача. Звідти ж і друге правило: звірка більше
/// нічого не відкриває — модалку терміна дає лише посилання.
///
/// `hint` — пояснення жаргону (MAD, SAD) під оригіналом. Такий термін малюється плашкою з іконкою
/// питання: мікроскопічного «?» читач не помічав (власник, 2026-10-01).
const EXPLAINED_TERM_CLASSES =
  "rounded-md border border-arcane-400/40 bg-arcane-500/10 px-1 py-px font-semibold text-arcane-200 hover:border-arcane-400/70 focus-visible:border-arcane-400/70";

export function GlossaryTerm({
  original,
  hint,
  children,
}: {
  original: string;
  hint?: string;
  children: React.ReactNode;
}) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [nudge, setNudge] = React.useState(0);
  const wrapper = React.useRef<HTMLSpanElement>(null);
  const bubble = React.useRef<HTMLSpanElement>(null);
  const lastPointerType = React.useRef<string | null>(null);

  useCloseOnOutsidePress(isOpen, wrapper, () => setIsOpen(false));
  useKeepInsideViewport(isOpen, bubble, setNudge);

  if (original === "") return <>{children}</>;

  return (
    <span ref={wrapper} className="relative inline">
      <span
        role="button"
        tabIndex={0}
        aria-label={`${readPlainText(children)} — ${original}${hint ? `. ${hint}` : ""}`}
        aria-expanded={isOpen}
        onPointerEnter={(event) => event.pointerType === "mouse" && setIsOpen(true)}
        onPointerLeave={(event) => event.pointerType === "mouse" && setIsOpen(false)}
        onPointerDown={(event) => {
          lastPointerType.current = event.pointerType;
        }}
        /// Мишею підказкою керує наведення, і клік по наведеному терміну гасив би її просто
        /// тому, що читач клікнув у текст. Перемикає лише дотик, де наведення не настає.
        onClick={(event) => {
          event.stopPropagation();
          if (lastPointerType.current === "mouse") return;
          setIsOpen((wasOpen) => !wasOpen);
        }}
        onBlur={() => setIsOpen(false)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            if (isOpen) event.preventDefault();
            return setIsOpen(false);
          }
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          event.stopPropagation();
          setIsOpen((wasOpen) => !wasOpen);
        }}
        className={cn("group cursor-help no-underline outline-none", hint && EXPLAINED_TERM_CLASSES)}
      >
        {children}
        {hint ? (
          <HelpCircle aria-hidden className="ml-0.5 inline h-[0.85em] w-[0.85em] align-[-0.1em] text-arcane-300" />
        ) : (
          <span
            aria-hidden
            className={cn(
              "select-none align-super text-[0.6em] leading-none tracking-tight",
              isOpen ? "text-arcane-400" : "text-slate-500 group-hover:text-arcane-400",
              "group-focus-visible:text-arcane-400"
            )}
          >
            en
          </span>
        )}
      </span>

      {isOpen && (
        <span
          ref={bubble}
          role="tooltip"
          style={{ transform: `translateX(calc(-50% + ${nudge}px))` }}
          className={cn(
            MENU_PANEL,
            "pointer-events-none absolute bottom-full left-1/2 z-50 mb-1 block w-max",
            "max-w-[min(18rem,80vw)] px-2 py-1 text-center font-mono text-[0.85em] leading-snug text-arcane-200",
            hint && "w-[min(18rem,80vw)] bg-slate-950 px-3 py-2"
          )}
        >
          {original}
          {hint ? <span className="mt-1 block text-left font-sans text-slate-300">{hint}</span> : null}
        </span>
      )}
    </span>
  );
}

/// Дотик поза терміном закриває підказку — інакше на телефоні вона лишалася б відкритою до
/// перезавантаження сторінки, бо `onPointerLeave` там не настає ніколи.
export function useCloseOnOutsidePress(
  isOpen: boolean,
  wrapper: React.RefObject<HTMLElement | null>,
  close: () => void
): void {
  React.useEffect(() => {
    if (!isOpen) return;

    const onPress = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) close();
    };

    document.addEventListener("pointerdown", onPress);
    return () => document.removeEventListener("pointerdown", onPress);
  }, [isOpen, wrapper, close]);
}

/// Термін біля краю екрана виносив би підказку за межу вікна: вона центрована на слові, а
/// слово може стояти першим у рядку. Зсуваємо рівно на стільки, скільки бракує, і лише коли
/// бракує, — на вузькому екрані це різниця між читабельним оригіналом і обрізаним.
export function useKeepInsideViewport(
  isOpen: boolean,
  bubble: React.RefObject<HTMLElement | null>,
  setNudge: (value: number) => void
): void {
  React.useEffect(() => {
    if (!isOpen || !bubble.current) return setNudge(0);

    const margin = 8;
    const box = bubble.current.getBoundingClientRect();
    if (box.left < margin) return setNudge(margin - box.left);
    if (box.right > window.innerWidth - margin) {
      return setNudge(window.innerWidth - margin - box.right);
    }
    setNudge(0);
  }, [isOpen, bubble, setNudge]);
}

function readPlainText(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(readPlainText).join("");
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return readPlainText(node.props.children);
  }
  return "";
}
