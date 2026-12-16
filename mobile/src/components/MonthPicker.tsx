import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Popup, PopupTitle } from "@/components/Sheet";
import { Chip, NUM, useMoney } from "@/components/ui";
import type { MonthTotal } from "@/lib/data";
import { MONTHS, shiftMonth } from "@/lib/format";
import { useTheme } from "@/lib/theme";

type At = { year: number; month: number };

const YEAR_CARD = 112;
const YEAR_GAP = 8;

/** A colour at a fraction of its strength. */
function soft(color: string, alpha: number): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(color);
  if (!hex) return color;
  const n = parseInt(hex[1], 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/**
 * Choose any month in two taps. The years are a strip of small charts, one
 * column per month, so a year's shape shows before it is opened. The months of
 * the chosen year are twelve tiles, each with a gauge of what was spent in it:
 * the picker is also an overview of the year.
 */
export function MonthPicker({ visible, value, totals, onPick, onClose }: { visible: boolean; value: At; totals: MonthTotal[] | null; onPick: (next: At) => void; onClose: () => void }) {
  const theme = useTheme();
  const money = useMoney();
  const now = new Date();
  const today = { year: now.getFullYear(), month: now.getMonth() + 1 };
  const [year, setYear] = useState(value.year);
  const strip = useRef<ComponentRef<typeof ScrollView>>(null);
  const spending = theme.series[1];

  const byMonth = useMemo(() => {
    const map = new Map<string, MonthTotal>();
    for (const row of totals ?? []) map.set(`${row.year}-${row.month}`, row);
    return map;
  }, [totals]);
  // One scale for every tile and every year, so months and years can be compared by eye.
  const max = Math.max(1, ...(totals ?? []).map((row) => row.total));
  // From the first year with anything in it (or two years back) to next year, for planning ahead.
  const years = useMemo(() => {
    const first = Math.min(today.year - 2, value.year, ...(totals ?? []).map((row) => row.year));
    const last = Math.max(today.year + 1, value.year);
    return Array.from({ length: last - first + 1 }, (_, i) => first + i);
  }, [totals, today.year, value.year]);

  // Each time it opens: the year of the month on screen, with that year in view in the strip.
  const [opened, setOpened] = useState(visible);
  if (opened !== visible) {
    setOpened(visible);
    if (visible) setYear(value.year);
  }
  const yearIndex = years.indexOf(year);
  useEffect(() => {
    if (!visible || yearIndex < 0) return undefined;
    const timer = setTimeout(() => strip.current?.scrollTo({ x: Math.max(0, yearIndex * (YEAR_CARD + YEAR_GAP) - YEAR_CARD), animated: true }), 60);
    return () => clearTimeout(timer);
  }, [visible, yearIndex]);

  // The tiles fill up from empty whenever another year is shown.
  const [grow] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!visible) return;
    grow.setValue(0);
    Animated.timing(grow, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [grow, year, visible]);

  const pick = (next: At) => {
    void Haptics.selectionAsync().catch(() => {});
    onPick(next);
    onClose();
  };

  const inYear = (totals ?? []).filter((row) => row.year === year);
  const yearTotal = inYear.reduce((sum, row) => sum + row.total, 0);
  const same = (a: At, b: At) => a.year === b.year && a.month === b.month;
  const lastMonth = shiftMonth(today.year, today.month, -1);
  const yearAgo = { year: value.year - 1, month: value.month };

  return (
    <Popup visible={visible} onClose={onClose} placement="bottom">
      <PopupTitle theme={theme}>Choose a month</PopupTitle>

      <View style={styles.jumps}>
        <Chip label="This month" selected={same(value, today)} onPress={() => pick(today)} />
        <Chip label="Last month" selected={same(value, lastMonth)} onPress={() => pick(lastMonth)} />
        <Chip label={`${MONTHS[yearAgo.month - 1].slice(0, 3)} ${yearAgo.year}`} selected={false} onPress={() => pick(yearAgo)} />
      </View>

      {/* The years: each a small chart of its twelve months. */}
      <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 18, gap: YEAR_GAP }}>
        {years.map((y) => {
          const on = y === year;
          return (
            <Pressable
              key={y}
              onPress={() => {
                if (!on) void Haptics.selectionAsync().catch(() => {});
                setYear(y);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${y}`}
              style={({ pressed }) => [styles.year, { backgroundColor: on ? theme.accentSoft : theme.surface2, borderColor: on ? theme.accent : theme.border, opacity: pressed ? 0.7 : 1 }]}
            >
              <Text style={[{ color: on ? theme.accentText : theme.text, fontSize: 19, fontWeight: "700", letterSpacing: -0.4 }, NUM]}>{y}</Text>
              <View style={styles.spark} accessible={false}>
                {MONTHS.map((_, i) => {
                  const total = byMonth.get(`${y}-${i + 1}`)?.total ?? 0;
                  const isValue = y === value.year && i + 1 === value.month;
                  return (
                    <View
                      key={i}
                      style={{ flex: 1, height: total > 0 ? Math.max(3, (total / max) * 24) : 2, borderRadius: 1.5, backgroundColor: isValue ? theme.accent : total > 0 ? soft(spending, on ? 0.95 : 0.6) : theme.surface3 }}
                    />
                  );
                })}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      <Text style={[{ color: theme.text2, fontSize: 13.5, lineHeight: 19, marginTop: 12, marginBottom: 10 }, NUM]}>
        {inYear.length
          ? `${money.round(yearTotal)} in ${year} · ${money.round(yearTotal / inYear.length)} a month`
          : totals === null
            ? " "
            : year > today.year
              ? `Nothing planned in ${year} yet`
              : `Nothing recorded in ${year}`}
      </Text>

      {/* The months: twelve tiles, each with the level of what was spent in it. */}
      <View style={{ gap: 8 }}>
        {[0, 1, 2].map((row) => (
          <View key={row} style={{ flexDirection: "row", gap: 8 }}>
            {[0, 1, 2, 3].map((column) => {
              const month = row * 4 + column + 1;
              const at = { year, month };
              const data = byMonth.get(`${year}-${month}`);
              const on = same(at, value);
              const isToday = same(at, today);
              const ahead = year > today.year || (year === today.year && month > today.month);
              const level = data ? Math.max(6, (data.total / max) * 100) : 0;
              return (
                <Pressable
                  key={month}
                  onPress={() => pick(at)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${MONTHS[month - 1]} ${year}${data ? `, ${money.round(data.total)}` : ", nothing recorded"}${isToday ? ", this month" : ""}`}
                  style={({ pressed }) => [styles.tile, { backgroundColor: on ? theme.accentSoft : theme.surface2, borderColor: on ? theme.accent : theme.border, transform: [{ scale: pressed ? 0.95 : 1 }] }]}
                >
                  <View style={{ flex: 1, minWidth: 0, justifyContent: "space-between" }}>
                    <View style={styles.tileTop}>
                      <Text numberOfLines={1} style={{ color: on ? theme.accentText : data || !ahead ? theme.text : theme.text2, fontSize: 16, fontWeight: on || isToday ? "700" : "500" }}>
                        {MONTHS[month - 1].slice(0, 3)}
                      </Text>
                      {isToday ? <View style={[styles.now, { backgroundColor: theme.accent }]} /> : null}
                    </View>
                    <Text numberOfLines={1} style={[{ color: data ? theme.text2 : theme.text3, fontSize: 12.5 }, NUM]}>
                      {data ? money.compact(data.total) : "–"}
                    </Text>
                  </View>
                  {/* The month's level: a gauge that fills from the bottom. */}
                  <View style={[styles.gauge, { backgroundColor: on ? soft(theme.accent, 0.18) : theme.surface3 }]}>
                    {data ? <Animated.View style={{ height: grow.interpolate({ inputRange: [0, 1], outputRange: ["0%", `${level}%`] }), borderRadius: 4, backgroundColor: on ? theme.accent : spending }} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      <View style={styles.key}>
        <View style={{ width: 6, height: 14, borderRadius: 3, backgroundColor: spending }} />
        <Text style={{ color: theme.text3, fontSize: 12.5, flex: 1 }}>What the month cost, paid and still to pay</Text>
        <View style={[styles.now, { backgroundColor: theme.accent }]} />
        <Text style={{ color: theme.text3, fontSize: 12.5 }}>Now</Text>
      </View>
    </Popup>
  );
}

const styles = StyleSheet.create({
  jumps: { flexDirection: "row", gap: 8, marginBottom: 14 },
  year: { width: YEAR_CARD, borderRadius: 18, borderWidth: 1, paddingHorizontal: 12, paddingTop: 9, paddingBottom: 10, gap: 6 },
  spark: { height: 24, flexDirection: "row", alignItems: "flex-end", gap: 2 },
  tile: { flex: 1, height: 70, borderRadius: 16, borderWidth: 1.5, flexDirection: "row", gap: 6, paddingLeft: 10, paddingRight: 8, paddingVertical: 9 },
  gauge: { width: 8, borderRadius: 4, justifyContent: "flex-end", overflow: "hidden" },
  tileTop: { flexDirection: "row", alignItems: "center", gap: 5 },
  now: { width: 7, height: 7, borderRadius: 3.5 },
  key: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 12 },
});
