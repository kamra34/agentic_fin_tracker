import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { CategoryBars } from "@/components/charts";
import { ExpenseSheet, type ExpenseRequest } from "@/components/ExpenseSheet";
import { Icon } from "@/components/Icon";
import { MonthPicker } from "@/components/MonthPicker";
import { Button, Card, CardTitle, Divider, Empty, Notice, NUM, RoundButton, Screen, Segmented, Skeleton, Stat, useMoney } from "@/components/ui";
import { describeError } from "@/lib/api";
import { fillMonth, loadMonth, loadMonthTotals, subcategoryOf, updateExpense, type Expense, type MonthData } from "@/lib/data";
import { dayLabel, isoDate, MONTHS, shiftMonth } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import { useCategoryColors } from "@/lib/useCategoryColors";
import { dataChanged, useLoad } from "@/lib/useLoad";

type Filter = "all" | "open" | "paid";
const FILTERS = [
  { value: "all", label: "All" },
  { value: "open", label: "To pay" },
  { value: "paid", label: "Paid" },
] as const;

export default function MonthScreen() {
  const theme = useTheme();
  const now = new Date();
  const [at, setAt] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 });
  const month = useLoad(() => loadMonth(at.year, at.month), `month-${at.year}-${at.month}`);
  // What every month adds up to, for the month picker. Without it the picker still works, with empty tiles.
  const totals = useLoad(loadMonthTotals, "month-totals");
  const [picking, setPicking] = useState(false);
  const isNow = at.year === now.getFullYear() && at.month === now.getMonth() + 1;
  return (
    <Screen
      eyebrow={isNow ? `This month · ${at.year}` : String(at.year)}
      title={MONTHS[at.month - 1]}
      onTitlePress={() => setPicking(true)}
      titleHint="Opens the month picker"
      right={
        <View style={{ flexDirection: "row", gap: 8 }}>
          <RoundButton icon="left" label="The month before" onPress={() => setAt(shiftMonth(at.year, at.month, -1))} theme={theme} />
          <RoundButton icon="right" label="The month after" onPress={() => setAt(shiftMonth(at.year, at.month, 1))} theme={theme} />
        </View>
      }
      refreshing={month.refreshing}
      onRefresh={() => void month.refresh()}
    >
      <MonthPicker visible={picking} value={at} totals={totals.data} onPick={setAt} onClose={() => setPicking(false)} />
      {month.error ? <Notice text={month.error} onRetry={() => void month.reload()} /> : null}
      {month.data ? (
        <Loaded data={month.data} year={at.year} month={at.month} isNow={isNow} />
      ) : month.loading ? (
        <>
          <Skeleton height={120} />
          <Skeleton height={220} />
          <Skeleton height={260} />
        </>
      ) : null}
    </Screen>
  );
}

