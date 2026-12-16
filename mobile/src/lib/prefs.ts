import { useSyncExternalStore } from "react";
import { getItem, setItem } from "./storage";

/**
 * The user's choices that should survive closing the app. Nothing secret:
 * the sign-in lives under its own keys (see auth.tsx).
 */
export type Prefs = {
  /** Follow the phone, or always dark or light. */
  appearance: "system" | "dark" | "light";
  /** Show dots instead of amounts, for when someone can see the screen. */
  hideAmounts: boolean;
};

const DEFAULTS: Prefs = { appearance: "system", hideAmounts: false };
const KEY = "fintrack.prefs";

let current: Prefs = DEFAULTS;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

// Read once when the app starts. Until then the defaults apply.
void getItem(KEY)
  .then((saved) => {
    if (!saved) return;
    const parsed = JSON.parse(saved) as Partial<Prefs>;
    current = {
      appearance: parsed.appearance === "dark" || parsed.appearance === "light" ? parsed.appearance : "system",
      hideAmounts: parsed.hideAmounts === true,
    };
    emit();
  })
  .catch(() => {});

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => DEFAULTS,
  );
}

export function updatePrefs(patch: Partial<Prefs>): void {
  current = { ...current, ...patch };
  emit();
  // Not saved: the choice still applies until the app is closed.
  void setItem(KEY, JSON.stringify(current)).catch(() => {});
}
