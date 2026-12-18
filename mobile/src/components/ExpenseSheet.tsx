import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Appear } from "@/components/assistant/Orb";
import { soft } from "@/components/assistant/Turn";
import { Icon } from "@/components/Icon";
import { Popup, PopupActions, PopupTitle } from "@/components/Sheet";
import { Chip, Notice, useMoney } from "@/components/ui";
import { describeError } from "@/lib/api";
import { confirmDestructive } from "@/lib/confirm";
import { createExpense, deleteExpense, lastAccountUsed, loadChoices, rememberAccount, subcategoryOf, updateExpense, type Choices, type Expense } from "@/lib/data";
import { dayLabel, isoDate, parseAmount, parseISODate } from "@/lib/format";
import { useTheme, type Theme } from "@/lib/theme";
import { useCategoryColors } from "@/lib/useCategoryColors";
import { dataChanged } from "@/lib/useLoad";

/** What the sheet is asked to do: add a new expense (optionally in a given month) or change one. */
export type ExpenseRequest = { expense?: Expense; date?: string };

let choicesCache: Choices | null = null;

/** How many categories are offered before "Show all": the most used ones. */
const FIRST_CATEGORIES = 6;

/** A name that can be given to an expense with one tap: a subcategory, or a name typed before. */
type NamePick = { key: string; name: string; categoryId: number; subcategoryId: number | null; count: number };

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Forget the saved lists of categories and accounts (on sign-out: the next user has their own). */
export function forgetChoices(): void {
  choicesCache = null;
  rememberAccount(null);
}

function shiftDay(date: string, days: number): string {
  const d = parseISODate(date);
  d.setDate(d.getDate() + days);
  return isoDate(d);
}

