import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ActivityIndicator, Animated, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { Icon, type IconName } from "@/components/Icon";
import { useAuth } from "@/lib/auth";
import { makeMoney, type Money } from "@/lib/format";
import { useLayout } from "@/lib/layout";
import { updatePrefs, usePrefs } from "@/lib/prefs";
import { useTheme, type Theme } from "@/lib/theme";

/** Numbers in a column line up when every digit is as wide as the next. */
export const NUM: TextStyle = { fontVariant: ["tabular-nums"] };

const HIDDEN = "••••";

/**
 * Money as text in the signed-in user's currency. With "Hide amounts" on,
 * every amount on screen is dots; `raw` still gives the real text, for the
 * fields where an amount is being typed.
 */
export function useMoney(): Money & { hidden: boolean; raw: Money } {
  const auth = useAuth();
  const { hideAmounts } = usePrefs();
  const currency = auth.status === "signedIn" ? auth.user.currency : null;
  return useMemo(() => {
    const raw = makeMoney(currency);
    if (!hideAmounts) return { ...raw, hidden: false, raw };
    const dots = () => HIDDEN;
    return { ...raw, round: dots, money: dots, signed: dots, compact: dots, hidden: true, raw };
  }, [currency, hideAmounts]);
}

/** The frame of a main screen: a large title, an optional control beside it, and content that scrolls and pulls to refresh. */
export function Screen({
  title,
  eyebrow,
  right,
  children,
  refreshing = false,
  onRefresh,
  onTitlePress,
  titleHint,
}: {
  title: string;
  eyebrow?: string;
  /** Makes the title a button, marked with a small arrow (the Month screen's title opens the month picker). */
  onTitlePress?: () => void;
  /** What that button does, for VoiceOver. */
  titleHint?: string;
  right?: ReactNode;
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  const theme = useTheme();
  const { insets, gutter, tabSpace } = useLayout();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={{ paddingTop: insets.top + 10, paddingHorizontal: gutter, paddingBottom: tabSpace, gap: 14 }}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.text2} /> : undefined}
    >
      <View style={styles.header}>
        {onTitlePress ? (
          <Pressable onPress={onTitlePress} accessibilityRole="button" accessibilityLabel={`${title}${eyebrow ? `, ${eyebrow}` : ""}`} accessibilityHint={titleHint} style={({ pressed }) => [{ flex: 1, opacity: pressed ? 0.6 : 1 }]}>
            {eyebrow ? <Text style={{ color: theme.text2, fontSize: 14, lineHeight: 19 }}>{eyebrow}</Text> : null}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.title, { color: theme.text, flexShrink: 1 }]}>
                {title}
              </Text>
              <View style={[styles.titleArrow, { backgroundColor: theme.accentSoft }]}>
                <Icon name="down" size={16} color={theme.accentText} strokeWidth={2.4} />
              </View>
            </View>
          </Pressable>
        ) : (
          <View style={{ flex: 1 }}>
            {eyebrow ? <Text style={{ color: theme.text2, fontSize: 14, lineHeight: 19 }}>{eyebrow}</Text> : null}
            <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
              {title}
            </Text>
          </View>
        )}
        {right}
      </View>
      {children}
    </ScrollView>
  );
}

/** The eye in a screen's header: hides or shows every amount. */
export function HideAmountsButton() {
  const theme = useTheme();
  const { hideAmounts } = usePrefs();
  return (
    <RoundButton icon={hideAmounts ? "eyeOff" : "eye"} label={hideAmounts ? "Show amounts" : "Hide amounts"} onPress={() => updatePrefs({ hideAmounts: !hideAmounts })} theme={theme} />
  );
}

export function RoundButton({ icon, label, onPress, theme, disabled = false }: { icon: IconName; label: string; onPress: () => void; theme: Theme; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [styles.round, { backgroundColor: theme.surface2, borderColor: theme.border, opacity: disabled ? 0.35 : pressed ? 0.6 : 1 }]}
    >
      <Icon name={icon} size={20} color={theme.text} />
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }, style]}>{children}</View>;
}

/** The small heading at the top of a card, with an optional note on the right. */
export function CardTitle({ children, note }: { children: ReactNode; note?: string }) {
  const theme = useTheme();
  return (
    <View style={styles.cardTitle}>
      <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 16, fontWeight: "600", flexShrink: 1 }}>
        {children}
      </Text>
      {note ? <Text style={[{ color: theme.text2, fontSize: 14 }, NUM]}>{note}</Text> : null}
    </View>
  );
}

/** A label over a figure. Used in rows of two or three. */
export function Stat({ label, value, tone, detail }: { label: string; value: string; tone?: "up" | "down"; detail?: string }) {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Text numberOfLines={1} style={{ color: theme.text2, fontSize: 13, lineHeight: 18 }}>
        {label}
      </Text>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[{ color: tone === "up" ? theme.up : tone === "down" ? theme.down : theme.text, fontSize: 18, lineHeight: 24, fontWeight: "600" }, NUM]}>
        {value}
      </Text>
      {detail ? (
        <Text numberOfLines={1} style={[{ color: theme.text3, fontSize: 12, lineHeight: 16 }, NUM]}>
          {detail}
        </Text>
      ) : null}
    </View>
  );
}

