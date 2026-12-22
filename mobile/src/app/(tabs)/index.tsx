import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { CategoryBars, LineChart, PairedColumns, Ring } from "@/components/charts";
import { Icon, type IconName } from "@/components/Icon";
import { Portfolios } from "@/components/Portfolios";
import { Card, CardTitle, Divider, Empty, HideAmountsButton, Notice, NUM, RoundButton, Screen, Skeleton, Stat, useMoney } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { loadOverview, updateExpense, type ExpenseLine, type Insight, type Overview } from "@/lib/data";
import { dayLabel, monthLabel, MONTHS, percent, signedPercent } from "@/lib/format";
import { openControl, openSettings } from "@/lib/nav";
import { useTheme, type Theme } from "@/lib/theme";
import { useCategoryColors } from "@/lib/useCategoryColors";
import { dataChanged, useLoad } from "@/lib/useLoad";

const TONE_ICON: Record<string, IconName> = { good: "check", warn: "alert", bad: "alert", info: "spark" };

export default function HomeScreen() {
  const auth = useAuth();
  const overview = useLoad(loadOverview, "overview");
  const firstName = auth.status === "signedIn" ? (auth.user.full_name ?? "").trim().split(/\s+/)[0] : "";
  const data = overview.data;
  return (
    <Screen
      eyebrow={data ? monthLabel(data.month.year, data.month.month) : " "}
      title={firstName ? `Hi, ${firstName}` : "Home"}
      right={
        <View style={styles.headerButtons}>
          <HideAmountsButton />
          <SettingsButton />
        </View>
      }
      refreshing={overview.refreshing}
      onRefresh={() => void overview.refresh()}
    >
      {overview.error ? <Notice text={overview.error} onRetry={() => void overview.reload()} /> : null}
      {data ? (
        <Loaded data={data} />
      ) : overview.loading ? (
        <>
          <Skeleton height={190} />
          <Skeleton height={230} />
          <Skeleton height={160} />
        </>
      ) : null}
    </Screen>
  );
}

