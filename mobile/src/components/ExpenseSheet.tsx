import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Icon } from "@/components/Icon";
import { Popup, PopupActions, PopupTitle } from "@/components/Sheet";
import { Chip, Notice, useMoney } from "@/components/ui";
import { describeError } from "@/lib/api";
import { confirmDestructive } from "@/lib/confirm";
import { createExpense, deleteExpense, loadChoices, subcategoryOf, updateExpense, type Account, type Category, type Expense } from "@/lib/data";
import { dayLabel, isoDate, parseAmount, parseISODate } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import { useCategoryColors } from "@/lib/useCategoryColors";
import { dataChanged } from "@/lib/useLoad";

/** What the sheet is asked to do: add a new expense (optionally in a given month) or change one. */
export type ExpenseRequest = { expense?: Expense; date?: string };

let choicesCache: { categories: Category[]; accounts: Account[] } | null = null;
/** Forget the saved lists of categories and accounts (on sign-out: the next user has their own). */
export function forgetChoices(): void {
  choicesCache = null;
}

function shiftDay(date: string, days: number): string {
  const d = parseISODate(date);
  d.setDate(d.getDate() + days);
  return isoDate(d);
}

/**
 * Add or change an expense: the amount first and large, then where it
 * belongs. The last account used is remembered while the app is open.
 */
let lastAccountId: number | null = null;

export function ExpenseSheet({ request, onClose }: { request: ExpenseRequest | null; onClose: () => void }) {
  return request ? <ExpenseForm key={request.expense?.id ?? "new"} request={request} onClose={onClose} /> : null;
}