export function Button({
  label,
  onPress,
  kind = "primary",
  busy = false,
  disabled = false,
  icon,
}: {
  label: string;
  onPress: () => void;
  kind?: "primary" | "quiet" | "danger";
  busy?: boolean;
  disabled?: boolean;
  icon?: IconName;
}) {
  const theme = useTheme();
  const off = busy || disabled;
  const background = kind === "primary" ? theme.accent : kind === "danger" ? theme.criticalSoft : theme.surface2;
  const color = kind === "primary" ? theme.accentInk : kind === "danger" ? theme.down : theme.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      style={({ pressed }) => [styles.button, { backgroundColor: background, opacity: off ? 0.5 : pressed ? 0.75 : 1 }]}
    >
      {busy ? <ActivityIndicator color={color} /> : icon ? <Icon name={icon} size={19} color={color} strokeWidth={2} /> : null}
      <Text numberOfLines={1} style={{ color, fontSize: 16, fontWeight: "600" }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A choice in a row of choices (categories, accounts, dates). */
export function Chip({ label, selected, onPress, dot }: { label: string; selected: boolean; onPress: () => void; dot?: string }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: selected ? theme.accentSoft : theme.surface2, borderColor: selected ? theme.accent : theme.border, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      {dot ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} /> : null}
      <Text numberOfLines={1} style={{ color: selected ? theme.accentText : theme.text, fontSize: 15, fontWeight: selected ? "600" : "400" }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Two to four choices side by side, one of them on. */
export function Segmented<T extends string | number>({ options, value, onChange }: { options: readonly { value: T; label: string }[]; value: T; onChange: (next: T) => void }) {
  const theme = useTheme();
  return (
    <View style={[styles.segmented, { backgroundColor: theme.surface2, borderColor: theme.border }]} accessibilityRole="radiogroup">
      {options.map((option) => {
        const on = option.value === value;
        return (
          <Pressable
            key={String(option.value)}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            aria-checked={on}
            accessibilityState={{ checked: on }}
            style={[styles.segment, on && { backgroundColor: theme.surface3 }]}
          >
            <Text numberOfLines={1} style={{ color: on ? theme.text : theme.text2, fontSize: 14, fontWeight: on ? "600" : "400" }}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Something went wrong while loading or saving. */
export function Notice({ text, onRetry }: { text: string; onRetry?: () => void }) {
  const theme = useTheme();
  return (
    <View style={[styles.notice, { backgroundColor: theme.criticalSoft }]} accessibilityRole="alert">
      <Icon name="alert" size={18} color={theme.down} />
      <Text style={{ color: theme.text, fontSize: 15, lineHeight: 21, flex: 1 }}>{text}</Text>
      {onRetry ? (
        <Pressable onPress={onRetry} accessibilityRole="button" hitSlop={8}>
          <Text style={{ color: theme.accentText, fontSize: 15, fontWeight: "600" }}>Try again</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** A grey block that breathes while the real thing loads. */
export function Skeleton({ height, style }: { height: number; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const [pulse] = useState(() => new Animated.Value(0.5));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: Platform.OS !== "web" }),
        Animated.timing(pulse, { toValue: 0.5, duration: 700, useNativeDriver: Platform.OS !== "web" }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return <Animated.View style={[{ height, borderRadius: 20, backgroundColor: theme.surface, opacity: pulse }, style]} />;
}

export function Empty({ icon, title, text, children }: { icon: IconName; title: string; text: string; children?: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: theme.surface2 }]}>
        <Icon name={icon} size={24} color={theme.text2} />
      </View>
      <Text style={{ color: theme.text, fontSize: 17, fontWeight: "600", textAlign: "center" }}>{title}</Text>
      <Text style={{ color: theme.text2, fontSize: 15, lineHeight: 21, textAlign: "center" }}>{text}</Text>
      {children}
    </View>
  );
}

/** A thin line between rows of a list. */
export function Divider() {
  const theme = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.borderStrong }} />;
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "flex-end", gap: 12, marginBottom: 2 },
  title: { fontSize: 32, lineHeight: 38, fontWeight: "700", letterSpacing: -0.8 },
  titleArrow: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", marginTop: 2 },
  round: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  card: { borderRadius: 22, borderWidth: 1, padding: 16 },
  cardTitle: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12, marginBottom: 12 },
  button: { minHeight: 50, borderRadius: 25, paddingHorizontal: 20, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  segmented: { flexDirection: "row", borderRadius: 14, borderWidth: 1, padding: 3, gap: 2 },
  segment: { flex: 1, minHeight: 36, borderRadius: 11, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  notice: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderRadius: 16 },
  empty: { alignItems: "center", gap: 8, paddingVertical: 22, paddingHorizontal: 12 },
  emptyIcon: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", marginBottom: 4 },
});