/**
 * Add or change an expense: the amount first and large, then what it was and
 * where it belongs. The choices used most often are offered first, and a
 * choice that has been made folds down to one line. The last account used is
 * remembered while the app is open.
 */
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
  // What the expense is called: the name of its subcategory, or one typed by hand.
  const [name, setName] = useState(editing ? (subcategoryOf(editing) ?? "") : "");
  const [accountId, setAccountId] = useState<number | null>(editing?.account_id ?? lastAccountUsed());
  const [categoryOpen, setCategoryOpen] = useState(!editing);
  const [allCategories, setAllCategories] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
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

  // A new expense starts on the account used last, or else the one used most (the list has that one first).
  useEffect(() => {
    if (accountId === null && choices?.accounts.length) setAccountId(choices.accounts[0].id);
  }, [accountId, choices]);

  const colors = useCategoryColors();
  const category = choices?.categories.find((c) => c.id === categoryId) ?? null;
  const account = choices?.accounts.find((a) => a.id === accountId) ?? null;

  // Every name on offer: the subcategories set up on the website, and the names typed by hand in the past year.
  const picks = useMemo<NamePick[]>(() => {
    if (!choices) return [];
    const used = new Map(choices.usage.subcategories.map((entry) => [entry.id, entry.count]));
    const all: NamePick[] = [];
    for (const c of choices.categories) for (const sub of c.subcategories ?? []) all.push({ key: `s${sub.id}`, name: sub.name, categoryId: c.id, subcategoryId: sub.id, count: used.get(sub.id) ?? 0 });
    for (const typed of choices.usage.names) {
      if (!choices.categories.some((c) => c.id === typed.category_id)) continue;
      if (all.some((pick) => pick.categoryId === typed.category_id && same(pick.name, typed.name))) continue;
      all.push({ key: `n${typed.category_id}:${typed.name}`, name: typed.name, categoryId: typed.category_id, subcategoryId: null, count: typed.count });
    }
    return all.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [choices]);

  const typed = name.trim();
  const isChosen = (pick: NamePick) => pick.categoryId === categoryId && same(pick.name, typed);
  // Still typing (the text is not one of the names of the chosen category): offer what matches, from any category.
  const searching = typed !== "" && !picks.some(isChosen);
  const offered = ((): NamePick[] => {
    if (searching) {
      const q = typed.toLowerCase();
      const rank = (pick: NamePick) => (pick.name.toLowerCase().startsWith(q) ? 0 : 2) + (pick.categoryId === categoryId ? 0 : 1);
      const matches = picks
        .filter((pick) => pick.name.toLowerCase().includes(q))
        .sort((x, y) => rank(x) - rank(y))
        .slice(0, 6);
      // After the matches, the chosen category's own names, so one of those is still a tap away.
      return [...matches, ...picks.filter((pick) => pick.categoryId === categoryId && !matches.includes(pick)).slice(0, 8)];
    }
    if (categoryId !== null) return picks.filter((pick) => pick.categoryId === categoryId).slice(0, 14);
    return picks.filter((pick) => pick.count > 0).slice(0, 6);
  })();

  const tick = () => void Haptics.selectionAsync().catch(() => {});

  const typeName = (text: string) => {
    setName(text);
    setSubcategoryId(category?.subcategories?.find((sub) => same(sub.name, text))?.id ?? null);
  };

  const chooseName = (pick: NamePick) => {
    tick();
    if (isChosen(pick)) {
      setName("");
      setSubcategoryId(null);
      return;
    }
    setCategoryId(pick.categoryId);
    setSubcategoryId(pick.subcategoryId);
    setName(pick.name);
    setCategoryOpen(false);
  };

  const chooseCategory = (id: number) => {
    tick();
    setCategoryOpen(false);
    setAllCategories(false);
    if (id === categoryId) return;
    const next = choices?.categories.find((c) => c.id === id);
    const match = next?.subcategories?.find((sub) => same(sub.name, name));
    // A name that belonged to the old category does not come along; one typed by hand does.
    if (subcategoryId !== null && !match) setName("");
    setSubcategoryId(match?.id ?? null);
    setCategoryId(id);
  };

  const value = parseAmount(amount);
  const ready = value !== null && value > 0 && categoryId !== null && accountId !== null;
  const today = isoDate();

  const save = async () => {
    if (!ready || busy || value === null || categoryId === null || accountId === null) return;
    setBusy(true);
    setError(null);
    try {
      const input = { date, amount: value, category_id: categoryId, subcategory_id: subcategoryId, subcategory: subcategoryId === null ? typed || null : null, account_id: accountId, status: paid };
      if (editing) await updateExpense(editing.id, input);
      else await createExpense(input);
      rememberAccount(accountId);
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
          <View style={[styles.nameBox, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
            <Icon name="pen" size={18} color={theme.text3} />
            <TextInput
              value={name}
              onChangeText={typeName}
              placeholder="What was it? (optional)"
              placeholderTextColor={theme.text3}
              accessibilityLabel="Name"
              autoCapitalize="sentences"
              autoCorrect={false}
              returnKeyType="done"
              maxLength={50}
              style={[styles.name, { color: theme.text }]}
            />
            {name ? (
              <Pressable onPress={() => typeName("")} accessibilityRole="button" accessibilityLabel="Clear the name" hitSlop={10} style={[styles.clear, { backgroundColor: theme.surface3 }]}>
                <Icon name="close" size={13} color={theme.text2} strokeWidth={2.4} />
              </Pressable>
            ) : null}
          </View>
          {offered.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginTop: 8 }} contentContainerStyle={styles.line}>
              {offered.map((pick) => {
                const elsewhere = pick.categoryId !== categoryId;
                const where = elsewhere ? choices.categories.find((c) => c.id === pick.categoryId)?.name : undefined;
                return <Chip key={pick.key} label={where ? `${pick.name} · ${where}` : pick.name} dot={elsewhere ? colors.get(pick.categoryId) : undefined} selected={isChosen(pick)} onPress={() => chooseName(pick)} />;
              })}
            </ScrollView>
          ) : null}
          {searching && typed.length > 1 && !picks.some((pick) => pick.name.toLowerCase().includes(typed.toLowerCase())) ? (
            <Text style={{ color: theme.text3, fontSize: 12.5, lineHeight: 17, marginTop: 6, marginLeft: 4 }}>A new name. It will be offered again next time.</Text>
          ) : null}

          <Text style={[styles.label, { color: theme.text2 }]}>Category</Text>
          {!choices.categories.length ? (
            <Text style={{ color: theme.text2, fontSize: 15, lineHeight: 21 }}>There are no categories yet. Add them on the website under Setup.</Text>
          ) : category && !categoryOpen ? (
            <Folded theme={theme} title={category.name} mark={<Dot color={colors.get(category.id) ?? theme.seriesOther} />} label={`Category: ${category.name}. Change`} onPress={() => setCategoryOpen(true)} />
          ) : (
            <Appear>
              <Tiles
                items={allCategories || choices.categories.length <= FIRST_CATEGORIES + 2 ? choices.categories : choices.categories.slice(0, FIRST_CATEGORIES)}
                render={(c) => <Tile key={c.id} theme={theme} title={c.name} mark={<Dot color={colors.get(c.id) ?? theme.seriesOther} />} selected={c.id === categoryId} onPress={() => chooseCategory(c.id)} />}
              />
              {choices.categories.length > FIRST_CATEGORIES + 2 ? (
                <Pressable onPress={() => setAllCategories(!allCategories)} accessibilityRole="button" hitSlop={8} style={({ pressed }) => [styles.more, { opacity: pressed ? 0.6 : 1 }]}>
                  <Text style={{ color: theme.accentText, fontSize: 14.5, fontWeight: "600" }}>{allCategories ? "Show the most used" : `Show all ${choices.categories.length}`}</Text>
                  <Icon name={allCategories ? "up" : "down"} size={15} color={theme.accentText} strokeWidth={2.4} />
                </Pressable>
              ) : null}
            </Appear>
          )}

          <Text style={[styles.label, { color: theme.text2 }]}>Paid from</Text>
          {!choices.accounts.length ? (
            <Text style={{ color: theme.text2, fontSize: 15, lineHeight: 21 }}>There are no payment accounts yet. Add one on the website under Setup.</Text>
          ) : account && !accountOpen ? (
            <Folded
              theme={theme}
              title={account.name}
              detail={account.owner_name ?? undefined}
              mark={<Initial theme={theme} text={account.owner_name || account.name} />}
              label={`Paid from ${account.name}. Change`}
              onPress={choices.accounts.length > 1 ? () => setAccountOpen(true) : undefined}
            />
          ) : (
            <Appear>
              <Tiles
                items={choices.accounts}
                render={(a) => (
                  <Tile
                    key={a.id}
                    theme={theme}
                    title={a.name}
                    detail={a.owner_name ?? undefined}
                    mark={<Initial theme={theme} text={a.owner_name || a.name} on={a.id === accountId} />}
                    selected={a.id === accountId}
                    onPress={() => {
                      tick();
                      setAccountId(a.id);
                      setAccountOpen(false);
                    }}
                  />
                )}
              />
            </Appear>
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

/** A category's colour, as a mark and never as the colour of words. */
function Dot({ color }: { color: string }) {
  return (
    <View style={[styles.mark, { backgroundColor: soft(color, 0.18) }]}>
      <View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: color }} />
    </View>
  );
}

/** The first letter of whose account it is. */
function Initial({ theme, text, on = false }: { theme: Theme; text: string; on?: boolean }) {
  return (
    <View style={[styles.mark, { backgroundColor: on ? theme.accentSoft : theme.surface3 }]}>
      <Text maxFontSizeMultiplier={1.2} style={{ color: on ? theme.accentText : theme.text2, fontSize: 12, fontWeight: "700" }}>
        {text.trim().charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

/** A choice that has been made, on one line. Tapping it brings the choices back. */
function Folded({ theme, title, detail, mark, label, onPress }: { theme: Theme; title: string; detail?: string; mark: ReactNode; label: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.folded, { backgroundColor: theme.surface2, borderColor: theme.border, opacity: pressed ? 0.7 : 1 }]}>
      {mark}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: theme.text, fontSize: 16, fontWeight: "600" }}>
          {title}
        </Text>
        {detail ? (
          <Text numberOfLines={1} style={{ color: theme.text2, fontSize: 12.5, lineHeight: 16 }}>
            {detail}
          </Text>
        ) : null}
      </View>
      {onPress ? (
        <>
          <Text style={{ color: theme.accentText, fontSize: 14.5, fontWeight: "600" }}>Change</Text>
          <Icon name="down" size={15} color={theme.accentText} strokeWidth={2.4} />
        </>
      ) : null}
    </Pressable>
  );
}

/** Choices two to a row, each as wide as the other. */
function Tiles<T>({ items, render }: { items: T[]; render: (item: T) => ReactNode }) {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return (
    <View style={{ gap: 8 }}>
      {rows.map((row, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 8 }}>
          {row.map(render)}
          {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ))}
    </View>
  );
}

