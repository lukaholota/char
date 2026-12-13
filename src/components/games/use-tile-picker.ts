"use client";

import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import type { TileLook } from "@/rules/map-terrain";

type PickLook = (look: TileLook) => void;

/// Піпетка: наступний дотик до мапи бере плитку разом з усіма налаштуваннями.
export function useTilePicker() {
  const [fieldId, setFieldId] = useState<string | null>(null);
  const [isMissed, setIsMissed] = useState(false);
  const pickRef = useRef<PickLook>(() => {});
  const start = (id: string | null) => {
    setFieldId(id);
    setIsMissed(false);
  };
  return {
    fieldId,
    isMissed,
    start,
    stop: () => start(null),
    forgetField: (id: string) => setFieldId((current) => (current === id ? null : current)),
    rememberPick: (onPick: PickLook) => {
      pickRef.current = onPick;
    },
    take: (look: TileLook | null) => {
      if (!look) return setIsMissed(true);
      start(null);
      pickRef.current(look);
    },
  };
}

export const TilePickerContext = createContext<ReturnType<typeof useTilePicker> | null>(null);

export function useTilePickerField(onPick: PickLook) {
  const picker = useContext(TilePickerContext)!;
  const id = useId();
  const isPicking = picker.fieldId === id;
  const { forgetField, rememberPick } = picker;
  const forgetRef = useRef(() => forgetField(id));
  useEffect(() => {
    if (isPicking) rememberPick(onPick);
  });
  useEffect(() => forgetRef.current, []);
  return { isPicking, isMissed: isPicking && picker.isMissed, toggle: () => picker.start(isPicking ? null : id) };
}
