import { useEffect, useMemo, useState } from "react";
import { apiJson } from "./api";
import { useAuth } from "./auth";
import { useTheme } from "./theme";

/**
 * A colour for each category that is the same on every screen and never
 * changes when a list is filtered or re-sorted: all of the user's categories
 * (also the ones no longer in use) take the series colours in the order of
 * their ids. More than eight: the rest share the neutral "other" colour.
 */
let known: { userId: number; ids: number[] } | null = null;
const listeners = new Set<() => void>();

export function useCategoryColors(): Map<number, string> {
  const auth = useAuth();
  const theme = useTheme();
  const userId = auth.status === "signedIn" ? auth.user.id : null;
  const [, redraw] = useState(0);

  useEffect(() => {
    const listener = () => redraw((n) => n + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (userId === null || known?.userId === userId) return;
    let cancelled = false;
    apiJson<{ id: number }[]>("/api/categories/?include_inactive=true")
      .then((categories) => {
        if (cancelled) return;
        known = { userId, ids: categories.map((c) => c.id).sort((a, b) => a - b) };
        for (const listener of listeners) listener();
      })
      .catch(() => {}); // until it loads, everything wears the neutral colour
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const ids = known && known.userId === userId ? known.ids : null;
  return useMemo(() => new Map((ids ?? []).map((id, index) => [id, index < theme.series.length ? theme.series[index] : theme.seriesOther])), [ids, theme]);
}
