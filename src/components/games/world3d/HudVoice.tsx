"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import type { GameRollEventView } from "@/server/db/game-roll-events";
import type { GameSessionView } from "@/server/db/game-sessions";
import { listWorldPeople } from "./actors/people";
import { describeHudChange, describeOutcomes } from "./hud-voice";
import type { WorldHudStore } from "./session/world-hud-store";

/// Курсор тягне шлях щокадру: читач має почути, де той спинився, а не кожен крок.
const SETTLE_MS = 500;

/// Область стоїть у розмітці завжди: оголошення, вставлене разом зі своїм текстом, читачі часто пропускають.
export function HudVoice({ view, hud }: { view: GameSessionView; hud: WorldHudStore }) {
  const [text, setText] = useState("");
  const latest = useRef(view);
  const settle = useRef(() => {});
  useEffect(() => {
    latest.current = view;
    settle.current();
  }, [view]);
  useEffect(() => {
    let spoken = hud.getState();
    let timer: number | undefined;
    const speak = () => {
      const nameOf = buildNameOf(latest.current);
      const now = hud.getState();
      const lines = describeHudChange(spoken, now, nameOf);
      spoken = now;
      /// Нічого нового — рядок порожніє: інакше він памʼятав би назву речі, яку вже сховано.
      setText(lines.join(". "));
    };
    settle.current = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(speak, SETTLE_MS);
    };
    const stop = hud.subscribe(() => settle.current());
    return () => {
      stop();
      window.clearTimeout(timer);
    };
  }, [hud]);
  return (
    <>
      <p role="status" aria-atomic="true" className="sr-only">{text}</p>
      <OutcomeVoice myUserId={view.myUserId} creatures={view.creatures} latest={latest} />
    </>
  );
}

function buildNameOf(view: GameSessionView) {
  const people = listWorldPeople(view);
  return (key: string) => people.get(key)?.name ?? null;
}

function OutcomeVoice({ myUserId, creatures, latest }: { myUserId: number; creatures: GameSessionView["creatures"]; latest: RefObject<GameSessionView> }) {
  const [spoken, setSpoken] = useState<{ seq: number; text: string; events: GameRollEventView[] }>({ seq: 0, text: "", events: [] });
  useEffect(() => {
    let lastSeq = useGameSessionLiveStore.getState().events.at(-1)?.seq ?? 0;
    return useGameSessionLiveStore.subscribe(({ events, status }) => {
      const seq = events.at(-1)?.seq ?? 0;
      if (seq <= lastSeq) return;
      /// Історія й пропущене без звʼязку приходять, поки стан не «live»: вони лишаються в журналі.
      const fresh = events.filter((event) => event.seq > lastSeq);
      const text = status === "live" ? describeOutcomes(fresh, lastSeq, myUserId, latest.current.creatures).join(". ") : "";
      lastSeq = seq;
      if (text) setSpoken({ seq, text, events: fresh });
    });
  }, [myUserId, latest]);
  const isStillTrue = describeOutcomes(spoken.events, 0, myUserId, creatures).join(". ") === spoken.text;
  /// Два однакові промахи поспіль читач почує обидва лише тоді, коли вузол новий.
  return <p role="status" className="sr-only"><span key={spoken.seq}>{isStillTrue ? spoken.text : ""}</span></p>;
}