function Loaded({ data }: { data: Overview }) {
  const theme = useTheme();
  const money = useMoney();
  const m = data.month;
  const left = m.income - m.spent - m.planned;
  const empty = m.income === 0 && m.expense_count === 0 && data.series.every((s) => s.income === 0 && s.expenses === 0);

  const colors = useCategoryColors();
  const categories = m.categories.filter((c) => c.amount > 0).slice(0, 6);
  const months = data.series.slice(-6).map((s) => ({ label: MONTHS[s.month - 1].slice(0, 3), name: monthLabel(s.year, s.month), income: s.income, expenses: s.expenses }));
  const expenseColor = theme.series[1];

  if (empty) {
    return (
      <Card>
        <Empty icon="spark" title="Nothing here yet" text="Add your first expense with the + button. Recurring bills, income, accounts and categories are on the Control tab." />
      </Card>
    );
  }

  // Days of the month along the bottom; this month stops at today.
  const days = Math.max(m.days_in_month, m.prev_cumulative.length, m.cumulative.length);
  const pad = (values: number[]) => Array.from({ length: days }, (_, i) => (i < values.length ? values[i] : null));

  return (
    <>
      <Standing data={data} />

      <Card>
        <Text style={{ color: theme.text2, fontSize: 14 }}>Left this month</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[styles.hero, { color: left < 0 ? theme.down : theme.text }, NUM]}>
          {money.round(left)}
        </Text>
        <Text style={{ color: theme.text2, fontSize: 14, lineHeight: 20, marginBottom: 14 }}>
          {left < 0 ? "More is going out than coming in this month." : "What comes in, minus what is paid and what is still to pay."}
        </Text>
        <SplitBar income={m.income} spent={m.spent} planned={m.planned} theme={theme} />
        <View style={styles.stats}>
          <Stat label="Income" value={money.round(m.income)} />
          <Stat label="Spent" value={money.round(m.spent)} />
          <Stat label={`To pay (${m.unpaid_count})`} value={money.round(m.planned)} />
        </View>
      </Card>

      {m.unpaid.length ? (
        <Card>
          <CardTitle note={money.round(m.planned)}>Still to pay</CardTitle>
          <ToPay lines={m.unpaid} />
        </Card>
      ) : null}

      <Card>
        <CardTitle note={m.prev_spent > 0 ? `${signedPercent(m.prev_spent ? ((m.projected_spend - m.prev_spent) / m.prev_spent) * 100 : null)} vs last month` : undefined}>Spending pace</CardTitle>
        <LineChart
          series={[
            { label: "This month", color: expenseColor, values: pad(m.cumulative), area: true },
            { label: "Last month", color: theme.text3, values: pad(m.prev_cumulative), dashed: true },
          ]}
          caption={(index) => `Day ${index + 1}`}
          format={money.round}
          ticks={[
            { index: 0, label: "1" },
            { index: Math.floor(days / 2), label: String(Math.floor(days / 2) + 1) },
            { index: days - 1, label: String(days) },
          ]}
        />
        <Text style={{ color: theme.text2, fontSize: 14, lineHeight: 20, marginTop: 10 }}>
          At this pace, with what is still to pay, the month ends at about <Text style={[{ color: theme.text, fontWeight: "600" }, NUM]}>{money.round(m.projected_spend)}</Text>.
        </Text>
      </Card>

      <Health data={data} />

      {categories.length ? (
        <Card>
          <CardTitle note="Paid so far">Where it went</CardTitle>
          <CategoryBars
            rows={categories.map((c) => ({ id: c.id, name: c.name, amount: c.amount, usual: c.avg3, color: colors.get(c.id) ?? theme.seriesOther }))}
            format={money.round}
            usualLabel="A usual full month (average of the last three)"
          />
        </Card>
      ) : null}

      {months.some((s) => s.income > 0 || s.expenses > 0) ? (
        <Card>
          <CardTitle>The last six months</CardTitle>
          <PairedColumns months={months} format={money.round} />
        </Card>
      ) : null}

      {data.insights.length ? (
        <Card>
          <CardTitle>Worth knowing</CardTitle>
          <View style={{ gap: 14 }}>
            {data.insights.map((insight) => (
              <InsightRow key={insight.kind} insight={insight} theme={theme} />
            ))}
          </View>
        </Card>
      ) : null}

      {m.recent.length ? (
        <Card>
          <CardTitle>Latest</CardTitle>
          {m.recent.slice(0, 5).map((line, index) => (
            <View key={line.id}>
              {index ? <Divider /> : null}
              <View style={styles.row}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ color: theme.text, fontSize: 16 }}>
                    {line.subcategory_name ?? line.category_name}
                  </Text>
                  <Text numberOfLines={1} style={{ color: theme.text2, fontSize: 13 }}>
                    {dayLabel(line.date)} · {line.subcategory_name ? line.category_name : (line.account_name ?? "")}
                  </Text>
                </View>
                <Text style={[{ color: theme.text, fontSize: 16, fontWeight: "600" }, NUM]}>{money.money(line.amount)}</Text>
              </View>
            </View>
          ))}
        </Card>
      ) : null}
    </>
  );
}

/** A quiet line at the foot of a card that opens Setup on one of its parts. */
function SettingsButton() {
  const theme = useTheme();
  return <RoundButton icon="gear" label="Settings" onPress={() => openSettings("home")} theme={theme} />;
}

function SetupLink({ label, tab }: { label: string; tab: "bills" | "income" }) {
  const theme = useTheme();
  return (
    <Pressable onPress={() => openControl(tab)} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} style={({ pressed }) => [styles.setupLink, { borderTopColor: theme.border, opacity: pressed ? 0.6 : 1 }]}>
      <Text style={{ color: theme.accentText, fontSize: 15, fontWeight: "600", flex: 1 }}>{label}</Text>
      <Icon name="right" size={16} color={theme.accentText} strokeWidth={2.2} />
    </Pressable>
  );
}

/**
 * The standing figures, at the top because they are the first thing to know:
 * not one month, but what the recurring income and bills add up to, and what
 * the savings and investments are worth in total.
 */
