import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Animated, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { setConfirmHost, type ConfirmRequest } from "@/lib/confirm";
import { useLayout } from "@/lib/layout";
import { useTheme, type Theme } from "@/lib/theme";

/**
 * Pop-ups are ordinary views drawn by `SheetHost` at the top of the app, not
 * the system's modal windows. That keeps them under the Face ID lock (a
 * system window would sit on top of it and show amounts on a locked app),
 * and it is the same thing in the browser build as on a phone.
 */
let open: { id: string; node: ReactNode }[] = [];
const listeners = new Set<() => void>();

function show(id: string, node: ReactNode | null): void {
  const rest = open.filter((item) => item.id !== id);
  if (node === null && rest.length === open.length) return;
  // A pop-up keeps its place in the stack while it re-renders.
  open = node === null ? rest : open.some((item) => item.id === id) ? open.map((item) => (item.id === id ? { id, node } : item)) : [...rest, { id, node }];
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Draws the open pop-ups. Mounted once, in the root layout, above the screens and below the lock. */
export function SheetHost() {
  const items = useSyncExternalStore(
    subscribe,
    () => open,
    () => open,
  );
  return (
    <>
      {items.map((item) => (
        <View key={item.id} style={StyleSheet.absoluteFill} pointerEvents="box-none">
          {item.node}
        </View>
      ))}
    </>
  );
}

type PopupProps = {
  visible: boolean;
  onClose: () => void;
  /** `center` is a dialog; `bottom` is a sheet that rises from the bottom edge. */
  placement?: "center" | "bottom";
  /** Stays in view under the content while the content scrolls (the buttons of a long form). */
  footer?: ReactNode;
  children: ReactNode;
};

/**
 * A pop-up: a solid panel over a dimmed screen. Tapping anywhere outside the
 * panel closes it, like pressing Cancel. It moves up out of the keyboard's way
 * and scrolls when it is taller than the room it has.
 */
export function Popup(props: PopupProps) {
  const id = useId();
  // After every render, hand the host the panel as it now looks.
  useEffect(() => {
    show(id, props.visible ? <PopupView {...props} /> : null);
  });
  useEffect(() => () => show(id, null), [id]);
  return null;
}

function PopupView({ onClose, placement = "center", footer, children }: PopupProps) {
  const theme = useTheme();
  const { insets, width, height } = useLayout();
  const bottom = placement === "bottom";
  const [entered] = useState(() => new Animated.Value(0));
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    Animated.timing(entered, { toValue: 1, duration: 180, useNativeDriver: Platform.OS !== "web" }).start();
  }, [entered]);
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.fill}>
      <View
        style={[
          styles.fill,
          bottom
            ? { justifyContent: "flex-end", paddingHorizontal: 8, paddingTop: insets.top + 10, paddingBottom: Math.max(insets.bottom, 8) }
            : { justifyContent: "center", paddingHorizontal: width < 380 ? 16 : 22, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 },
        ]}
      >
        {/* Behind the panel: the dimmed screen, which closes the pop-up when tapped. */}
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: entered }]}>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={[StyleSheet.absoluteFill, { backgroundColor: theme.scrim }]} />
        </Animated.View>
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.panel,
            {
              backgroundColor: theme.surface,
              borderColor: theme.borderStrong,
              borderRadius: bottom ? 32 : 26,
              // No taller than the room above the keyboard: the content scrolls, the footer stays.
              maxHeight: height - insets.top - insets.bottom - 24,
              flexShrink: 1,
              opacity: entered,
              transform: [{ translateY: entered.interpolate({ inputRange: [0, 1], outputRange: [bottom ? 40 : 12, 0] }) }],
            },
          ]}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            bounces={false}
            contentContainerStyle={{ padding: bottom ? 18 : 22, paddingBottom: footer ? 6 : bottom ? 18 : 22 }}
          >
            {children}
          </ScrollView>
          {footer ? <View style={{ paddingHorizontal: bottom ? 18 : 22, paddingBottom: bottom ? 18 : 22 }}>{footer}</View> : null}
        </Animated.View>
      </View>
    </KeyboardAvoidingView>
  );
}

/** The title of a pop-up, with an optional line under it. */
export function PopupTitle({ theme, children, detail }: { theme: Theme; children: ReactNode; detail?: string }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
        {children}
      </Text>
      {detail ? <Text style={{ color: theme.text2, fontSize: 15, lineHeight: 21, marginTop: 4 }}>{detail}</Text> : null}
    </View>
  );
}

/** The two buttons at the foot of a pop-up: the way out on the left, the thing it is for on the right. */
export function PopupActions({
  theme,
  cancelLabel = "Cancel",
  actionLabel,
  onCancel,
  onAction,
  busy = false,
  disabled = false,
  danger = false,
}: {
  theme: Theme;
  cancelLabel?: string;
  actionLabel: string;
  onCancel: () => void;
  onAction: () => void;
  busy?: boolean;
  disabled?: boolean;
  /** The action cannot be undone: it is shown in the warning colour. */
  danger?: boolean;
}) {
  const off = busy || disabled;
  return (
    <View style={styles.actions}>
      <Pressable
        onPress={onCancel}
        accessibilityRole="button"
        style={({ pressed }) => [styles.action, { backgroundColor: theme.surface3, opacity: pressed ? 0.7 : 1 }]}
      >
        <Text style={{ color: theme.text, fontSize: 17, fontWeight: "600" }}>{cancelLabel}</Text>
      </Pressable>
      <Pressable
        onPress={onAction}
        disabled={off}
        accessibilityRole="button"
        accessibilityState={{ disabled: off, busy }}
        style={({ pressed }) => [styles.action, { backgroundColor: danger ? theme.critical : theme.accent, opacity: off ? 0.45 : pressed ? 0.75 : 1 }]}
      >
        <Text numberOfLines={1} style={{ color: danger ? theme.criticalInk : theme.accentInk, fontSize: 17, fontWeight: "600" }}>
          {actionLabel}
        </Text>
      </Pressable>
    </View>
  );
}

/**
 * Shows the "are you sure?" questions asked through `confirmDestructive`.
 * Mounted once, in the root layout.
 */
export function ConfirmHost() {
  const theme = useTheme();
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  useEffect(() => {
    setConfirmHost(setRequest);
    return () => setConfirmHost(null);
  }, []);
  const answer = (ok: boolean) => {
    request?.resolve(ok);
    setRequest(null);
  };
  return (
    <Popup visible={request !== null} onClose={() => answer(false)}>
      <PopupTitle theme={theme}>{request?.title ?? ""}</PopupTitle>
      <Text style={{ color: theme.text2, fontSize: 16, lineHeight: 23 }}>{request?.text ?? ""}</Text>
      <PopupActions theme={theme} actionLabel={request?.actionLabel ?? ""} onCancel={() => answer(false)} onAction={() => answer(true)} danger />
    </Popup>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  panel: { width: "100%", maxWidth: 480, alignSelf: "center", borderWidth: 1, overflow: "hidden" },
  title: { fontSize: 24, lineHeight: 29, fontWeight: "700", letterSpacing: -0.5 },
  actions: { flexDirection: "row", gap: 10, marginTop: 14 },
  action: { flex: 1, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
});