function Loaded({ data, year, month, isNow }: { data: MonthData; year: number; month: number; isNow: boolean }) {
  const theme = useTheme();
  const money = useMoney();
  const [filter, setFilter] = useState<Filter>("all");
  const [request, setRequest] = useState<ExpenseRequest | null>(null);
  const [filling, setFilling] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Paid marks that were tapped and are on their way to the server: id → the new state. */
  const [pending, setPending] = useState<Record<number, boolean>>({});

  const expenses = useMemo(() => data.expenses.map((e) => (e.id in pending ? { ...e, status: pending[e.id] } : e)), [data.expenses, pending]);
  const income = data.income_total?.total ?? data.incomes.reduce((sum, i) => sum + i.amount, 0);
  const spent = expenses.filter((e) => e.status).reduce((sum, e) => sum + (e.amount ?? 0), 0);
  const planned = expenses.filter((e) => !e.status).reduce((sum, e) => sum + (e.amount ?? 0), 0);
  const left = income - spent - planned;

  const colors = useCategoryColors();

  const categories = useMemo(() => {
    const byId = new Map<number, { id: number; name: string; amount: number }>();
    for (const e of expenses) {
      if (!e.status) continue;
      const row = byId.get(e.category_id) ?? { id: e.category_id, name: e.category_name ?? "Other", amount: 0 };
      row.amount += e.amount ?? 0;
      byId.set(e.category_id, row);
    }
    return [...byId.values()].sort((a, b) => b.amount - a.amount);
  }, [expenses]);

  const days = useMemo(() => {
    const shown = expenses.filter((e) => (filter === "all" ? true : filter === "paid" ? e.status : !e.status));
    const byDay = new Map<string, Expense[]>();
    for (const e of [...shown].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id))) {
      const key = e.date.slice(0, 10);
      byDay.set(key, [...(byDay.get(key) ?? []), e]);
    }
    return [...byDay.entries()];
  }, [expenses, filter]);

  const toggle = async (expense: Expense) => {
    const next = !expense.status;
    setPending((current) => ({ ...current, [expense.id]: next }));
    setError(null);
    void Haptics.selectionAsync().catch(() => {});
    try {
      await updateExpense(expense.id, { status: next });
      dataChanged();
    } catch (err) {
      setError(describeError(err));
    } finally {
      // The fresh list has the saved state; until it arrives the row keeps what was tapped.
      setTimeout(() => setPending(({ [expense.id]: _done, ...rest }) => rest), 600);
    }
  };

  const fill = async () => {
    setFilling(true);
    setError(null);
    setNote(null);
    try {
      const added = await fillMonth(year, month);
      setNote(added ? `Added ${added} from your recurring bills and income.` : "Everything recurring is already in this month.");
      if (added) dataChanged();
    } catch (err) {
      setError(describeError(err));
    } finally {
      setFilling(false);
    }
  };

  const prev = data.comparison?.prev_total ?? 0;
  const diff = spent + planned - prev;
  // A new expense lands in the month on screen: today in this month, otherwise its first day.
  const newDate = isNow ? isoDate() : `${year}-${String(month).padStart(2, "0")}-01`;
  const nothing = data.expenses.length === 0 && data.incomes.length === 0;

  return (
    <>
      <Card>
        <View style={styles.stats}>
          <Stat label="Income" value={money.round(income)} />
          <Stat label="Spent" value={money.round(spent)} />
        </View>
        <View style={[styles.stats, { marginTop: 14 }]}>
          <Stat label="To pay" value={money.round(planned)} />
          <Stat label="Left" value={money.round(left)} tone={left < 0 ? "down" : undefined} />
        </View>
        {prev > 0 && !nothing ? (
          <Text style={[{ color: theme.text2, fontSize: 14, lineHeight: 20, marginTop: 14 }, NUM]}>
            {diff === 0 ? "The same as the month before." : `${money.round(Math.abs(diff))} ${diff > 0 ? "more" : "less"} going out than the month before.`}
          </Text>
        ) : null}
      </Card>

      {error ? <Notice text={error} /> : null}

      {nothing ? (
        <Card>
          <Empty icon="month" title="Nothing in this month yet" text="Copy in your recurring bills and income, or add an expense by hand.">
            <View style={{ gap: 10, alignSelf: "stretch", marginTop: 8 }}>
              <Button label="Add recurring bills and income" icon="repeat" onPress={() => void fill()} busy={filling} />
              <Button label="Add an expense" kind="quiet" icon="plus" onPress={() => setRequest({ date: newDate })} />
            </View>
            {note ? <Text style={{ color: theme.text2, fontSize: 14, textAlign: "center", marginTop: 4 }}>{note}</Text> : null}
          </Empty>
        </Card>
      ) : (
        <>
          {categories.length ? (
            <Card>
              <CardTitle note="Paid">By category</CardTitle>
              <CategoryBars
                rows={categories.map((c) => ({ ...c, usual: data.comparison?.by_category?.[String(c.id)]?.avg3, color: colors.get(c.id) ?? theme.seriesOther }))}
                format={money.round}
                usualLabel="A usual month (average of the three before)"
              />
            </Card>
          ) : null}

          <Card>
            <CardTitle note={`${data.expenses.length}`}>Expenses</CardTitle>
            <Segmented options={FILTERS} value={filter} onChange={setFilter} />
            {days.length ? (
              days.map(([day, list]) => (
                <View key={day}>
                  <Text style={[styles.day, { color: theme.text2 }]}>{dayLabel(day)}</Text>
                  {list.map((expense, index) => {
                    const name = subcategoryOf(expense) ?? expense.category_name ?? "Expense";
                    const under = [subcategoryOf(expense) ? expense.category_name : null, expense.account?.name].filter(Boolean).join(" · ");
                    return (
                      <View key={expense.id}>
                        {index ? <Divider /> : null}
                        <View style={styles.row}>
                          <Pressable
                            onPress={() => void toggle(expense)}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: expense.status }}
                            accessibilityLabel={`${name} paid`}
                            hitSlop={10}
                            style={[styles.check, { borderColor: expense.status ? theme.accent : theme.borderStrong, backgroundColor: expense.status ? theme.accent : "transparent" }]}
                          >
                            {expense.status ? <Icon name="check" size={16} color={theme.accentInk} strokeWidth={2.6} /> : null}
                          </Pressable>
                          <Pressable
                            onPress={() => setRequest({ expense })}
                            accessibilityRole="button"
                            accessibilityLabel={`${name}, ${money.money(expense.amount ?? 0)}, ${expense.status ? "paid" : "to pay"}. Change`}
                            style={({ pressed }) => [styles.rowBody, { opacity: pressed ? 0.6 : 1 }]}
                          >
                            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.get(expense.category_id) ?? theme.seriesOther }} />
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text numberOfLines={1} style={{ color: theme.text, fontSize: 16 }}>
                                {name}
                              </Text>
                              {under ? (
                                <Text numberOfLines={1} style={{ color: theme.text2, fontSize: 13 }}>
                                  {under}
                                </Text>
                              ) : null}
                            </View>
                            <Text style={[{ color: expense.status ? theme.text : theme.text2, fontSize: 16, fontWeight: "600" }, NUM]}>{money.money(expense.amount ?? 0)}</Text>
                          </Pressable>
                        </View>
                      </View>
                    );
                  })}
                </View>
              ))
            ) : (
              <Text style={{ color: theme.text2, fontSize: 15, lineHeight: 21, paddingVertical: 18, textAlign: "center" }}>
                {filter === "open" ? "Nothing left to pay this month." : filter === "paid" ? "Nothing is marked paid yet." : "No expenses in this month yet."}
              </Text>
            )}
          </Card>

          {data.incomes.length ? (
            <Card>
              <CardTitle note={money.round(income)}>Income</CardTitle>
              {data.incomes.map((item, index) => (
                <View key={item.id}>
                  {index ? <Divider /> : null}
                  <View style={[styles.row, { minHeight: 48 }]}>
                    <Text numberOfLines={1} style={{ color: theme.text, fontSize: 16, flex: 1 }}>
                      {item.source_name}
                    </Text>
                    <Text style={[{ color: theme.text, fontSize: 16, fontWeight: "600" }, NUM]}>{money.money(item.amount)}</Text>
                  </View>
                </View>
              ))}
            </Card>
          ) : null}

          <View style={{ gap: 8 }}>
            <Button label="Add recurring bills and income" kind="quiet" icon="repeat" onPress={() => void fill()} busy={filling} />
            {note ? <Text style={{ color: theme.text2, fontSize: 14, textAlign: "center" }}>{note}</Text> : null}
          </View>
        </>
      )}

      <ExpenseSheet request={request} onClose={() => setRequest(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: "row", gap: 12 },
  day: { fontSize: 13, fontWeight: "600", marginTop: 16, marginBottom: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 },
  rowBody: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, minHeight: 56 },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: "center", justifyContent: "center" },
});