function Standing({ data }: { data: Overview }) {
  const money = useMoney();
  const r = data.recurring;
  const w = data.wealth.summary;
  const net = r.income_total - r.expense_total;
  return (
    <>
      <Card>
        <CardTitle note="From recurring income and bills">Every month</CardTitle>
        <View style={styles.standing}>
          <Stat label="Monthly income" value={money.round(r.income_total)} detail={`${r.income_count} ${r.income_count === 1 ? "source" : "sources"}`} />
          <Stat label="Recurring bills" value={money.round(r.expense_total)} detail={`${r.expense_count} a month`} />
          <Stat label="Net monthly" value={money.round(net)} tone={net < 0 ? "down" : undefined} detail="After bills" />
        </View>
        <SetupLink label="Change recurring bills and income" tab="bills" />
      </Card>
      {w.account_count > 0 ? (
        <Card>
          <CardTitle note="In total">Savings and investments</CardTitle>
          <View style={styles.standing}>
            <Stat label="Investments" value={money.round(w.investment_value ?? 0)} detail={w.total_invested > 0 ? `${money.round(w.total_invested)} put in` : undefined} />
            <Stat label="Savings" value={money.round(w.total_buffer ?? 0)} detail={data.health.buffer_months === null ? undefined : `${data.health.buffer_months} months of spending`} />
          </View>
          <View style={[styles.standing, { marginTop: 14 }]}>
            <Stat label="Investment return" value={money.signed(w.total_profit_loss)} tone={w.total_profit_loss >= 0 ? "up" : "down"} detail={signedPercent(w.profit_loss_percentage, 1)} />
            <Stat label="Net worth" value={money.round(w.total_value)} />
          </View>
        </Card>
      ) : null}
      {data.wealth.portfolios ? <Portfolios portfolios={data.wealth.portfolios} /> : null}
    </>
  );
}

