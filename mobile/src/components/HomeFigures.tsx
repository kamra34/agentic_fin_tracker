import { type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { AreaSpark, PartsBar } from "@/components/charts";
import { Icon, type IconName } from "@/components/Icon";
import { Card, CardTitle, NUM, Stat, useMoney } from "@/components/ui";
import { type Overview } from "@/lib/data";
import { signedPercent } from "@/lib/format";
import { useTheme, type Theme } from "@/lib/theme";

/**
 * One colour per thing on Home, the same in every card: income, recurring
 * bills, investments, savings. Words and figures stay in the text colours;
 * only marks (bars, lines, the small icon tiles) carry these.
 */
export function homeColors(theme: Theme) {
  return { income: theme.series[0], bills: theme.series[1], investments: theme.series[2], savings: theme.series[6] };
}

/**
 * Every month, from the recurring plan, written as the sum it is: income, less
 * the recurring bills, and under a line what is left. One bar shows how the
 * income splits.
 */
export function MonthlyPlan({ data, children }: { data: Overview; children?: ReactNode }) {
  const theme = useTheme();
  const money = useMoney();
  const colors = homeColors(theme);
  const r = data.recurring;
  const net = r.income_total - r.expense_total;
  const billShare = r.income_total > 0 ? Math.round((r.expense_total / r.income_total) * 100) : null;
  const parts =
    net >= 0
      ? [
          { key: "bills", value: r.expense_total, color: colors.bills },
          { key: "left", value: net, color: colors.income },
        ]
      : [
          { key: "covered", value: r.income_total, color: colors.income },
          { key: "over", value: -net, color: colors.bills },
        ];
  const split =
    net >= 0 && billShare !== null
      ? [
          { color: colors.bills, text: `${billShare}% goes to recurring bills` },
          { color: colors.income, text: `${100 - billShare}% is left` },
        ]
      : net < 0
        ? [
            { color: colors.income, text: "Covered by income" },
            { color: colors.bills, text: `${money.round(-net)} more than your income` },
          ]
        : [];

  return (
    <Card>
      <CardTitle note="From recurring income and bills">Every month</CardTitle>
      <Term icon="arrowDown" color={colors.income} label="Monthly income" detail={`${r.income_count} ${r.income_count === 1 ? "source" : "sources"}`} value={money.round(r.income_total)} theme={theme} />
      <Term icon="repeat" color={colors.bills} label="Recurring bills" detail={`${r.expense_count} a month`} value={money.round(r.expense_total)} sign="−" theme={theme} />
      <View style={[styles.rule, { backgroundColor: theme.borderStrong }]} />
      <Term icon="wallet" color={theme.accent} label="Net monthly" detail={net < 0 ? "Bills exceed income" : "Left after bills"} value={money.round(net)} tone={net < 0 ? "down" : undefined} large theme={theme} />
      {r.income_total > 0 || r.expense_total > 0 ? (
        <View style={{ marginTop: 14 }}>
          <PartsBar parts={parts} height={12} label={split.map((item) => item.text).join(", ")} />
          <View style={styles.legend}>
            {split.map((item) => (
              <View key={item.text} style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: item.color }]} />
                <Text style={[{ color: theme.text2, fontSize: 13, lineHeight: 18 }, NUM]}>{item.text}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
      {children}
    </Card>
  );
}

/** One line of the monthly sum: a small tile in the thing's colour, its name, and its figure on the right. */
function Term({
  icon,
  color,
  label,
  detail,
  value,
  sign,
  tone,
  large = false,
  theme,
}: {
  icon: IconName;
  color: string;
  label: string;
  detail: string;
  value: string;
  sign?: string;
  tone?: "down";
  large?: boolean;
  theme: Theme;
}) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value}. ${detail}.`} style={styles.term}>
      {/* The tile is the thing's colour at low strength; "29" is 16% in hex. */}
      <View style={[styles.tile, { backgroundColor: `${color}29` }]}>
        <Icon name={icon} size={17} color={color} strokeWidth={2} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: theme.text, fontSize: 15, lineHeight: 20, fontWeight: large ? "600" : "500" }}>
          {label}
        </Text>
        <Text numberOfLines={1} style={[{ color: theme.text3, fontSize: 12.5, lineHeight: 17 }, NUM]}>
          {detail}
        </Text>
      </View>
      {sign ? <Text style={{ color: theme.text3, fontSize: 17, fontWeight: "500" }}>{sign}</Text> : null}
      <Text numberOfLines={1} style={[{ color: tone === "down" ? theme.down : theme.text, fontSize: large ? 24 : 18, lineHeight: large ? 30 : 24, fontWeight: large ? "700" : "600", letterSpacing: large ? -0.5 : 0 }, NUM]}>
        {value}
      </Text>
    </View>
  );
}

/**
 * Net worth as the headline, its trend over the last year, and what it is made
 * of: investments and savings in one bar. Under a line, the return on all
 * investments and what was put in. Every figure counts every account.
 */
export function NetWorthCard({ data }: { data: Overview }) {
  const theme = useTheme();
  const money = useMoney();
  const colors = homeColors(theme);
  const w = data.wealth.summary;
  const investments = w.investment_value ?? 0;
  const savings = w.total_buffer ?? 0;
  const year = data.wealth.history.slice(-12);
  const before = year.length > 1 ? year[year.length - 2].value : 0;
  const change = before > 0 ? ((w.total_value - before) / before) * 100 : null;
  const invShare = w.total_value > 0 ? Math.round((investments / w.total_value) * 100) : null;
  const up = w.total_profit_loss >= 0;

  return (
    <Card>
      <CardTitle note="In total">Net worth</CardTitle>
      <Text accessibilityLabel={`Net worth: ${money.round(w.total_value)}`} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[{ color: theme.text, fontSize: 36, lineHeight: 42, fontWeight: "700", letterSpacing: -1 }, NUM]}>
        {money.round(w.total_value)}
      </Text>
      {change !== null ? (
        <View style={styles.change}>
          <Icon name={change < 0 ? "arrowDown" : "up"} size={13} color={change < 0 ? theme.down : theme.up} strokeWidth={2.4} />
          <Text style={[{ color: change < 0 ? theme.down : theme.up, fontSize: 13, lineHeight: 18, fontWeight: "600" }, NUM]}>{signedPercent(change, 1)}</Text>
          <Text style={{ color: theme.text3, fontSize: 13, lineHeight: 18 }}>since last month</Text>
        </View>
      ) : null}
      {year.length > 1 && !money.hidden ? (
        <View style={{ marginTop: 10 }}>
          <AreaSpark values={year.map((point) => point.value)} color={theme.text2} height={52} label="Net worth month by month over the last year" />
        </View>
      ) : null}

      <View style={{ marginTop: 12 }}>
        <PartsBar
          height={12}
          label={invShare === null ? "Nothing saved yet" : `${invShare}% investments, ${100 - invShare}% savings`}
          parts={[
            { key: "investments", value: investments, color: colors.investments },
            { key: "savings", value: savings, color: colors.savings },
          ]}
        />
      </View>
      <Part color={colors.investments} name="Investments" note={invShare === null ? undefined : `${invShare}%`} value={money.round(investments)} theme={theme} />
      <Part
        color={colors.savings}
        name="Savings"
        note={invShare === null ? undefined : `${100 - invShare}%`}
        detail={data.health.buffer_months === null ? undefined : `Covers ${data.health.buffer_months} months of spending`}
        value={money.round(savings)}
        theme={theme}
      />

      {w.total_invested > 0 ? (
        <View style={[styles.returns, { borderTopColor: theme.border }]}>
          <Stat label="Investment return" value={money.signed(w.total_profit_loss)} tone={up ? "up" : "down"} detail={`${signedPercent(w.profit_loss_percentage, 1)} on what you put in`} />
          <Stat label="Put in" value={money.round(w.total_invested)} detail="Into investments" />
        </View>
      ) : null}
    </Card>
  );
}

/** One part of net worth: its mark, name and share, and its figure on the right. */
function Part({ color, name, note, detail, value, theme }: { color: string; name: string; note?: string; detail?: string; value: string; theme: Theme }) {
  return (
    <View accessible accessibilityLabel={`${name}: ${value}${note ? `. ${note}` : ""}${detail ? `. ${detail}` : ""}.`} style={styles.part}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: theme.text, fontSize: 15, lineHeight: 20, fontWeight: "600" }}>
          {name}
          {note ? <Text style={[{ color: theme.text3, fontWeight: "400", fontSize: 13 }, NUM]}>{`  ${note}`}</Text> : null}
        </Text>
        {detail ? (
          <Text numberOfLines={1} style={[{ color: theme.text3, fontSize: 12.5, lineHeight: 17 }, NUM]}>
            {detail}
          </Text>
        ) : null}
      </View>
      <Text numberOfLines={1} style={[{ color: theme.text, fontSize: 16, lineHeight: 20, fontWeight: "600" }, NUM]}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  term: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 7 },
  tile: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  rule: { height: StyleSheet.hairlineWidth, marginVertical: 5 },
  legend: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: 14, rowGap: 2, marginTop: 9 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 7 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  change: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 },
  part: { flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 12 },
  returns: { flexDirection: "row", gap: 12, marginTop: 14, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
});
