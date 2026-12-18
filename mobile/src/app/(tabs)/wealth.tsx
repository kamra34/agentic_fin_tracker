import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import * as Haptics from "expo-haptics";
import { LineChart } from "@/components/charts";
import { Icon } from "@/components/Icon";
import { Popup, PopupActions, PopupTitle } from "@/components/Sheet";
import { Button, Card, CardTitle, Divider, Empty, HideAmountsButton, Notice, NUM, Screen, Segmented, Skeleton, Stat, useMoney } from "@/components/ui";
import { describeError } from "@/lib/api";
import { addSavingsTransaction, loadSavings, loadWealthHistory, type SavingsAccount, type SavingsTransaction, type WealthPoint } from "@/lib/data";
import { dayLabel, monthLabel, monthShort, parseAmount, signedPercent } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import { SavingsAccountForm, savingsTypeName } from "@/components/SavingsAccountForm";
import { dataChanged, useLoad } from "@/lib/useLoad";

const typeName = savingsTypeName;

const loadWealth = async () => {
  const [accounts, history] = await Promise.all([loadSavings(), loadWealthHistory(24)]);
  return { accounts: accounts.filter((a) => a.is_active !== 0), history };
};

export default function WealthScreen() {
  const wealth = useLoad(loadWealth, "wealth");
  return (
    <Screen eyebrow="Savings and investments" title="Wealth" right={<HideAmountsButton />} refreshing={wealth.refreshing} onRefresh={() => void wealth.refresh()}>
      {wealth.error ? <Notice text={wealth.error} onRetry={() => void wealth.reload()} /> : null}
      {wealth.data ? (
        <Loaded accounts={wealth.data.accounts} history={wealth.data.history} />
      ) : wealth.loading ? (
        <>
          <Skeleton height={150} />
          <Skeleton height={240} />
          <Skeleton height={200} />
        </>
      ) : null}
    </Screen>
  );
}

function Loaded({ accounts, history }: { accounts: SavingsAccount[]; history: WealthPoint[] }) {
  const theme = useTheme();
  const money = useMoney();
  const [openId, setOpenId] = useState<number | null>(null);
  /** The account whose name and kind are being changed, or "new" for one being added. */
  const [editing, setEditing] = useState<SavingsAccount | "new" | null>(null);
  const open = accounts.find((a) => a.id === openId) ?? null;

  if (!accounts.length) {
    return (
      <>
        <Card>
          <Empty icon="wealth" title="No savings accounts yet" text="Add your savings, funds and pension. Their value and return then show up here.">
            <View style={{ alignSelf: "stretch", marginTop: 8 }}>
              <Button label="New account" icon="plus" onPress={() => setEditing("new")} />
            </View>
          </Empty>
        </Card>
        {editing ? <SavingsAccountForm account={null} onClose={() => setEditing(null)} /> : null}
      </>
    );
  }

  const total = accounts.reduce((sum, a) => sum + a.current_value, 0);
  const investments = accounts.filter((a) => a.is_investment === 1);
  const invested = investments.reduce((sum, a) => sum + a.total_deposits - a.total_withdrawals, 0);
  const gain = investments.reduce((sum, a) => sum + a.profit_loss, 0);
  const buffer = accounts.filter((a) => a.is_investment !== 1).reduce((sum, a) => sum + a.current_value, 0);
  const points = history.filter((p) => p.value > 0 || p.invested > 0);
  const ticks = points.length > 1 ? [0, Math.floor((points.length - 1) / 2), points.length - 1].filter((v, i, all) => all.indexOf(v) === i) : [];

  return (
    <>
      <Card>
        <Text style={{ color: theme.text2, fontSize: 14 }}>Net worth</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[styles.hero, { color: theme.text }, NUM]}>
          {money.round(total)}
        </Text>
        <View style={styles.stats}>
          <Stat label="Return on investments" value={money.signed(gain)} tone={gain >= 0 ? "up" : "down"} detail={invested > 0 ? signedPercent((gain / invested) * 100, 1) : undefined} />
          <Stat label="Cash buffer" value={money.round(buffer)} />
        </View>
      </Card>

      {points.length > 1 ? (
        <Card>
          <CardTitle>Over time</CardTitle>
          <LineChart
            height={170}
            series={[
              { label: "Value", color: theme.series[0], values: points.map((p) => p.value), area: true },
              { label: "Put in", color: theme.text3, values: points.map((p) => p.invested), dashed: true },
            ]}
            caption={(index) => (points[index] ? monthLabel(points[index].year, points[index].month) : "")}
            format={money.round}
            ticks={ticks.map((index) => ({ index, label: monthShort(points[index].year, points[index].month) }))}
          />
        </Card>
      ) : null}

      <Card>
        <CardTitle note={`${accounts.length}`}>Accounts</CardTitle>
        {accounts.map((account, index) => (
          <View key={account.id}>
            {index ? <Divider /> : null}
            <Pressable
              onPress={() => setOpenId(account.id)}
              accessibilityRole="button"
              accessibilityLabel={`${account.name}, ${money.round(account.current_value)}. Update`}
              style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ color: theme.text, fontSize: 16, fontWeight: "500" }}>
                  {account.name}
                </Text>
                <Text numberOfLines={1} style={{ color: theme.text2, fontSize: 13 }}>
                  {typeName(account.account_type)}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={[{ color: theme.text, fontSize: 16, fontWeight: "600" }, NUM]}>{money.round(account.current_value)}</Text>
                {account.is_investment === 1 ? (
                  <Text style={[{ color: account.profit_loss >= 0 ? theme.up : theme.down, fontSize: 13 }, NUM]}>
                    {money.signed(account.profit_loss)} ({signedPercent(account.profit_loss_percentage, 1)})
                  </Text>
                ) : null}
              </View>
              <Icon name="right" size={18} color={theme.text3} />
            </Pressable>
          </View>
        ))}
      </Card>

      <Button label="New account" kind="quiet" icon="plus" onPress={() => setEditing("new")} />

      <AccountSheet
        account={editing ? null : open}
        onClose={() => setOpenId(null)}
        onEdit={(account) => {
          setOpenId(null);
          setEditing(account);
        }}
      />
      {editing ? <SavingsAccountForm key={editing === "new" ? "new" : editing.id} account={editing === "new" ? null : editing} onClose={() => setEditing(null)} /> : null}
    </>
  );
}

