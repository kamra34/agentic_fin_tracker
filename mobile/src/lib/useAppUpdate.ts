import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import * as Updates from "expo-updates";

/**
 * Looks for a newer version of the app when it opens and whenever it comes
 * back to the foreground, downloads it, and reports when it is ready.
 *
 * It never restarts the app by itself: that could throw away something being
 * typed. Settings offers a "Restart" button instead.
 */
export function useAppUpdate() {
  const [ready, setReady] = useState(false);
  const checking = useRef(false);

  const check = useCallback(async () => {
    // Updates are off in development and in the browser build.
    if (!Updates.isEnabled || __DEV__ || checking.current) return;
    checking.current = true;
    try {
      const result = await Updates.checkForUpdateAsync();
      if (result.isAvailable) {
        await Updates.fetchUpdateAsync();
        setReady(true);
      }
    } catch {
      // No connection or the update service is unreachable: try again next time.
    } finally {
      checking.current = false;
    }
  }, []);

  useEffect(() => {
    void check();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void check();
    });
    return () => subscription.remove();
  }, [check]);

  const restart = useCallback(() => {
    void Updates.reloadAsync().catch(() => {});
  }, []);

  return { ready, restart };
}
