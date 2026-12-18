import { useState } from "react";
import { View } from "react-native";
import * as Haptics from "expo-haptics";
import { AmountField, RemoveLink, Select, TextField } from "@/components/Form";
import { Popup, PopupActions, PopupTitle } from "@/components/Sheet";
import { Notice, useMoney } from "@/components/ui";
import { describeError } from "@/lib/api";
import { confirmDestructive } from "@/lib/confirm";
import type { Account, Income } from "@/lib/data";
import { MONTHS, parseAmount } from "@/lib/format";
import { addMonthIncome, deleteMonthIncome, updateMonthIncome } from "@/lib/setup";
import { useTheme } from "@/lib/theme";
import { dataChanged } from "@/lib/useLoad";

/** What the sheet is asked to do: change one income of the month, or add a one-off to it. */
export type IncomeRequest = { income?: Income };

/**
 * Income in one month: change what a recurring source brought in this time,
 * or add a one-off such as a bonus. The recurring sources themselves are
 * under Setup.
 */
export function IncomeSheet({ request, year, month, accounts, onClose }: { request: IncomeRequest | null; year: number; month: number; accounts: Account[]; onClose: () => void }) {
  return request ? <IncomeForm key={request.income?.id ?? "new"} income={request.income ?? null} year={year} month={month} accounts={accounts} onClose={onClose} /> : null;
}

function IncomeForm({ income, year, month, accounts, onClose }: { income: Income | null; year: number; month: number; accounts: Account[]; onClose: () => void }) {
  const theme = useTheme();
  const money = useMoney();
  const [name, setName] = useState(income?.source_name ?? "");
  const [amount, setAmount] = useState(income ? String(income.amount).replace(".", money.decimal) : "");
  const [accountId, setAccountId] = useState<number | null>(income?.account_id ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = parseAmount(amount);
  const ready = name.trim().length > 0 && value !== null && value >= 0;
  const when = `${MONTHS[month - 1]} ${year}`;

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
    if (!ready || value === null) return;
    const input = { source_name: name.trim(), amount: value, account_id: accountId };
    void run(() => (income ? updateMonthIncome(income.id, input) : addMonthIncome(`${year}-${String(month).padStart(2, "0")}`, input)));
  };
  const remove = async () => {
    if (!income) return;
    if (await confirmDestructive(`Remove ${income.source_name}?`, `It is taken out of ${when} only.`, "Remove")) void run(() => deleteMonthIncome(income.id));
  };

  return (
    <Popup visible onClose={onClose} placement="bottom" footer={<PopupActions theme={theme} actionLabel={income ? "Save" : "Add income"} onCancel={onClose} onAction={save} busy={busy} disabled={!ready} />}>
      <PopupTitle theme={theme} detail={income ? `In ${when} only. What arrives every month is changed under Setup.` : `A one-off in ${when}, such as a bonus or a refund.`}>
        {income ? "Change income" : "New income"}
      </PopupTitle>
      <TextField label="Source" value={name} onChange={setName} placeholder="For example Bonus" />
      <AmountField label="Amount" value={amount} onChange={setAmount} symbol={money.symbol} />
      <Select
        label="Lands on"
        value={accountId}
        options={[{ value: null as number | null, label: "Not set" }, ...accounts.map((account) => ({ value: account.id as number | null, label: account.name, detail: account.owner_name ?? undefined }))]}
        onChange={setAccountId}
      />
      {error ? (
        <View style={{ marginTop: 14 }}>
          <Notice text={error} />
        </View>
      ) : null}
      {income ? <RemoveLink label="Remove from this month" onPress={() => void remove()} busy={busy} /> : null}
    </Popup>
  );
}
