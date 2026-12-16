import { useState, type ReactNode } from "react";
import { StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import Svg, { Circle, G, Line, Path, Rect } from "react-native-svg";
import { NUM } from "@/components/ui";
import { useTheme } from "@/lib/theme";

/**
 * FinTrack's charts. One scale per chart, thin marks, quiet grid lines, and
 * every figure readable as text: a touch on a chart reads out the point under
 * the finger in the line above it. Words are never set in a series colour;
 * the small coloured mark beside them says which series they belong to.
 */

function useWidth(): [number, (event: { nativeEvent: { layout: { width: number } } }) => void] {
  const [width, setWidth] = useState(0);
  return [width, (event) => setWidth(Math.round(event.nativeEvent.layout.width))];
}

/** A round top (or bottom) on a bar: the end that carries the value. */
function barPath(x: number, y: number, width: number, height: number, radius: number): string {
  const r = Math.min(radius, width / 2, height);
  return `M${x} ${y + height}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + width - r}Q${x + width} ${y} ${x + width} ${y + r}V${y + height}Z`;
}

/** The legend line of a chart: a mark and a name per series, with its figure when a point is picked. */
export function Legend({ items }: { items: { color: string; label: string; value?: string; dashed?: boolean }[] }) {
  const theme = useTheme();
  return (
    <View style={styles.legend}>
      {items.map((item) => (
        <View key={item.label} style={styles.legendItem}>
          {item.dashed ? (
            <View style={{ flexDirection: "row", gap: 2 }}>
              <View style={{ width: 5, height: 2, backgroundColor: item.color }} />
              <View style={{ width: 5, height: 2, backgroundColor: item.color }} />
            </View>
          ) : (
            <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: item.color }} />
          )}
          <Text style={{ color: theme.text2, fontSize: 13 }}>{item.label}</Text>
          {item.value ? <Text style={[{ color: theme.text, fontSize: 13, fontWeight: "600" }, NUM]}>{item.value}</Text> : null}
        </View>
      ))}
    </View>
  );
}

type LineSeries = { label: string; color: string; values: (number | null)[]; dashed?: boolean; area?: boolean };

/**
 * Lines over a shared scale that starts at zero. Touch or drag across the
 * chart to read a point; `caption` names the point (a month, a day).
 */