const KINDS = [
  { value: "value_update", label: "New value" },
  { value: "deposit", label: "Put in" },
  { value: "withdrawal", label: "Take out" },
] as const;

const KIND_HELP: Record<SavingsTransaction["transaction_type"], string> = {
  value_update: "What the account is worth today, as its own app or statement says.",
  deposit: "Money you moved into the account.",
  withdrawal: "Money you took out of the account.",
};

const KIND_WORD: Record<SavingsTransaction["transaction_type"], string> = { value_update: "Value", deposit: "Put in", withdrawal: "Took out" };

function AccountSheet({ account, onClose, onEdit }: { account: SavingsAccount | null; onClose: () => void; onEdit: (account: SavingsAccount) => void }) {
  return account ? <AccountForm key={account.id} account={account} onClose={onClose} onEdit={() => onEdit(account)} /> : null;
}

function AccountForm({ account, onClose, onEdit }: { account: SavingsAccount; onClose: () => void; onEdit: () => void }) {
  const theme = useTheme();
  const money = useMoney();
  const [kind, setKind] = useState<SavingsTransaction["transaction_type"]>("value_update");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = parseAmount(amount);
  const ready = value !== null && (kind === "value_update" ? value >= 0 : value > 0);

  const save = async () => {
    if (!ready || busy || value === null) return;
    setBusy(true);
    setError(null);
    try {
      await addSavingsTransaction({ account_id: account.id, transaction_type: kind, amount: value });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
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
      footer={<PopupActions theme={theme} actionLabel="Save" onCancel={onClose} onAction={() => void save()} busy={busy} disabled={!ready} />}
    >
      <PopupTitle theme={theme} detail={`${typeName(account.account_type)} · now ${money.round(account.current_value)}`}>
        {account.name}
      </PopupTitle>
      <Segmented options={KINDS} value={kind} onChange={setKind} />
      <Text style={{ color: theme.text2, fontSize: 14, lineHeight: 20, marginTop: 10, marginBottom: 10 }}>{KIND_HELP[kind]}</Text>
      <View style={[styles.amountBox, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
        <TextInput
          value={amount}
          onChangeText={setAmount}
          placeholder="0"
          placeholderTextColor={theme.text3}
          keyboardType="decimal-pad"
          accessibilityLabel={`${KINDS.find((k) => k.value === kind)?.label ?? "Amount"} in ${money.symbol}`}
          style={[styles.amount, { color: theme.text }]}
          maxLength={14}
        />
        <Text style={{ color: theme.text2, fontSize: 18, fontWeight: "500" }}>{money.symbol}</Text>
      </View>

      {account.transactions.length ? (
        <>
          <Text style={{ color: theme.text2, fontSize: 13, fontWeight: "600", marginTop: 18, marginBottom: 4 }}>Latest</Text>
          {account.transactions.slice(0, 4).map((t, index) => (
            <View key={t.id}>
              {index ? <Divider /> : null}
              <View style={[styles.row, { minHeight: 44 }]}>
                <Text numberOfLines={1} style={{ color: theme.text, fontSize: 15, flex: 1 }}>
                  {KIND_WORD[t.transaction_type] ?? t.transaction_type}
                  <Text style={{ color: theme.text2 }}> · {dayLabel(t.transaction_date)}</Text>
                </Text>
                <Text style={[{ color: theme.text, fontSize: 15, fontWeight: "600" }, NUM]}>{money.round(t.amount)}</Text>
              </View>
            </View>
          ))}
        </>
      ) : null}

      {error ? (
        <View style={{ marginTop: 12 }}>
          <Notice text={error} />
        </View>
      ) : null}

      <Pressable onPress={onEdit} accessibilityRole="button" accessibilityLabel="Change name or kind, or delete this account" hitSlop={8} style={({ pressed }) => [styles.edit, { opacity: pressed ? 0.6 : 1 }]}>
        <Icon name="pen" size={16} color={theme.accentText} />
        <Text style={{ color: theme.accentText, fontSize: 15, fontWeight: "600" }}>Change name or kind, or delete</Text>
      </Pressable>
    </Popup>
  );
}

const styles = StyleSheet.create({
  hero: { fontSize: 44, lineHeight: 52, fontWeight: "700", letterSpacing: -1.4, marginTop: 2 },
  stats: { flexDirection: "row", gap: 12, marginTop: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingVertical: 8 },
  edit: { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "center", marginTop: 18, paddingVertical: 6 },
  amountBox: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 18, borderWidth: 1, paddingHorizontal: 16, height: 64 },
  amount: { flex: 1, fontSize: 30, fontWeight: "700", letterSpacing: -0.6, fontVariant: ["tabular-nums"], paddingVertical: 0, minWidth: 0 },
});
