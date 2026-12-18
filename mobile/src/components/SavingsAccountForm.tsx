import { useState } from "react";
import { StyleSheet, Switch, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { RemoveLink, Select, TextField } from "@/components/Form";
import { Popup, PopupActions, PopupTitle } from "@/components/Sheet";
import { Notice } from "@/components/ui";
import { describeError } from "@/lib/api";
import { confirmDestructive } from "@/lib/confirm";
import type { SavingsAccount } from "@/lib/data";
import { deleteSavingsAccount, saveSavingsAccount, SAVINGS_TYPES } from "@/lib/setup";
import { useTheme } from "@/lib/theme";
import { dataChanged } from "@/lib/useLoad";

const TYPE_NAMES: Record<string, string> = { ...Object.fromEntries(SAVINGS_TYPES.map((type) => [type.value, type.label])), real_estate: "Property" };

/** What a kind of savings account is called. A kind the app does not know is shown as it is stored. */
export function savingsTypeName(type: string): string {
  return TYPE_NAMES[type] ?? type.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

/** A savings account's own details: its name, what kind it is, and whether it counts as an investment. Also where it is deleted. */
export function SavingsAccountForm({ account, onClose }: { account: SavingsAccount | null; onClose: () => void }) {
  const theme = useTheme();
  const [name, setName] = useState(account?.name ?? "");
  const [type, setType] = useState<string>(account?.account_type ?? "bank_savings");
  const [investment, setInvestment] = useState(account ? account.is_investment === 1 : false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = name.trim().length > 0;
  const types = SAVINGS_TYPES.some((t) => t.value === type) ? SAVINGS_TYPES.map((t) => ({ value: t.value as string, label: t.label })) : [...SAVINGS_TYPES.map((t) => ({ value: t.value as string, label: t.label })), { value: type, label: savingsTypeName(type) }];

  const run = async (work: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      dataChanged();
      onClose();
    } catch (err) {
      setError(describeError(err));
      setBusy(false);
    }
  };
  const save = () => {
    if (ready) void run(() => saveSavingsAccount(account?.id ?? null, { name: name.trim(), account_type: type, description: null, is_investment: investment ? 1 : 0 }));
  };
  const remove = async () => {
    if (!account) return;
    if (await confirmDestructive(`Delete ${account.name}?`, "The account and everything recorded on it (values, deposits, withdrawals) are deleted. This cannot be undone.", "Delete")) void run(() => deleteSavingsAccount(account.id));
  };

  return (
    <Popup visible onClose={onClose} placement="bottom" footer={<PopupActions theme={theme} actionLabel={account ? "Save" : "Add account"} onCancel={onClose} onAction={save} busy={busy} disabled={!ready} />}>
      <PopupTitle theme={theme} detail={account ? undefined : "Record what it is worth after adding it."}>
        {account ? "Change account" : "New account"}
      </PopupTitle>
      <TextField label="Name" value={name} onChange={setName} placeholder="For example Index fund" />
      <Select
        label="Kind"
        value={type}
        options={types}
        onChange={(next) => {
          setType(next);
          // A new account takes the usual answer for its kind; an existing one keeps what was chosen for it.
          if (!account) setInvestment(SAVINGS_TYPES.find((t) => t.value === next)?.investment ?? false);
        }}
      />
      <View style={[styles.row, { marginTop: 10 }]}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: theme.text, fontSize: 16 }}>Counts as an investment</Text>
          <Text style={{ color: theme.text2, fontSize: 13, lineHeight: 18 }}>On: its return is tracked. Off: it is part of the cash buffer.</Text>
        </View>
        <Switch value={investment} onValueChange={setInvestment} trackColor={{ true: theme.accent, false: theme.surface3 }} accessibilityLabel="Counts as an investment" />
      </View>
      {error ? (
        <View style={{ marginTop: 12 }}>
          <Notice text={error} />
        </View>
      ) : null}
      {account ? <RemoveLink label="Delete this account" onPress={() => void remove()} busy={busy} /> : null}
    </Popup>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingVertical: 8 },
});
