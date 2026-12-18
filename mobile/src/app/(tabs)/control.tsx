import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { soft } from "@/components/assistant/Turn";
import { AmountField, RemoveLink, Select, TextField, Label } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { Popup, PopupActions, PopupTitle } from "@/components/Sheet";
import { SavingsAccountForm, savingsTypeName } from "@/components/SavingsAccountForm";
import { Button, Card, Chip, Divider, Notice, NUM, RoundButton, Screen, Skeleton, useMoney } from "@/components/ui";
import { describeError } from "@/lib/api";
import { confirmDestructive } from "@/lib/confirm";
import { loadSavings, type SavingsAccount } from "@/lib/data";
import { parseAmount } from "@/lib/format";
import { openSettings } from "@/lib/nav";
import {
  createCategory,
  createSub,
  deleteBill,
  deleteCategory,
  deleteIncomeSource,
  deletePayAccount,
  deleteSub,
  loadBills,
  loadCategoryStats,
  loadIncomeSources,
  loadPayAccounts,
  renameCategory,
  renameSub,
  saveBill,
  saveIncomeSource,
  savePayAccount,
  type Bill,
  type CategoryStats,
  type IncomeSource,
  type PayAccount,
  type Sub,
} from "@/lib/setup";
import { useTheme, type Theme } from "@/lib/theme";
import { useCategoryColors } from "@/lib/useCategoryColors";
import { dataChanged, useLoad } from "@/lib/useLoad";

const TABS = [
  { value: "bills", label: "Bills" },
  { value: "income", label: "Income" },
  { value: "accounts", label: "Accounts" },
  { value: "categories", label: "Categories" },
  { value: "savings", label: "Savings" },
] as const;
type Tab = (typeof TABS)[number]["value"];

const LEAD: Record<Tab, string> = {
  bills: "What comes back every month: rent, loans, insurance, subscriptions. \u201cAdd recurring\u201d on a month copies them in.",
  income: "Salaries and other income that arrives every month. A one-off, such as a bonus, is added on the month itself.",
  accounts: "The cards and bank accounts your expenses are paid from. The Month screen shows how much each one needs.",
  categories: "What expenses are filed under, and the names inside each category.",
  savings: "Savings and investment accounts. What each is worth is recorded on the Wealth tab.",
};

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const editable = (value: number, decimal: string) => String(value).replace(".", decimal);
const saved = () => {
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  dataChanged();
};

/**
 * Control: everything the months are built from, in one place. The recurring
 * bills, the income that arrives every month, the payment accounts, the
 * categories and the savings accounts. The same things as the website's
 * Control page, with the same server calls.
 */