/** Income as one bar, split into what is paid, what is still to pay and what is left. */
function SplitBar({ income, spent, planned, theme }: { income: number; spent: number; planned: number; theme: Theme }) {
  const total = Math.max(income, spent + planned, 1);
  const parts = [
    { key: "Spent", value: spent, color: theme.series[1], opacity: 1 },
    { key: "To pay", value: planned, color: theme.series[1], opacity: 0.45 },
    { key: "Left", value: Math.max(0, income - spent - planned), color: theme.accent, opacity: 1 },
  ].filter((part) => part.value > 0);
  return (
    <View accessible accessibilityLabel={`Of your income, ${percent((spent / total) * 100)} is spent and ${percent((planned / total) * 100)} is still to pay.`}>
      <View style={{ flexDirection: "row", gap: 2, height: 10, borderRadius: 5, overflow: "hidden", backgroundColor: theme.surface2 }}>
        {parts.map((part) => (
          <View key={part.key} style={{ flex: part.value / total, backgroundColor: part.color, opacity: part.opacity }} />
        ))}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 2, marginTop: 8 }}>
        {parts.map((part) => (
          <View key={part.key} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: part.color, opacity: part.opacity }} />
            <Text style={{ color: theme.text2, fontSize: 13 }}>{part.key}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** The unpaid bills, each with a circle that marks it paid. */
function ToPay({ lines }: { lines: ExpenseLine[] }) {
  const theme = useTheme();
  const money = useMoney();
  const [all, setAll] = useState(false);
  const [paying, setPaying] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const shown = all ? lines : lines.slice(0, 4);

  const pay = async (line: ExpenseLine) => {
    if (paying.includes(line.id)) return;
    setPaying((ids) => [...ids, line.id]);
    setError(null);
    try {
      await updateExpense(line.id, { status: true });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      dataChanged();
    } catch {
      setError("Could not mark that as paid. Try again.");
      setPaying((ids) => ids.filter((id) => id !== line.id));
    }
  };

  return (
    <View>
      {shown.map((line, index) => {
        const busy = paying.includes(line.id);
        return (
          <View key={line.id}>
            {index ? <Divider /> : null}
            <View style={styles.row}>
              <Pressable
                onPress={() => void pay(line)}
                accessibilityRole="button"
                accessibilityLabel={`Mark ${line.subcategory_name ?? line.category_name} as paid`}
                hitSlop={10}
                style={[styles.check, { borderColor: busy ? theme.accent : theme.borderStrong, backgroundColor: busy ? theme.accent : "transparent" }]}
              >
                {busy ? <Icon name="check" size={16} color={theme.accentInk} strokeWidth={2.6} /> : null}
              </Pressable>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ color: theme.text, fontSize: 16 }}>
                  {line.subcategory_name ?? line.category_name}
                </Text>
                <Text numberOfLines={1} style={{ color: theme.text2, fontSize: 13 }}>
                  {dayLabel(line.date)}
                  {line.account_name ? ` · ${line.account_name}` : ""}
                </Text>
              </View>
              <Text style={[{ color: theme.text, fontSize: 16, fontWeight: "600" }, NUM]}>{money.money(line.amount)}</Text>
            </View>
          </View>
        );
      })}
      {error ? <Text style={{ color: theme.down, fontSize: 14, marginTop: 6 }}>{error}</Text> : null}
      {lines.length > 4 ? (
        <Pressable onPress={() => setAll(!all)} accessibilityRole="button" hitSlop={8} style={{ paddingTop: 10 }}>
          <Text style={{ color: theme.accentText, fontSize: 15, fontWeight: "600" }}>{all ? "Show fewer" : `Show all ${lines.length}`}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Health({ data }: { data: Overview }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const h = data.health;
  const color = h.score >= 70 ? theme.accent : h.score >= 45 ? theme.warning : theme.critical;
  const word = h.score >= 80 ? "In great shape" : h.score >= 60 ? "On solid ground" : h.score >= 40 ? "Room to improve" : "Needs attention";
  return (
    <Card>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`Money health ${h.score} out of 100. ${word}. ${open ? "Hide" : "Show"} what it is made of.`}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
          <Ring value={h.score} color={color} size={84}>
            <Text style={[{ color: theme.text, fontSize: 26, fontWeight: "700" }, NUM]}>{h.score}</Text>
          </Ring>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.text2, fontSize: 14 }}>Money health</Text>
            <Text style={{ color: theme.text, fontSize: 19, fontWeight: "600", marginTop: 2 }}>{word}</Text>
            <Text style={{ color: theme.text2, fontSize: 13, lineHeight: 18, marginTop: 2 }}>
              {h.savings_rate === null ? "Out of 100" : `Saving ${percent(h.savings_rate)} of income`}
            </Text>
          </View>
          <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
            <Icon name="down" size={20} color={theme.text2} />
          </View>
        </View>
      </Pressable>
      {open ? (
        <View style={{ gap: 14, marginTop: 16 }}>
          {h.parts.map((part) => (
            <View key={part.key}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12, marginBottom: 6 }}>
                <Text style={{ color: theme.text, fontSize: 15, flex: 1 }}>{part.label}</Text>
                <Text style={[{ color: theme.text2, fontSize: 14 }, NUM]}>
                  {Math.round(part.points)} of {part.max}
                </Text>
              </View>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.surface2 }}>
                <View style={{ width: `${Math.max(0, Math.min(100, (part.points / part.max) * 100))}%`, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />
              </View>
              <Text style={{ color: theme.text2, fontSize: 13, lineHeight: 18, marginTop: 6 }}>{part.hint}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

function InsightRow({ insight, theme }: { insight: Insight; theme: Theme }) {
  const money = useMoney();
  const detail = insight.detail
    .replace("{amount}", insight.amount !== undefined ? money.round(insight.amount) : "")
    .replace("{goal}", insight.goal !== undefined ? money.round(insight.goal) : "")
    .replace("{percent}", insight.percent !== undefined ? percent(insight.percent) : "");
  const tint = insight.tone === "good" ? theme.up : insight.tone === "bad" ? theme.down : insight.tone === "warn" ? theme.warning : theme.text2;
  const soft = insight.tone === "bad" ? theme.criticalSoft : insight.tone === "warn" ? theme.warningSoft : insight.tone === "good" ? theme.accentSoft : theme.surface2;
  return (
    <View style={{ flexDirection: "row", gap: 12 }}>
      <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: soft, alignItems: "center", justifyContent: "center" }}>
        <Icon name={TONE_ICON[insight.tone] ?? "spark"} size={16} color={tint} strokeWidth={2.1} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.text, fontSize: 15, fontWeight: "600" }}>{insight.title}</Text>
        <Text style={[{ color: theme.text2, fontSize: 14, lineHeight: 20, marginTop: 1 }, NUM]}>{detail}</Text>
      </View>
    </View>
  );
}


const styles = StyleSheet.create({
  hero: { fontSize: 44, lineHeight: 52, fontWeight: "700", letterSpacing: -1.4, marginTop: 2 },
  stats: { flexDirection: "row", gap: 12, marginTop: 16 },
  standing: { flexDirection: "row", gap: 12 },
  headerButtons: { flexDirection: "row", alignItems: "center", gap: 8 },
  setupLink: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 14, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingVertical: 8 },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: "center", justifyContent: "center" },
});
