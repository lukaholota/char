"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_SOURCE_SWITCHES, findSourceSwitch, type SourceSwitches } from "@/lib/catalog-settings";

const STORAGE_KEY = "catalog-settings";

const listeners = new Set<() => void>();
let savedValue = "";
let canStore = true;
let sourceSwitches: SourceSwitches = DEFAULT_SOURCE_SWITCHES;

export function useSourceSwitches(): SourceSwitches {
  return useSyncExternalStore(subscribe, readSourceSwitches, () => DEFAULT_SOURCE_SWITCHES);
}

/// `key` — ключ сетингу або код книжки.
export function setSourceShown(key: string, isShown: boolean): void {
  const sourceSwitch = findSourceSwitch(key);
  if (!sourceSwitch) return;
  const next = new Set(readSourceSwitches());
  if (isShown === sourceSwitch.isShownByDefault) next.delete(sourceSwitch.key);
  else next.add(sourceSwitch.key);
  saveSwitches(next);
}

/// Вимкнені книжки знову показуються; увімкнені сетинги лишаються увімкненими.
export function showAllBooks(): void {
  saveSwitches(new Set([...readSourceSwitches()].filter((key) => !findSourceSwitch(key)?.isShownByDefault)));
}

function saveSwitches(next: ReadonlySet<string>): void {
  rememberValue([...next].join(","));
  try {
    window.localStorage.setItem(STORAGE_KEY, savedValue);
    canStore = true;
  } catch {
    // Сховище недоступне: вибір діє до закриття вкладки.
    canStore = false;
  }
  listeners.forEach((notify) => notify());
}

function readSourceSwitches(): SourceSwitches {
  rememberValue(readStoredValue());
  return sourceSwitches;
}

function readStoredValue(): string {
  if (!canStore) return savedValue;
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return savedValue;
  }
}

function rememberValue(value: string): void {
  if (value === savedValue) return;
  savedValue = value;
  sourceSwitches = new Set(value.split(",").filter(Boolean));
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
}
