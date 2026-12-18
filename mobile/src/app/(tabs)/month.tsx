import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { CategoryBars } from "@/components/charts";
import { ExpenseRow } from "@/components/ExpenseRow";
import { ExpenseSheet, type ExpenseRequest } from "@/components/ExpenseSheet";
import { Icon } from "@/components/Icon";
import { IncomeSheet, type IncomeRequest } from "@/components/IncomeSheet";
import { MoneyFlows, SplitBar } from "@/components/MoneyFlows";
import { MonthPicker } from "@/components/MonthPicker";
import { Button, Card, CardTitle, Divider, Empty, Notice, NUM, RoundButton, Screen, Skeleton, Stat, useMoney } from "@/components/ui";
import { describeError } from "@/lib/api";
import { fillMonth, loadAccounts, loadMonth, loadMonthTotals, subcategoryOf, type Account, type Expense, type MonthData } from "@/lib/data";
import { buildFlows } from "@/lib/flows";
import { openControl } from "@/lib/nav";
import { dayLabel, isoDate, MONTHS, shiftMonth } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import { useCategoryColors } from "@/lib/useCategoryColors";
import { dataChanged, useLoad } from "@/lib/useLoad";

const NO_ACCOUNTS: Account[] = [];

export default function MonthScreen() {
  const theme = useTheme();
  const now = new Date();
  const [at, setAt] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 });
  const month = useLoad(() => loadMonth(at.year, at.month), `month-${at.year}-${at.month}`);
  // What every month adds up to, for the month picker. Without it the picker still works, with empty tiles.
  const totals = useLoad(loadMonthTotals, "month-totals");
  // Which account tops up which. Without it the flows still show, each account under its own owner.
  const accounts = useLoad(loadAccounts, "accounts");
  const [picking, setPicking] = useState(false);
  const isNow = at.year === now.getFullYear() && at.month === now.getMonth() + 1;
  const ready = month.data && (accounts.data || !accounts.loading);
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
      {ready && month.data ? (
        <Loaded data={month.data} accounts={accounts.data ?? NO_ACCOUNTS} year={at.year} month={at.month} isNow={isNow} />
      ) : month.loading || accounts.loading ? (
        <>
          <Skeleton height={120} />
          <Skeleton height={260} />
          <Skeleton height={220} />
        </>
      ) : null}
    </Screen>
  );
}