function ExpenseForm({ request, onClose }: { request: ExpenseRequest; onClose: () => void }) {
  const theme = useTheme();
  const money = useMoney();
  const editing = request.expense ?? null;
  const [choices, setChoices] = useState(choicesCache);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [amount, setAmount] = useState(editing?.amount != null ? String(editing.amount).replace(".", money.decimal) : "");
  const [categoryId, setCategoryId] = useState<number | null>(editing?.category_id ?? null);
  const [subcategoryId, setSubcategoryId] = useState<number | null>(editing?.subcategory_id ?? null);
  const [accountId, setAccountId] = useState<number | null>(editing?.account_id ?? lastAccountId);
  const [date, setDate] = useState(editing?.date?.slice(0, 10) ?? request.date ?? isoDate());
  const [paid, setPaid] = useState(editing ? editing.status : true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadChoices()
      .then((loaded) => {
        choicesCache = loaded;
        if (!cancelled) setChoices(loaded);
      })
      .catch((err) => {
        if (!cancelled && !choicesCache) setLoadError(describeError(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // With one account there is nothing to choose.
  useEffect(() => {
    if (accountId === null && choices?.accounts.length === 1) setAccountId(choices.accounts[0].id);
  }, [accountId, choices]);

  const colors = useCategoryColors();
  const category = choices?.categories.find((c) => c.id === categoryId) ?? null;
  const subcategories = category?.subcategories ?? [];
  const value = parseAmount(amount);
  const ready = value !== null && value > 0 && categoryId !== null && accountId !== null;
  const today = isoDate();

  const save = async () => {
    if (!ready || busy || value === null || categoryId === null || accountId === null) return;
    setBusy(true);
    setError(null);
    try {
      const input = { date, amount: value, category_id: categoryId, subcategory_id: subcategoryId, account_id: accountId, status: paid };
      if (editing) await updateExpense(editing.id, input);
      else await createExpense(input);
      lastAccountId = accountId;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      dataChanged();
      onClose();
    } catch (err) {
      setError(describeError(err));
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!editing || busy) return;
    const label = subcategoryOf(editing) ?? editing.category_name ?? "this expense";
    if (!(await confirmDestructive("Delete this expense?", `${label}, ${money.money(editing.amount ?? 0)}. This cannot be undone.`, "Delete"))) return;
    setBusy(true);
    try {
      await deleteExpense(editing.id);
      dataChanged();
      onClose();
    } catch (err) {
      setError(describeError(err));
      setBusy(false);
    }
  };

  return (
    <Popup
      visible
      onClose={onClose}
      placement="bottom"
      footer={<PopupActions theme={theme} actionLabel={editing ? "Save" : "Add expense"} onCancel={onClose} onAction={() => void save()} busy={busy} disabled={!ready} />}
    >
      <View style={styles.head}>
        <PopupTitle theme={theme}>{editing ? "Change expense" : "New expense"}</PopupTitle>
        {editing ? (
          <Pressable onPress={() => void remove()} accessibilityRole="button" accessibilityLabel="Delete this expense" hitSlop={8} style={[styles.round, { backgroundColor: theme.criticalSoft }]}>
            <Icon name="trash" size={19} color={theme.down} />
          </Pressable>
        ) : null}
      </View>

      <View style={[styles.amountBox, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
        <TextInput
          value={amount}
          onChangeText={setAmount}
          placeholder="0"
          placeholderTextColor={theme.text3}
          keyboardType="decimal-pad"
          autoFocus={!editing}
          accessibilityLabel={`Amount in ${money.symbol}`}
          style={[styles.amount, { color: theme.text }]}
          maxLength={12}
        />
        <Text style={{ color: theme.text2, fontSize: 20, fontWeight: "500" }}>{money.symbol}</Text>
      </View>

      {loadError ? <Notice text={loadError} /> : null}
      {!choices && !loadError ? <ActivityIndicator color={theme.text2} style={{ marginVertical: 24 }} /> : null}

      {choices ? (
        <>
          <Text style={[styles.label, { color: theme.text2 }]}>Category</Text>
          {choices.categories.length ? (
            <View style={styles.wrap}>
              {choices.categories.map((c) => (
                <Chip
                  key={c.id}
                  label={c.name}
                  dot={colors.get(c.id)}
                  selected={c.id === categoryId}
                  onPress={() => {
                    setCategoryId(c.id);
                    if (c.id !== categoryId) setSubcategoryId(null);
                  }}
                />
              ))}
            </View>
          ) : (
            <Text style={{ color: theme.text2, fontSize: 15, lineHeight: 21 }}>There are no categories yet. Add them on the website under Setup.</Text>
          )}

          {subcategories.length ? (
            <>
              <Text style={[styles.label, { color: theme.text2 }]}>What exactly (optional)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.line}>
                {subcategories.map((sub) => (
                  <Chip key={sub.id} label={sub.name} selected={sub.id === subcategoryId} onPress={() => setSubcategoryId(sub.id === subcategoryId ? null : sub.id)} />
                ))}
              </ScrollView>
            </>
          ) : null}

          <Text style={[styles.label, { color: theme.text2 }]}>Paid from</Text>
          {choices.accounts.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.line}>
              {choices.accounts.map((account) => (
                <Chip key={account.id} label={account.name} selected={account.id === accountId} onPress={() => setAccountId(account.id)} />
              ))}
            </ScrollView>
          ) : (
            <Text style={{ color: theme.text2, fontSize: 15, lineHeight: 21 }}>There are no payment accounts yet. Add one on the website under Setup.</Text>
          )}

          <Text style={[styles.label, { color: theme.text2 }]}>When</Text>
          <View style={[styles.dateRow, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
            <Pressable onPress={() => setDate(shiftDay(date, -1))} accessibilityRole="button" accessibilityLabel="The day before" hitSlop={6} style={styles.dateStep}>
              <Icon name="left" size={20} color={theme.text} />
            </Pressable>
            <Pressable onPress={() => setDate(today)} accessibilityRole="button" accessibilityLabel={`${dayLabel(date)}. Tap for today`} style={{ flex: 1, alignItems: "center" }}>
              <Text style={{ color: theme.text, fontSize: 16, fontWeight: "600" }}>{dayLabel(date)}</Text>
            </Pressable>
            <Pressable onPress={() => setDate(shiftDay(date, 1))} accessibilityRole="button" accessibilityLabel="The day after" hitSlop={6} style={styles.dateStep}>
              <Icon name="right" size={20} color={theme.text} />
            </Pressable>
          </View>

          <View style={styles.paidRow}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontSize: 16 }}>Already paid</Text>
              <Text style={{ color: theme.text2, fontSize: 13, lineHeight: 18 }}>Off means it is planned and still to pay.</Text>
            </View>
            <Switch value={paid} onValueChange={setPaid} trackColor={{ true: theme.accent, false: theme.surface3 }} accessibilityLabel="Already paid" />
          </View>
        </>
      ) : null}

      {error ? <Notice text={error} /> : null}
    </Popup>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12 },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  amountBox: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 20, borderWidth: 1, paddingHorizontal: 18, height: 76 },
  amount: { flex: 1, fontSize: 40, fontWeight: "700", letterSpacing: -1, fontVariant: ["tabular-nums"], paddingVertical: 0, minWidth: 0 },
  label: { fontSize: 13, fontWeight: "600", marginTop: 16, marginBottom: 8 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  line: { gap: 8, paddingRight: 4 },
  dateRow: { flexDirection: "row", alignItems: "center", height: 48, borderRadius: 24, borderWidth: 1, paddingHorizontal: 6 },
  dateStep: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  paidRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 16, marginBottom: 4 },
});