export default function ControlScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ tab?: string; at?: string }>();
  const asked = TABS.some((t) => t.value === params.tab) ? (params.tab as Tab) : null;
  // The part chosen here stands until another screen asks for a part (a new `at`).
  const [chosen, setChosen] = useState<{ tab: Tab; at: string | undefined }>({ tab: asked ?? "bills", at: params.at });
  const tab = chosen.at === params.at ? chosen.tab : (asked ?? chosen.tab);

  return (
    <Screen eyebrow="What your months are built from" title="Control" right={<RoundButton icon="gear" label="Settings" onPress={() => openSettings("control")} theme={theme} />}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.partsScroll} contentContainerStyle={styles.parts} accessibilityRole="radiogroup">
        {TABS.map((item) => {
          const on = item.value === tab;
          return (
            <Pressable
              key={item.value}
              onPress={() => setChosen({ tab: item.value, at: params.at })}
              accessibilityRole="radio"
              aria-checked={on}
              accessibilityState={{ checked: on }}
              accessibilityLabel={item.label}
              style={[styles.part, { backgroundColor: on ? theme.accentSoft : theme.surface, borderColor: on ? "transparent" : theme.border }]}
            >
              <Text style={{ color: on ? theme.accentText : theme.text2, fontSize: 14.5, fontWeight: on ? "700" : "500" }}>{item.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Text style={{ color: theme.text2, fontSize: 14.5, lineHeight: 20 }}>{LEAD[tab]}</Text>
      {tab === "bills" ? <Bills /> : tab === "income" ? <Incomes /> : tab === "accounts" ? <Accounts /> : tab === "categories" ? <Categories /> : <Savings />}
    </Screen>
  );
}

/* ------------------------------------------------------------------ shared pieces */

function Loading({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  return error ? (
    <Notice text={error} onRetry={onRetry} />
  ) : (
    <>
      <Skeleton height={64} />
      <Skeleton height={260} />
    </>
  );
}

/** The figure at the top of a list, with the button that adds to it. */
function Summary({ theme, figure, text, addLabel, onAdd }: { theme: Theme; figure?: string; text: string; addLabel: string; onAdd: () => void }) {
  return (
    <Card>
      {figure ? <Text style={[{ color: theme.text, fontSize: 28, lineHeight: 34, fontWeight: "700", letterSpacing: -0.6 }, NUM]}>{figure}</Text> : null}
      <Text style={{ color: theme.text2, fontSize: 14, lineHeight: 20, marginBottom: 14, marginTop: figure ? 2 : 0 }}>{text}</Text>
      <Button label={addLabel} icon="plus" onPress={onAdd} />
    </Card>
  );
}

function ListRow({ theme, mark, title, under, amount, label, onPress }: { theme: Theme; mark?: ReactNode; title: string; under?: string; amount?: string; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}>
      {mark}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: theme.text, fontSize: 16, lineHeight: 21, fontWeight: "500" }}>
          {title}
        </Text>
        {under ? (
          <Text numberOfLines={1} style={{ color: theme.text2, fontSize: 13, lineHeight: 17 }}>
            {under}
          </Text>
        ) : null}
      </View>
      {amount ? <Text style={[{ color: theme.text, fontSize: 16, fontWeight: "600" }, NUM]}>{amount}</Text> : null}
      <Icon name="right" size={16} color={theme.text3} />
    </Pressable>
  );
}

function Mark({ theme, text, color }: { theme: Theme; text?: string; color?: string }) {
  return (
    <View style={[styles.mark, { backgroundColor: color ? soft(color, theme.dark ? 0.22 : 0.16) : theme.surface3 }]}>
      {color ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} /> : <Text style={{ color: theme.text2, fontSize: 14, fontWeight: "700" }}>{(text ?? "").trim().charAt(0).toUpperCase()}</Text>}
    </View>
  );
}

/** Runs a save or a removal for a form: one at a time, with the server's words when it fails. */
function useAction(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (work: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
      saved();
      onDone();
    } catch (err) {
      setError(describeError(err));
      setBusy(false);
    }
  };
  return { busy, error, run };
}

function FormError({ text }: { text: string | null }) {
  return text ? (
    <View style={{ marginTop: 14 }}>
      <Notice text={text} />
    </View>
  ) : null;
}

/* ------------------------------------------------------------------ recurring bills */

