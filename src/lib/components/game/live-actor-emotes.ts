"use client";

import { create } from "zustand";
import { findEmote, type EmoteId } from "@/rules/world3d/emotes";
import { useGameSessionLiveStore } from "./game-session-live-store";

type ActorEmote = { key: string; emote: EmoteId };

/// Новий обʼєкт щоразу: та сама емоція двічі поспіль — це два рухи.
export const useLiveActorEmotes = create<{ last: ActorEmote | null }>(() => ({ last: null }));

export function showActorEmote(sessionId: number, { key, emote }: { key?: unknown; emote?: unknown }) {
  const found = findEmote(emote);
  if (useGameSessionLiveStore.getState().sessionId !== sessionId || typeof key !== "string" || !found) return;
  useLiveActorEmotes.setState({ last: { key, emote: found.id } });
}

export const sendActorEmote = (sessionId: number, key: string, emote: EmoteId): Promise<boolean> =>
  fetch(`/api/game-sessions/${sessionId}/emote`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, emote }) }).then(({ ok }) => ok, () => false);