function Loaded({ data, accounts, year, month, isNow }: { data: MonthData; accounts: Account[]; year: number; month: number; isNow: boolean }) {
  const theme = useTheme();
  const money = useMoney();
  const [request, setRequest] = useState<ExpenseRequest | null>(null);
  const [filling, setFilling] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [byCategory, setByCategory] = useState(false);
  const [incomeRequest, setIncomeRequest] = useState<IncomeRequest | null>(null);

  const { expenses, incomes } = data;
  const flows = useMemo(() => buildFlows(expenses, incomes, accounts), [expenses, incomes, accounts]);
  const income = data.income_total?.total ?? flows.in;
  const out = flows.out;
  const left = income - out;

  const colors = useCategoryColors();

  const categories = useMemo(() => {
    const byId = new Map<number, { id: number; name: string; amount: number }>();
    for (const e of expenses) {
      const row = byId.get(e.category_id) ?? { id: e.category_id, name: e.category_name ?? "Other", amount: 0 };
      row.amount += e.amount ?? 0;
      byId.set(e.category_id, row);
    }
    return [...byId.values()].filter((row) => row.amount > 0).sort((a, b) => b.amount - a.amount);
  }, [expenses]);

  const days = useMemo(() => {
    const byDay = new Map<string, Expense[]>();
    for (const e of [...expenses].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id))) {
      const key = e.date.slice(0, 10);
      byDay.set(key, [...(byDay.get(key) ?? []), e]);
    }
    return [...byDay.entries()];
  }, [expenses]);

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
  const diff = out - prev;
  // A new expense lands in the month on screen: today in this month, otherwise its first day.
  const newDate = isNow ? isoDate() : `${year}-${String(month).padStart(2, "0")}-01`;
  const nothing = expenses.length === 0 && incomes.length === 0;
  const accountName = (id: number | null | undefined) => (id == null ? null : (accounts.find((account) => account.id === id)?.name ?? null));

  return (
    <>
      <Card>
        <View style={styles.stats}>
          <Stat label="Income" value={money.round(income)} />
          <Stat label="Going out" value={money.round(out)} />
          <Stat label="Left" value={money.round(left)} tone={left < 0 ? "down" : undefined} />
        </View>
        {income > 0 || out > 0 ? (
          <View style={{ marginTop: 14 }}>
            <SplitBar income={income} out={out} theme={theme} />
          </View>
        ) : null}
        {prev > 0 && !nothing ? (
          <Text style={[{ color: theme.text2, fontSize: 14, lineHeight: 20, marginTop: 12 }, NUM]}>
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
          <MoneyFlows flows={flows} onEdit={(expense) => setRequest({ expense })} />

          {categories.length ? (
            <Card>
              <Pressable
                onPress={() => setByCategory((shown) => !shown)}
                accessibilityRole="button"
                accessibilityState={{ expanded: byCategory }}
                aria-expanded={byCategory}
                accessibilityLabel={`By category, ${categories.length}. ${byCategory ? "Hide" : "Show"}`}
                hitSlop={8}
                style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
              >
                <View style={styles.fold}>
                  <Text style={{ color: theme.text, fontSize: 16, fontWeight: "600", flex: 1 }}>By category</Text>
                  <Text style={[{ color: theme.text2, fontSize: 14 }, NUM]}>{categories.length}</Text>
                  <View style={{ transform: [{ rotate: byCategory ? "180deg" : "0deg" }] }}>
                    <Icon name="down" size={18} color={theme.text2} />
                  </View>
                </View>
                {byCategory ? null : (
                  <View style={styles.shares}>
                    {categories.map((c) => (
                      <View key={c.id} style={{ flex: Math.max(c.amount / out, 0.012), height: 8, borderRadius: 4, backgroundColor: colors.get(c.id) ?? theme.seriesOther }} />
                    ))}
                  </View>
                )}
              </Pressable>
              {byCategory ? (
                <View style={{ marginTop: 14 }}>
                  <CategoryBars
                    rows={categories.map((c) => ({ ...c, usual: data.comparison?.by_category?.[String(c.id)]?.avg3, color: colors.get(c.id) ?? theme.seriesOther }))}
                    format={money.round}
                    usualLabel="A usual month (average of the three before)"
                  />
                </View>
              ) : null}
            </Card>
          ) : null}

          <Card>
            <CardTitle note={`${expenses.length}`}>Expenses</CardTitle>
            {days.length ? (
              days.map(([day, list], dayIndex) => (
                <View key={day} style={dayIndex ? { marginTop: 14 } : null}>
                  <View style={[styles.day, { backgroundColor: theme.surface2 }]}>
                    <Text style={{ color: theme.text2, fontSize: 13, fontWeight: "600" }}>{dayLabel(day)}</Text>
                    {list.length > 1 ? <Text style={[{ color: theme.text2, fontSize: 13 }, NUM]}>{money.round(list.reduce((sum, e) => sum + (e.amount ?? 0), 0))}</Text> : null}
                  </View>
                  {list.map((expense, index) => (
                    <View key={expense.id}>
                      {index ? (
                        <View style={{ marginLeft: 50 }}>
                          <Divider />
                        </View>
                      ) : null}
                      <ExpenseRow
                        expense={expense}
                        color={colors.get(expense.category_id) ?? theme.seriesOther}
                        under={[subcategoryOf(expense) ? expense.category_name : null, expense.account?.name].filter(Boolean).join(" · ")}
                        onPress={() => setRequest({ expense })}
                      />
                    </View>
                  ))}
                </View>
              ))
            ) : (
              <Text style={{ color: theme.text2, fontSize: 15, lineHeight: 21, paddingVertical: 18, textAlign: "center" }}>No expenses in this month yet.</Text>
            )}
          </Card>

          {incomes.length ? (
            <Card>
              <CardTitle note={money.round(income)}>Income</CardTitle>
              {incomes.map((item, index) => {
                const lands = accountName(item.account_id);
                return (
                  <View key={item.id}>
                    {index ? <Divider /> : null}
                    <Pressable
                      onPress={() => setIncomeRequest({ income: item })}
                      accessibilityRole="button"
                      accessibilityLabel={`${item.source_name}, ${money.money(item.amount)}${lands ? `, on ${lands}` : ""}. Change`}
                      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
                    >
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text numberOfLines={1} style={{ color: theme.text, fontSize: 16, lineHeight: 21, fontWeight: "500" }}>
                          {item.source_name}
                        </Text>
                        {lands || item.is_one_time ? (
                          <Text numberOfLines={1} style={{ color: theme.text2, fontSize: 13, lineHeight: 17 }}>
                            {[item.is_one_time ? "One-off" : null, lands ? `On ${lands}` : null].filter(Boolean).join(" · ")}
                          </Text>
                        ) : null}
                      </View>
                      <Text style={[{ color: theme.text, fontSize: 16, fontWeight: "600" }, NUM]}>{money.money(item.amount)}</Text>
                      <Icon name="right" size={16} color={theme.text3} />
                    </Pressable>
                  </View>
                );
              })}
            </Card>
          ) : null}

          <View style={{ gap: 8 }}>
            <Button label="Add income" kind="quiet" icon="plus" onPress={() => setIncomeRequest({})} />
            <Button label="Add recurring bills and income" kind="quiet" icon="repeat" onPress={() => void fill()} busy={filling} />
            {note ? <Text style={{ color: theme.text2, fontSize: 14, textAlign: "center" }}>{note}</Text> : null}
            <Pressable onPress={() => openControl("bills")} accessibilityRole="button" hitSlop={8} style={({ pressed }) => [styles.link, { opacity: pressed ? 0.6 : 1 }]}>
              <Text style={{ color: theme.accentText, fontSize: 15, fontWeight: "600" }}>Change what recurs every month</Text>
              <Icon name="right" size={16} color={theme.accentText} strokeWidth={2.2} />
            </Pressable>
          </View>
        </>
      )}

      <ExpenseSheet request={request} onClose={() => setRequest(null)} />
      <IncomeSheet request={incomeRequest} year={year} month={month} accounts={accounts} onClose={() => setIncomeRequest(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: "row", gap: 12 },
  fold: { flexDirection: "row", alignItems: "center", gap: 8 },
  shares: { flexDirection: "row", gap: 2, marginTop: 12 },
  day: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingVertical: 8 },
  link: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 8 },
});