function Bills() {
  const theme = useTheme();
  const money = useMoney();
  const colors = useCategoryColors();
  const bills = useLoad(loadBills, "setup-bills");
  const [open, setOpen] = useState<Bill | "new" | null>(null);
  if (!bills.data) return <Loading error={bills.error} onRetry={() => void bills.reload()} />;

  const total = bills.data.reduce((sum, bill) => sum + bill.amount, 0);
  const groups = new Map<number, { id: number; name: string; total: number; list: Bill[] }>();
  for (const bill of bills.data) {
    const group = groups.get(bill.category_id) ?? { id: bill.category_id, name: bill.category_name ?? "No category", total: 0, list: [] };
    group.total += bill.amount;
    group.list.push(bill);
    groups.set(bill.category_id, group);
  }
  const sections = [...groups.values()].sort((a, b) => b.total - a.total);

  return (
    <>
      <Summary
        theme={theme}
        figure={bills.data.length ? money.round(total) : undefined}
        text={bills.data.length ? `a month across ${count(bills.data.length, "bill")}, or ${money.round(total * 12)} a year.` : "Add them once and start every month with one tap."}
        addLabel="New recurring bill"
        onAdd={() => setOpen("new")}
      />
      {sections.map((section) => (
        <Card key={section.id}>
          <View style={styles.group}>
            <View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: colors.get(section.id) ?? theme.seriesOther }} />
            <Text accessibilityRole="header" numberOfLines={1} style={{ color: theme.text, fontSize: 15, fontWeight: "600", flex: 1 }}>
              {section.name}
            </Text>
            <Text style={[{ color: theme.text2, fontSize: 14 }, NUM]}>{money.round(section.total)}</Text>
          </View>
          {section.list
            .sort((a, b) => b.amount - a.amount)
            .map((bill, index) => (
              <View key={bill.id}>
                {index ? <Divider /> : null}
                <ListRow
                  theme={theme}
                  title={bill.name}
                  under={[bill.subcategory_name, bill.account_name ?? "No account set"].filter(Boolean).join(" · ")}
                  amount={money.round(bill.amount)}
                  label={`${bill.name}, ${money.round(bill.amount)} a month. Change`}
                  onPress={() => setOpen(bill)}
                />
              </View>
            ))}
        </Card>
      ))}
      {open ? <BillForm key={open === "new" ? "new" : open.id} bill={open === "new" ? null : open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

const accountOptions = (accounts: PayAccount[] | null, none: string) => [{ value: null as number | null, label: none }, ...(accounts ?? []).map((a) => ({ value: a.id as number | null, label: a.name, detail: a.owner_name }))];

function BillForm({ bill, onClose }: { bill: Bill | null; onClose: () => void }) {
  const theme = useTheme();
  const money = useMoney();
  const categories = useLoad(loadCategoryStats, "setup-categories");
  const accounts = useLoad(loadPayAccounts, "setup-accounts");
  const [name, setName] = useState(bill?.name ?? "");
  const [amount, setAmount] = useState(bill ? editable(bill.amount, money.decimal) : "");
  const [categoryId, setCategoryId] = useState<number | null>(bill?.category_id ?? null);
  const [subId, setSubId] = useState<number | null>(bill?.subcategory_id ?? null);
  const [accountId, setAccountId] = useState<number | null>(bill?.account_id ?? null);
  const action = useAction(onClose);
  const value = parseAmount(amount);
  const ready = name.trim().length > 0 && value !== null && value >= 0 && categoryId !== null;
  const subs = categories.data?.find((c) => c.id === categoryId)?.subcategories ?? [];

  const save = () => {
    if (!ready || value === null || categoryId === null) return;
    void action.run(() => saveBill(bill?.id ?? null, { name: name.trim(), amount: value, category_id: categoryId, subcategory_id: subId, account_id: accountId }));
  };
  const remove = async () => {
    if (!bill) return;
    if (await confirmDestructive(`Remove ${bill.name}?`, "It is no longer copied into new months. Expenses already recorded are not touched.", "Remove")) void action.run(() => deleteBill(bill.id));
  };

  return (
    <Popup visible onClose={onClose} placement="bottom" footer={<PopupActions theme={theme} actionLabel={bill ? "Save" : "Add bill"} onCancel={onClose} onAction={save} busy={action.busy} disabled={!ready} />}>
      <PopupTitle theme={theme} detail={bill ? "A new amount applies to months you fill in from now on. Months already filled in keep theirs." : "Copied into a month when you add recurring bills."}>
        {bill ? "Change recurring bill" : "New recurring bill"}
      </PopupTitle>
      <TextField label="Name" value={name} onChange={setName} placeholder="For example Rent" />
      <AmountField label="Amount a month" value={amount} onChange={setAmount} symbol={money.symbol} />
      <Select
        label="Category"
        value={categoryId}
        options={(categories.data ?? []).map((c) => ({ value: c.id as number | null, label: c.name }))}
        onChange={(next) => {
          setCategoryId(next);
          setSubId(null);
        }}
      />
      {subs.length ? <Select label="Subcategory" value={subId} options={[{ value: null as number | null, label: "None" }, ...subs.map((s) => ({ value: s.id as number | null, label: s.name }))]} onChange={setSubId} /> : null}
      <Select label="Paid from" value={accountId} options={accountOptions(accounts.data, "Not set")} onChange={setAccountId} />
      <FormError text={action.error} />
      {bill ? <RemoveLink label="Remove this bill" onPress={() => void remove()} busy={action.busy} /> : null}
    </Popup>
  );
}

/* ------------------------------------------------------------------ income */

function Incomes() {
  const theme = useTheme();
  const money = useMoney();
  const sources = useLoad(loadIncomeSources, "setup-income");
  const accounts = useLoad(loadPayAccounts, "setup-accounts");
  const [open, setOpen] = useState<IncomeSource | "new" | null>(null);
  if (!sources.data) return <Loading error={sources.error} onRetry={() => void sources.reload()} />;

  const list = [...sources.data].sort((a, b) => b.current_amount - a.current_amount);
  const total = list.reduce((sum, source) => sum + source.current_amount, 0);
  return (
    <>
      <Summary
        theme={theme}
        figure={list.length ? money.round(total) : undefined}
        text={list.length ? `a month from ${count(list.length, "source")}.` : "Add your salary so each month knows what comes in."}
        addLabel="New income source"
        onAdd={() => setOpen("new")}
      />
      {list.length ? (
        <Card>
          {list.map((source, index) => {
            const account = accounts.data?.find((a) => a.id === source.account_id);
            return (
              <View key={source.id}>
                {index ? <Divider /> : null}
                <ListRow
                  theme={theme}
                  mark={<Mark theme={theme} text={source.source_name} />}
                  title={source.source_name}
                  under={account ? `Lands on ${account.name}` : "No account set"}
                  amount={money.round(source.current_amount)}
                  label={`${source.source_name}, ${money.round(source.current_amount)} a month. Change`}
                  onPress={() => setOpen(source)}
                />
              </View>
            );
          })}
        </Card>
      ) : null}
      {open ? <IncomeForm key={open === "new" ? "new" : open.id} source={open === "new" ? null : open} accounts={accounts.data} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function IncomeForm({ source, accounts, onClose }: { source: IncomeSource | null; accounts: PayAccount[] | null; onClose: () => void }) {
  const theme = useTheme();
  const money = useMoney();
  const [name, setName] = useState(source?.source_name ?? "");
  const [amount, setAmount] = useState(source ? editable(source.current_amount, money.decimal) : "");
  const [accountId, setAccountId] = useState<number | null>(source?.account_id ?? null);
  const action = useAction(onClose);
  const value = parseAmount(amount);
  const ready = name.trim().length > 0 && value !== null && value >= 0;

  const save = () => {
    if (!ready || value === null) return;
    void action.run(() => saveIncomeSource(source?.id ?? null, { source_name: name.trim(), current_amount: value, account_id: accountId }));
  };
  const remove = async () => {
    if (!source) return;
    if (await confirmDestructive(`Remove ${source.source_name}?`, "It is no longer copied into new months. Income already recorded is not touched.", "Remove")) void action.run(() => deleteIncomeSource(source.id));
  };

  return (
    <Popup visible onClose={onClose} placement="bottom" footer={<PopupActions theme={theme} actionLabel={source ? "Save" : "Add source"} onCancel={onClose} onAction={save} busy={action.busy} disabled={!ready} />}>
      <PopupTitle theme={theme} detail={source ? "A new amount applies to months you fill in from now on." : "Income that arrives every month, such as a salary."}>
        {source ? "Change income source" : "New income source"}
      </PopupTitle>
      <TextField label="Source" value={name} onChange={setName} placeholder="For example Salary" />
      <AmountField label="Amount a month" value={amount} onChange={setAmount} symbol={money.symbol} />
      <Select label="Lands on" value={accountId} options={accountOptions(accounts, "Not set")} onChange={setAccountId} />
      <FormError text={action.error} />
      {source ? <RemoveLink label="Remove this source" onPress={() => void remove()} busy={action.busy} /> : null}
    </Popup>
  );
}

/* ------------------------------------------------------------------ payment accounts */

function Accounts() {
  const theme = useTheme();
  const money = useMoney();
  const accounts = useLoad(loadPayAccounts, "setup-accounts");
  const [open, setOpen] = useState<PayAccount | "new" | null>(null);
  if (!accounts.data) return <Loading error={accounts.error} onRetry={() => void accounts.reload()} />;

  const list = [...accounts.data].sort((a, b) => a.owner_name.localeCompare(b.owner_name) || a.name.localeCompare(b.name));
  return (
    <>
      <Summary theme={theme} text={list.length ? `${count(list.length, "account")}. Say which account tops up which, and the Month screen counts it for the right person.` : "You need at least one before recording expenses."} addLabel="New account" onAdd={() => setOpen("new")} />
      {list.length ? (
        <Card>
          {list.map((account, index) => {
            const source = list.find((other) => other.id === account.funded_by_account_id);
            return (
              <View key={account.id}>
                {index ? <Divider /> : null}
                <ListRow
                  theme={theme}
                  mark={<Mark theme={theme} text={account.name} />}
                  title={account.name}
                  under={[account.owner_name, source ? `topped up from ${source.name}` : null, count(account.expense_count, "expense")].filter(Boolean).join(" · ")}
                  label={`${account.name}, ${account.owner_name}${source ? `, topped up from ${source.name}` : ""}, ${money.round(account.total_amount)} paid in all. Change`}
                  onPress={() => setOpen(account)}
                />
              </View>
            );
          })}
        </Card>
      ) : null}
      {open ? <AccountForm key={open === "new" ? "new" : open.id} account={open === "new" ? null : open} accounts={list} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function AccountForm({ account, accounts, onClose }: { account: PayAccount | null; accounts: PayAccount[]; onClose: () => void }) {
  const theme = useTheme();
  const owners = [...new Set(accounts.map((a) => a.owner_name.trim()).filter(Boolean))];
  const [name, setName] = useState(account?.name ?? "");
  const [owner, setOwner] = useState(account?.owner_name ?? owners[0] ?? "");
  const [fundedBy, setFundedBy] = useState<number | null>(account?.funded_by_account_id ?? null);
  const action = useAction(onClose);
  const ready = name.trim().length > 0 && owner.trim().length > 0;
  // An account that is itself topped up cannot top up another one: the chain stays one step long.
  const sources = accounts.filter((a) => a.id !== account?.id && (a.funded_by_account_id === null || a.id === fundedBy));

  const save = () => {
    if (!ready) return;
    void action.run(() => savePayAccount(account?.id ?? null, { name: name.trim(), owner_name: owner.trim(), funded_by_account_id: fundedBy }));
  };
  const remove = async () => {
    if (!account) return;
    if (await confirmDestructive(`Delete ${account.name}?`, "Only an account with no expenses can be deleted.", "Delete")) void action.run(() => deletePayAccount(account.id));
  };

  return (
    <Popup visible onClose={onClose} placement="bottom" footer={<PopupActions theme={theme} actionLabel={account ? "Save" : "Add account"} onCancel={onClose} onAction={save} busy={action.busy} disabled={!ready} />}>
      <PopupTitle theme={theme}>{account ? "Change account" : "New account"}</PopupTitle>
      <TextField label="Name" value={name} onChange={setName} placeholder="For example Joint card" />
      <TextField label="Owner" value={owner} onChange={setOwner} placeholder="For example Alex" />
      {owners.length ? (
        <View style={styles.chips}>
          {owners.map((o) => (
            <Chip key={o} label={o} selected={o.toUpperCase() === owner.trim().toUpperCase()} onPress={() => setOwner(o)} />
          ))}
        </View>
      ) : null}
      <Select
        label="Topped up from"
        value={fundedBy}
        options={[{ value: null as number | null, label: "Nothing, it stands on its own" }, ...sources.map((a) => ({ value: a.id as number | null, label: a.name, detail: a.owner_name }))]}
        onChange={setFundedBy}
      />
      <Text style={{ color: theme.text2, fontSize: 13, lineHeight: 18, marginTop: 8 }}>
        Pick an account if this one is filled from it, such as a shared bills account filled from a salary account. What it pays then counts for that account&apos;s owner.
      </Text>
      <FormError text={action.error} />
      {account ? <RemoveLink label="Delete this account" onPress={() => void remove()} busy={action.busy} /> : null}
    </Popup>
  );
}

/* ------------------------------------------------------------------ savings and investments */

/** The kind, and which of Home's two figures the account counts in (left out when the kind already says it). */
function savingsUnder(account: SavingsAccount): string {
  const kind = savingsTypeName(account.account_type);
  const group = account.is_investment === 1 ? "investment" : "savings";
  return kind.toLowerCase().includes(group) ? kind : `${kind} · ${group}`;
}

function Savings() {
  const theme = useTheme();
  const money = useMoney();
  const savings = useLoad(loadSavings, "setup-savings");
  const [open, setOpen] = useState<SavingsAccount | "new" | null>(null);
  if (!savings.data) return <Loading error={savings.error} onRetry={() => void savings.reload()} />;

  const list = savings.data.filter((account) => account.is_active !== 0).sort((a, b) => b.current_value - a.current_value);
  const total = list.reduce((sum, account) => sum + account.current_value, 0);
  return (
    <>
      <Summary
        theme={theme}
        figure={list.length ? money.round(total) : undefined}
        text={list.length ? `in ${count(list.length, "account")}. Tap one to rename it, change its kind or delete it.` : "Add your savings, funds and pension. Their value and return then show up on Wealth."}
        addLabel="New savings account"
        onAdd={() => setOpen("new")}
      />
      {list.length ? (
        <Card>
          {list.map((account, index) => (
            <View key={account.id}>
              {index ? <Divider /> : null}
              <ListRow
                theme={theme}
                mark={<Mark theme={theme} text={account.name} />}
                title={account.name}
                under={savingsUnder(account)}
                amount={money.round(account.current_value)}
                label={`${account.name}, ${savingsTypeName(account.account_type)}, ${money.round(account.current_value)}. Change`}
                onPress={() => setOpen(account)}
              />
            </View>
          ))}
        </Card>
      ) : null}
      <Button label="Record values on Wealth" kind="quiet" icon="wealth" onPress={() => router.navigate("/wealth")} />
      {open ? <SavingsAccountForm key={open === "new" ? "new" : open.id} account={open === "new" ? null : open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

/* ------------------------------------------------------------------ categories */

function Categories() {
  const theme = useTheme();
  const colors = useCategoryColors();
  const categories = useLoad(loadCategoryStats, "setup-categories");
  const [openId, setOpenId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  if (!categories.data) return <Loading error={categories.error} onRetry={() => void categories.reload()} />;

  const list = [...categories.data].sort((a, b) => b.expense_count - a.expense_count || a.name.localeCompare(b.name));
  const open = list.find((c) => c.id === openId) ?? null;
  return (
    <>
      <Summary theme={theme} text={list.length ? `${count(list.length, "category", "categories")}. Tap one to rename it or change the names inside it.` : "Add a category before recording expenses."} addLabel="New category" onAdd={() => setAdding(true)} />
      {list.length ? (
        <Card>
          {list.map((category, index) => (
            <View key={category.id}>
              {index ? <Divider /> : null}
              <ListRow
                theme={theme}
                mark={<Mark theme={theme} color={colors.get(category.id) ?? theme.seriesOther} />}
                title={category.name}
                under={[category.subcategories.length ? count(category.subcategories.length, "name") : "No names inside", count(category.expense_count, "expense")].join(" · ")}
                label={`${category.name}, ${count(category.subcategories.length, "name")} inside. Change`}
                onPress={() => setOpenId(category.id)}
              />
            </View>
          ))}
        </Card>
      ) : null}
      {adding ? <NameForm title="New category" label="Name" placeholder="For example Travel" actionLabel="Add" onSave={(name) => createCategory(name)} onClose={() => setAdding(false)} /> : null}
      {open ? <CategoryForm category={open} onClose={() => setOpenId(null)} /> : null}
    </>
  );
}

/** One category: its name, and the names (subcategories) inside it. Stays open while they are changed. */
function CategoryForm({ category, onClose }: { category: CategoryStats; onClose: () => void }) {
  const theme = useTheme();
  const [sub, setSub] = useState<Sub | "new" | null>(null);
  const [renaming, setRenaming] = useState(false);
  const action = useAction(onClose);

  const remove = async () => {
    if (await confirmDestructive(`Remove ${category.name}?`, "It is no longer offered for new expenses. Expenses already filed under it keep it.", "Remove")) void action.run(() => deleteCategory(category.id));
  };

  return (
    <Popup visible onClose={onClose} placement="bottom" footer={<Button label="Done" kind="quiet" onPress={onClose} />}>
      <PopupTitle theme={theme} detail={count(category.expense_count, "expense")}>
        {category.name}
      </PopupTitle>
      <Button label="Rename" kind="quiet" icon="pen" onPress={() => setRenaming(true)} />
      <Label theme={theme}>Names inside it</Label>
      {category.subcategories.length ? (
        category.subcategories.map((item, index) => (
          <View key={item.id}>
            {index ? <Divider /> : null}
            <ListRow theme={theme} title={item.name} label={`${item.name}. Change`} onPress={() => setSub(item)} />
          </View>
        ))
      ) : (
        <Text style={{ color: theme.text2, fontSize: 14, lineHeight: 20, marginBottom: 4 }}>None yet. A name is what an expense is called, such as Rent or Netflix.</Text>
      )}
      <View style={{ marginTop: 12 }}>
        <Button label="Add a name" kind="quiet" icon="plus" onPress={() => setSub("new")} />
      </View>
      <FormError text={action.error} />
      <RemoveLink label="Remove this category" onPress={() => void remove()} busy={action.busy} />
      {renaming ? <NameForm title="Rename category" label="Name" initial={category.name} actionLabel="Save" onSave={(name) => renameCategory(category.id, name)} onClose={() => setRenaming(false)} /> : null}
      {sub ? (
        <NameForm
          key={sub === "new" ? "new" : sub.id}
          title={sub === "new" ? `New name in ${category.name}` : "Change name"}
          label="Name"
          placeholder="For example Netflix"
          initial={sub === "new" ? "" : sub.name}
          actionLabel={sub === "new" ? "Add" : "Save"}
          onSave={(name) => (sub === "new" ? createSub(category.id, name) : renameSub(sub.id, name))}
          onRemove={sub === "new" ? undefined : () => deleteSub(sub.id)}
          removeLabel="Remove this name"
          removeText="It is no longer offered for new expenses. Expenses that already have it keep it."
          onClose={() => setSub(null)}
        />
      ) : null}
    </Popup>
  );
}

/** One text field in a pop-up: names or renames a category or a name inside one. */
function NameForm({
  title,
  label,
  placeholder,
  initial = "",
  actionLabel,
  onSave,
  onRemove,
  removeLabel,
  removeText,
  onClose,
}: {
  title: string;
  label: string;
  placeholder?: string;
  initial?: string;
  actionLabel: string;
  onSave: (name: string) => Promise<unknown>;
  onRemove?: () => Promise<unknown>;
  removeLabel?: string;
  removeText?: string;
  onClose: () => void;
}) {
  const theme = useTheme();
  const [name, setName] = useState(initial);
  const action = useAction(onClose);
  const ready = name.trim().length > 0 && name.trim() !== initial;
  const remove = async () => {
    if (!onRemove) return;
    if (await confirmDestructive(`Remove ${initial}?`, removeText ?? "", "Remove")) void action.run(onRemove);
  };
  return (
    <Popup visible onClose={onClose}>
      <PopupTitle theme={theme}>{title}</PopupTitle>
      <TextField label={label} value={name} onChange={setName} placeholder={placeholder} autoFocus />
      <FormError text={action.error} />
      <View style={{ marginTop: 18 }}>
        <PopupActions theme={theme} actionLabel={actionLabel} onCancel={onClose} onAction={() => void action.run(() => onSave(name.trim()))} busy={action.busy} disabled={!ready} />
      </View>
      {onRemove && removeLabel ? <RemoveLink label={removeLabel} onPress={() => void remove()} busy={action.busy} /> : null}
    </Popup>
  );
}

const styles = StyleSheet.create({
  partsScroll: { flexGrow: 0, marginHorizontal: -16 },
  parts: { flexDirection: "row", gap: 8, paddingHorizontal: 16 },
  part: { height: 40, paddingHorizontal: 15, borderRadius: 20, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58, paddingVertical: 8 },
  mark: { width: 38, height: 38, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  group: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
});
