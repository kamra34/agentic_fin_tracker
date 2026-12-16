import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useFocusEffect } from "expo-router";
import { describeError } from "./api";
import { useAuth } from "./auth";

/**
 * A counter that goes up whenever something is saved. Every screen that is
 * showing data reloads quietly when it changes, so an expense added from the
 * + button shows up on Home and Month without a pull to refresh.
 */
let version = 0;
const listeners = new Set<() => void>();

export function dataChanged(): void {
  version += 1;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Loads data for a screen: when the screen appears, each time it comes back
 * into view, when `key` changes, after something is saved, and on demand
 * (pull to refresh). Keeps showing the previous data while reloading.
 *
 * Nothing is requested until the app has restored the sign-in: a request sent
 * a moment too early would go out without the token and fail.
 */
export function useLoad<T>(load: () => Promise<T>, key: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const signedIn = useAuth().status === "signedIn";
  const saved = useSyncExternalStore(subscribe, () => version, () => 0);
  const loader = useRef(load);
  const request = useRef(0);
  useEffect(() => {
    loader.current = load;
  });

  const run = useCallback(async (mode: "initial" | "refresh" | "quiet") => {
    const mine = ++request.current;
    if (mode === "initial") setLoading(true);
    if (mode === "refresh") setRefreshing(true);
    try {
      const result = await loader.current();
      if (mine !== request.current) return; // a newer request has taken over
      setData(result);
      setError(null);
    } catch (err) {
      if (mine !== request.current) return;
      setError(describeError(err));
    } finally {
      if (mine === request.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  // A different key means different data: start over. Waits for the sign-in.
  useEffect(() => {
    if (!signedIn) return;
    setData(null);
    void run("initial");
  }, [key, run, signedIn]);

  // Something was saved somewhere in the app.
  const seen = useRef(saved);
  useEffect(() => {
    if (seen.current === saved) return;
    seen.current = saved;
    if (signedIn) void run("quiet");
  }, [saved, run, signedIn]);

  // Coming back to the screen: refresh without a spinner.
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      if (signedIn) void run("quiet");
    }, [run, signedIn]),
  );

  return {
    data,
    error,
    loading,
    refreshing,
    refresh: useCallback(() => run("refresh"), [run]),
    reload: useCallback(() => run("quiet"), [run]),
  };
}