function Tile({ theme, title, detail, mark, selected, onPress }: { theme: Theme; title: string; detail?: string; mark: ReactNode; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${title}, ${detail}` : title}
      accessibilityState={{ selected }}
      style={({ pressed }) => [styles.tile, { backgroundColor: selected ? theme.accentSoft : theme.surface2, borderColor: selected ? theme.accent : theme.border, opacity: pressed ? 0.7 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] }]}
    >
      {mark}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.85} style={{ color: theme.text, fontSize: 14, lineHeight: 18, fontWeight: selected ? "600" : "500" }}>
          {title}
        </Text>
        {detail ? (
          <Text numberOfLines={1} style={{ color: theme.text2, fontSize: 12, lineHeight: 15 }}>
            {detail}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  nameBox: { flexDirection: "row", alignItems: "center", gap: 10, height: 50, borderRadius: 16, borderWidth: 1, paddingLeft: 14, paddingRight: 10, marginTop: 10 },
  name: { flex: 1, minWidth: 0, fontSize: 16, paddingVertical: 0 },
  clear: { width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  mark: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  folded: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, borderRadius: 16, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 8 },
  tile: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8, minHeight: 52, borderRadius: 16, borderWidth: 1, paddingHorizontal: 9, paddingVertical: 8 },
  more: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 40, marginTop: 4 },
  head: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12 },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  amountBox: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 20, borderWidth: 1, paddingHorizontal: 18, height: 76 },
  amount: { flex: 1, fontSize: 40, fontWeight: "700", letterSpacing: -1, fontVariant: ["tabular-nums"], paddingVertical: 0, minWidth: 0 },
  label: { fontSize: 13, fontWeight: "600", marginTop: 16, marginBottom: 8 },
  line: { gap: 8, paddingRight: 4 },
  dateRow: { flexDirection: "row", alignItems: "center", height: 48, borderRadius: 24, borderWidth: 1, paddingHorizontal: 6 },
  dateStep: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  paidRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 16, marginBottom: 4 },
});