export function LineChart({
  series,
  height = 150,
  caption,
  format,
  ticks,
}: {
  series: LineSeries[];
  height?: number;
  /** The name of point `index`, shown while it is picked. */
  caption: (index: number) => string;
  format: (value: number) => string;
  /** Labels under the chart, by point index. */
  ticks: { index: number; label: string }[];
}) {
  const theme = useTheme();
  const [width, onLayout] = useWidth();
  const [picked, setPicked] = useState<number | null>(null);
  const count = Math.max(1, ...series.map((s) => s.values.length));
  const max = Math.max(1, ...series.flatMap((s) => s.values.map((v) => v ?? 0))) * 1.08;
  const padX = 6;
  const top = 8;
  const plotH = height - top;
  const x = (index: number) => (count === 1 ? width / 2 : padX + (index * (width - padX * 2)) / (count - 1));
  const y = (value: number) => top + plotH - (value / max) * plotH;

  const pick = (event: GestureResponderEvent) => {
    if (width <= 0 || count < 2) return;
    const index = Math.round(((event.nativeEvent.locationX - padX) / (width - padX * 2)) * (count - 1));
    setPicked(Math.max(0, Math.min(count - 1, index)));
  };

  // Until a point is picked, the readout is the latest point of the first series (today, this month).
  const lastIndex = (series[0]?.values ?? []).reduce<number>((last, v, i) => (v === null ? last : i), 0);
  const shown = picked ?? lastIndex;

  return (
    <View>
      <View style={styles.readout}>
        <Text style={{ color: theme.text2, fontSize: 13 }}>{caption(shown)}</Text>
        <Legend
          items={series.map((s) => {
            const value = s.values[shown];
            return { color: s.color, label: s.label, dashed: s.dashed, value: value === null || value === undefined ? "–" : format(value) };
          })}
        />
      </View>
      <View
        onLayout={onLayout}
        style={{ height }}
        onStartShouldSetResponder={() => true}
        onResponderGrant={pick}
        onResponderMove={pick}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${series.map((s) => s.label).join(" and ")}. ${caption(shown)}: ${series.map((s) => `${s.label} ${s.values[shown] == null ? "none" : format(s.values[shown] as number)}`).join(", ")}`}
      >
        {width > 0 ? (
          <Svg width={width} height={height}>
            {[0.5, 1].map((part) => (
              <Line key={part} x1={0} x2={width} y1={y((max / 1.08) * part)} y2={y((max / 1.08) * part)} stroke={theme.grid} strokeWidth={1} />
            ))}
            <Line x1={0} x2={width} y1={top + plotH} y2={top + plotH} stroke={theme.grid} strokeWidth={1} />
            {series.map((s) => {
              const points = s.values.map((v, i) => (v === null ? null : { x: x(i), y: y(v) })).filter((p): p is { x: number; y: number } => p !== null);
              if (!points.length) return null;
              const d = points.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("");
              return (
                <G key={s.label}>
                  {s.area && points.length > 1 ? (
                    <Path d={`${d}L${points[points.length - 1].x.toFixed(1)} ${top + plotH}L${points[0].x.toFixed(1)} ${top + plotH}Z`} fill={s.color} opacity={0.12} />
                  ) : null}
                  <Path d={d} fill="none" stroke={s.color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={s.dashed ? "4 5" : undefined} opacity={s.dashed ? 0.9 : 1} />
                </G>
              );
            })}
            {picked !== null ? <Line x1={x(shown)} x2={x(shown)} y1={top} y2={top + plotH} stroke={theme.borderStrong} strokeWidth={1} /> : null}
            {series.map((s) => {
              const value = s.values[shown];
              if (value === null || value === undefined) return null;
              return <Circle key={s.label} cx={x(shown)} cy={y(value)} r={4.5} fill={s.color} stroke={theme.surface} strokeWidth={2} />;
            })}
          </Svg>
        ) : null}
      </View>
      <View style={styles.ticks}>
        {ticks.map((tick, i) => (
          <Text key={tick.index} style={[{ color: theme.text3, fontSize: 12, flex: 1, textAlign: i === 0 ? "left" : i === ticks.length - 1 ? "right" : "center" }, NUM]}>
            {tick.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

/**
 * Two columns per month, income beside spending, on one scale. Touch a month
 * to read its figures.
 */
export function PairedColumns({
  months,
  format,
}: {
  months: { label: string; name: string; income: number; expenses: number }[];
  format: (value: number) => string;
}) {
  const theme = useTheme();
  const [width, onLayout] = useWidth();
  const [picked, setPicked] = useState<number | null>(null);
  const height = 130;
  const max = Math.max(1, ...months.flatMap((m) => [m.income, m.expenses]));
  const slot = months.length ? width / months.length : 0;
  const bar = Math.max(4, Math.min(14, (slot - 10) / 2));
  const shown = picked ?? months.length - 1;
  const current = months[shown];
  const [incomeColor, expenseColor] = theme.series;

  const pick = (event: GestureResponderEvent) => {
    if (slot <= 0) return;
    setPicked(Math.max(0, Math.min(months.length - 1, Math.floor(event.nativeEvent.locationX / slot))));
  };

  if (!current) return null;
  return (
    <View>
      <View style={styles.readout}>
        <Text style={{ color: theme.text2, fontSize: 13 }}>{current.name}</Text>
        <Legend
          items={[
            { color: incomeColor, label: "In", value: format(current.income) },
            { color: expenseColor, label: "Out", value: format(current.expenses) },
          ]}
        />
      </View>
      <View
        onLayout={onLayout}
        style={{ height }}
        onStartShouldSetResponder={() => true}
        onResponderGrant={pick}
        onResponderMove={pick}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Money in and out per month. ${current.name}: in ${format(current.income)}, out ${format(current.expenses)}`}
      >
        {width > 0 ? (
          <Svg width={width} height={height}>
            <Line x1={0} x2={width} y1={height - 0.5} y2={height - 0.5} stroke={theme.grid} strokeWidth={1} />
            {months.map((m, i) => {
              const centre = slot * i + slot / 2;
              const hIn = Math.max(m.income > 0 ? 2 : 0, (m.income / max) * (height - 8));
              const hOut = Math.max(m.expenses > 0 ? 2 : 0, (m.expenses / max) * (height - 8));
              const dim = picked !== null && i !== shown ? 0.4 : 1;
              return (
                <G key={i}>
                  {i === shown && picked !== null ? <Rect x={slot * i + 1} y={0} width={slot - 2} height={height} rx={6} fill={theme.surface2} /> : null}
                  {hIn > 0 ? <Path d={barPath(centre - bar - 1, height - hIn, bar, hIn, 4)} fill={incomeColor} opacity={dim} /> : null}
                  {hOut > 0 ? <Path d={barPath(centre + 1, height - hOut, bar, hOut, 4)} fill={expenseColor} opacity={dim} /> : null}
                </G>
              );
            })}
          </Svg>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", marginTop: 6 }}>
        {months.map((m, i) => (
          <Text key={i} numberOfLines={1} style={{ flex: 1, textAlign: "center", color: i === shown ? theme.text : theme.text3, fontSize: 12, fontWeight: i === shown ? "600" : "400" }}>
            {m.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** A ring filled to `value` out of `max`, with something in the middle. */
export function Ring({ value, max = 100, size = 96, color, children }: { value: number; max?: number; size?: number; color: string; children?: ReactNode }) {
  const theme = useTheme();
  const stroke = 9;
  const radius = (size - stroke) / 2;
  const around = 2 * Math.PI * radius;
  const part = Math.max(0, Math.min(1, max > 0 ? value / max : 0));
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={theme.surface3} strokeWidth={stroke} fill="none" />
        {part > 0 ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={color}
            strokeWidth={stroke}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${around * part} ${around}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        ) : null}
      </Svg>
      {children}
    </View>
  );
}

/**
 * One row per category: its name and amount as text, and a bar on a scale
 * shared by all rows. A small tick marks what the category usually costs.
 */
export function CategoryBars({
  rows,
  format,
  usualLabel,
}: {
  rows: { id: number; name: string; amount: number; usual?: number; color: string }[];
  format: (value: number) => string;
  usualLabel?: string;
}) {
  const theme = useTheme();
  const max = Math.max(1, ...rows.flatMap((row) => [row.amount, row.usual ?? 0]));
  const hasUsual = rows.some((row) => (row.usual ?? 0) > 0);
  return (
    <View style={{ gap: 12 }}>
      {rows.map((row) => (
        <View key={row.id} accessible accessibilityLabel={`${row.name}: ${format(row.amount)}${row.usual ? `, usually ${format(row.usual)}` : ""}`}>
          <View style={styles.barLabel}>
            <View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: row.color }} />
            <Text numberOfLines={1} style={{ color: theme.text, fontSize: 15, flex: 1 }}>
              {row.name}
            </Text>
            <Text style={[{ color: theme.text, fontSize: 15, fontWeight: "600" }, NUM]}>{format(row.amount)}</Text>
          </View>
          <View style={[styles.track, { backgroundColor: theme.surface2 }]}>
            <View style={{ width: `${Math.max(row.amount > 0 ? 1.5 : 0, (row.amount / max) * 100)}%`, height: 8, borderRadius: 4, backgroundColor: row.color }} />
            {row.usual && row.usual > 0 ? (
              <View style={[styles.usual, { left: `${Math.min(99, (row.usual / max) * 100)}%`, backgroundColor: theme.text }]} />
            ) : null}
          </View>
        </View>
      ))}
      {hasUsual && usualLabel ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ width: 2, height: 12, borderRadius: 1, backgroundColor: theme.text }} />
          <Text style={{ color: theme.text2, fontSize: 13 }}>{usualLabel}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  readout: { gap: 4, marginBottom: 8, minHeight: 40 },
  ticks: { flexDirection: "row", marginTop: 6 },
  barLabel: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
  track: { height: 8, borderRadius: 4, justifyContent: "center" },
  usual: { position: "absolute", width: 2, height: 14, borderRadius: 1, top: -3 },
});
