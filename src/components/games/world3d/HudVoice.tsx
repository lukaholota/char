"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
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
  useEffect(() => { latest.current = view; }, [view]);
  useEffect(() => {
    let spoken = hud.getState();
    let timer: number | undefined;
    const speak = () => {
      const nameOf = buildNameOf(latest.current);
      const now = hud.getState();
      const lines = describeHudChange(spoken, now, nameOf);
      spoken = now;
      if (lines.length) setText(lines.join(". "));
    };
    const stop = hud.subscribe(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(speak, SETTLE_MS);
    });
    return () => {
      stop();
      window.clearTimeout(timer);
    };
  }, [hud]);
  return (
    <>
      <p role="status" aria-atomic="true" className="sr-only">{text}</p>
      <OutcomeVoice myUserId={view.myUserId} latest={latest} />
    </>
  );
}

function buildNameOf(view: GameSessionView) {
  const people = listWorldPeople(view);
  return (key: string) => people.get(key)?.name ?? null;
}

function OutcomeVoice({ myUserId, latest }: { myUserId: number; latest: RefObject<GameSessionView> }) {
  const [spoken, setSpoken] = useState({ seq: 0, text: "" });
  useEffect(() => {
    let lastSeq = useGameSessionLiveStore.getState().events.at(-1)?.seq ?? 0;
    return useGameSessionLiveStore.subscribe(({ events, status }) => {
      const seq = events.at(-1)?.seq ?? 0;
      if (seq <= lastSeq) return;
      /// Історія й пропущене без звʼязку приходять, поки стан не «live»: вони лишаються в журналі.
      const lines = status === "live" ? describeOutcomes(events, lastSeq, myUserId, buildNameOf(latest.current)) : [];
      lastSeq = seq;
      if (lines.length) setSpoken({ seq, text: lines.join(". ") });
    });
  }, [myUserId, latest]);
  /// Два однакові промахи поспіль читач почує обидва лише тоді, коли вузол новий.
  return <p role="status" className="sr-only"><span key={spoken.seq}>{spoken.text}</span></p>;
}
