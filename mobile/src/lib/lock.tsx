import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Logo } from "@/components/Icon";
import { useAuth } from "./auth";
import { authenticate, readBiometrics, type Biometrics } from "./biometrics";
import { deleteItem, getItem, setItem } from "./storage";
import { useTheme } from "./theme";

/**
 * Face ID lock. With it on, the app asks for Face ID when it is opened with a
 * saved sign-in and when it comes back after being away for longer than the
 * chosen time. The password is only needed the first time, or after signing out.
 *
 * The lock is a view on top of the app, not a navigation: whatever is
 * underneath stays where it was. While the app is not in front, the same
 * cover hides the amounts from the app switcher.
 */

const ENABLED_KEY = "fintrack.facelock";
const AFTER_KEY = "fintrack.lockafter";

/** How long away before Face ID is asked for again, in seconds. */
export const LOCK_AFTER_CHOICES = [
  { seconds: 0, label: "Right away" },
  { seconds: 60, label: "1 minute" },
  { seconds: 300, label: "5 minutes" },
] as const;
const DEFAULT_AFTER = 60;

type Lock = Biometrics & {
  enabled: boolean;
  /** Resolves false when turning it on was refused because Face ID did not succeed. */
  setEnabled: (next: boolean) => Promise<boolean>;
  after: number;
  setAfter: (seconds: number) => void;
};

const LockContext = createContext<Lock | null>(null);

export function useLock(): Lock {
  const lock = use(LockContext);
  if (!lock) throw new Error("useLock must be used inside LockProvider");
  return lock;
}

type Setup = Biometrics & { enabled: boolean; after: number };

export function LockProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const theme = useTheme();
  /** null until the setting and the phone's abilities are known. */
  const [setup, setSetup] = useState<Setup | null>(null);
  const [locked, setLocked] = useState(false);
  const [failed, setFailed] = useState(false);
  /** The app is not in front (app switcher, another app, the phone's own prompts). */
  const [away, setAway] = useState(false);
  /** The check made when the app opens (lock a saved sign-in, or not) has been made. */
  const [started, setStarted] = useState(false);
  const prompting = useRef(false);
  const startChecked = useRef(false);
  const backgroundAt = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([getItem(ENABLED_KEY).catch(() => null), getItem(AFTER_KEY).catch(() => null), readBiometrics()]).then(
      ([enabled, after, biometrics]) => {
        const seconds = Number(after);
        const known = after !== null && LOCK_AFTER_CHOICES.some((choice) => choice.seconds === seconds);
        // On unless it was switched off.
        if (!cancelled) setSetup({ ...biometrics, enabled: enabled !== "off", after: known ? seconds : DEFAULT_AFTER });
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const active = Boolean(setup?.available && setup.enabled);
  const after = setup?.after ?? DEFAULT_AFTER;

  const unlock = useCallback(async () => {
    if (prompting.current) return;
    prompting.current = true;
    setFailed(false);
    const ok = await authenticate();
    prompting.current = false;
    if (ok) setLocked(false);
    else setFailed(true);
  }, []);

  // Opening the app with a saved sign-in: lock. A sign-in typed just now needs no second check.
  useEffect(() => {
    if (!setup || auth.status === "loading" || startChecked.current) return;
    startChecked.current = true;
    setStarted(true);
    if (auth.status === "signedIn" && active) {
      setLocked(true);
      void unlock();
    }
  }, [setup, auth.status, active, unlock]);

  // Signed out: nothing to protect.
  useEffect(() => {
    if (auth.status === "signedOut") setLocked(false);
  }, [auth.status]);

  // Coming back after a while away. Only "background" counts as away: the
  // Face ID prompt itself makes the app "inactive" for a moment.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      // Our own Face ID prompt also makes the app inactive; that needs no cover.
      setAway(state !== "active" && !prompting.current);
      if (state === "background") {
        if (backgroundAt.current === null) backgroundAt.current = Date.now();
        return;
      }
      if (state !== "active" || backgroundAt.current === null) return;
      const gone = Date.now() - backgroundAt.current;
      backgroundAt.current = null;
      if (!active || auth.status !== "signedIn") return;
      if (gone < after * 1000) return;
      setLocked(true);
      void unlock();
    });
    return () => subscription.remove();
  }, [active, after, auth.status, unlock]);

  const setEnabled = useCallback(async (next: boolean): Promise<boolean> => {
    // Turning it on asks for Face ID once, so a lock that cannot be opened is never switched on.
    prompting.current = true;
    const ok = !next || (await authenticate());
    prompting.current = false;
    if (!ok) return false;
    setSetup((current) => (current ? { ...current, enabled: next } : current));
    if (next) await deleteItem(ENABLED_KEY).catch(() => {});
    else await setItem(ENABLED_KEY, "off").catch(() => {});
    return true;
  }, []);

  const setAfter = useCallback((seconds: number) => {
    setSetup((current) => (current ? { ...current, after: seconds } : current));
    void setItem(AFTER_KEY, String(seconds)).catch(() => {});
  }, []);

  const value = useMemo<Lock>(
    () => ({
      available: setup?.available ?? false,
      name: setup?.name ?? "Face ID",
      enabled: setup?.enabled ?? true,
      setEnabled,
      after,
      setAfter,
    }),
    [setup, setEnabled, after, setAfter],
  );

  const signedIn = auth.status === "signedIn";
  // While the app is opening, cover a saved sign-in until it is known whether to lock it,
  // so nothing shows before the lock does.
  const covering = locked || (!started && auth.status !== "signedOut") || (away && active && signedIn);
  const name = setup?.name ?? "Face ID";

  return (
    <LockContext value={value}>
      {children}
      {covering ? (
        <View style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: theme.background }]} accessibilityViewIsModal testID="lock-cover">
          <Logo size={64} />
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
            FinTrack
          </Text>
          {locked ? (
            <>
              <Text style={[styles.text, { color: theme.text2 }]}>{failed ? `${name} did not unlock the app.` : "Locked"}</Text>
              <Pressable
                onPress={() => void unlock()}
                accessibilityRole="button"
                style={({ pressed }) => [styles.button, { backgroundColor: theme.accent, opacity: pressed ? 0.75 : 1 }]}
              >
                <Text style={{ color: theme.accentInk, fontSize: 17, fontWeight: "600" }}>Unlock with {name}</Text>
              </Pressable>
              <Pressable
                onPress={() => void auth.signOut().then(() => router.replace("/login"))}
                accessibilityRole="button"
                hitSlop={10}
                style={styles.signOut}
              >
                <Text style={{ color: theme.text2, fontSize: 16 }}>Sign out and use the password</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      ) : null}
    </LockContext>
  );
}

const styles = StyleSheet.create({
  cover: { alignItems: "center", justifyContent: "center", padding: 32, zIndex: 100, elevation: 100 },
  title: { fontSize: 34, lineHeight: 40, fontWeight: "700", letterSpacing: -0.8, marginTop: 14 },
  text: { fontSize: 17, lineHeight: 24, marginTop: 6, textAlign: "center" },
  button: { height: 54, paddingHorizontal: 28, borderRadius: 27, alignItems: "center", justifyContent: "center", marginTop: 28 },
  signOut: { marginTop: 22 },
});
