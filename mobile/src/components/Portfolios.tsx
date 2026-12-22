import { useEffect, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { NATIVE } from "@/components/assistant/Orb";
import { AreaSpark } from "@/components/charts";
import { homeColors } from "@/components/HomeFigures";
import { Icon } from "@/components/Icon";
import { savingsTypeName } from "@/components/SavingsAccountForm";
import { Popup, PopupActions, PopupTitle } from "@/components/Sheet";
import { Card, Divider, Notice, NUM, Skeleton, useMoney } from "@/components/ui";
import { describeError } from "@/lib/api";
import { loadSavings, setHomePortfolios, type HomePortfolios, type Portfolio, type SavingsAccount } from "@/lib/data";
import { signedPercent } from "@/lib/format";
import { useTheme, type Theme } from "@/lib/theme";
import { dataChanged, useLoad } from "@/lib/useLoad";

/**
 * Home's single portfolios: up to three investments, each with its own value,
 * return and what was put in, and one savings account. Which ones is the
 * user's choice ("Choose"); until they choose, the largest are shown. Each has
 * its own trend over the last year (or, from an older server that sends no
 * history, a bar of what was put in and gained). The totals in the card above
 * always count every account.
 */
export function Portfolios({ portfolios }: { portfolios: HomePortfolios }) {
  const theme = useTheme();
  const [choosing, setChoosing] = useState(false);
  const { investments, savings, available, chosen } = portfolios;
  if (!investments.length && !savings) return null;
  const more = available.investments > investments.length || available.savings > (savings ? 1 : 0);
  const picked = chosen.investments || chosen.savings;
  // One scale for all the bars, so a small portfolio looks small next to a large one.
  const scale = Math.max(1, ...investments.map((item) => Math.max(item.current_value, item.net_invested)));

  return (
    <Card>
      <View style={styles.head}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 16, fontWeight: "600" }}>
            Your portfolios
          </Text>
          {more && !picked ? <Text style={{ color: theme.text2, fontSize: 13, lineHeight: 18 }}>The largest ones. Choose which to show.</Text> : null}
        </View>
        <Pressable onPress={() => setChoosing(true)} accessibilityRole="button" accessibilityLabel="Choose portfolios" hitSlop={8} style={({ pressed }) => [styles.choose, { backgroundColor: theme.accentSoft, opacity: pressed ? 0.6 : 1 }]}>
          <Icon name="settings" size={16} color={theme.accentText} strokeWidth={2} />
          <Text style={{ color: theme.accentText, fontSize: 14, fontWeight: "600" }}>Choose</Text>
        </Pressable>
      </View>
      {investments.map((item, index) => (
        <View key={item.id}>
          {index ? <Divider /> : null}
          <Investment item={item} scale={scale} index={index} theme={theme} />
        </View>
      ))}
      {savings ? (
        <>
          {investments.length ? <Divider /> : null}
          <Savings item={savings} of={available.savings} theme={theme} />
        </>
      ) : null}
      {choosing ? <Choose shown={portfolios} onClose={() => setChoosing(false)} /> : null}
    </Card>
  );
}

function Investment({ item, scale, index, theme }: { item: Portfolio; scale: number; index: number; theme: Theme }) {
  const money = useMoney();
  const up = item.profit_loss >= 0;
  const hasReturn = item.net_invested > 0;
  const tone = up ? theme.up : theme.down;
  const result = hasReturn ? `${money.signed(item.profit_loss)} · ${signedPercent(item.profit_loss_percentage, 1)}` : "Nothing put in yet";
  const trend = (item.history ?? []).map((point) => point.value);
  return (
    <View accessible accessibilityLabel={`${item.name}: ${money.round(item.current_value)}. ${hasReturn ? `Return ${result}. ` : ""}${money.round(item.net_invested)} put in.`} style={styles.row}>
      <View style={styles.line}>
        <Text numberOfLines={1} style={{ color: theme.text, fontSize: 16, fontWeight: "600", flex: 1, minWidth: 0 }}>
          {item.name}
        </Text>
        <Text numberOfLines={1} style={[{ color: theme.text, fontSize: 17, fontWeight: "600" }, NUM]}>
          {money.round(item.current_value)}
        </Text>
      </View>
      <View style={styles.line}>
        <Text numberOfLines={1} style={[{ color: theme.text2, fontSize: 13, lineHeight: 18, flex: 1, minWidth: 0 }, NUM]}>
          {money.round(item.net_invested)} put in
        </Text>
        <Text numberOfLines={1} style={[{ color: hasReturn ? tone : theme.text3, fontSize: 13, lineHeight: 18, fontWeight: "600" }, NUM]}>
          {result}
        </Text>
      </View>
      {trend.length > 1 && !money.hidden ? (
        <View style={{ marginTop: 8 }}>
          <AreaSpark values={trend} color={homeColors(theme).investments} height={38} label={`${item.name}, worth month by month over the last year`} />
        </View>
      ) : (
        <ReturnBar item={item} scale={scale} delay={index * 90} theme={theme} />
      )}
    </View>
  );
}

/**
 * What was put in, and beside it what it gained (or, inside it, what it lost).
 * The whole bar is the larger of the two, drawn on the scale all the bars share.
 */
function ReturnBar({ item, scale, delay, theme }: { item: Portfolio; scale: number; delay: number; theme: Theme }) {
  const [grown] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(grown, { toValue: 1, duration: 650, delay, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
  }, [grown, delay]);
  const value = Math.max(0, item.current_value);
  const invested = Math.max(0, item.net_invested);
  const kept = Math.min(value, invested);
  const gained = Math.max(0, value - invested);
  const lost = Math.max(0, invested - value);
  const whole = Math.max(value, invested);
  if (whole <= 0) return null;
  return (
    <View style={[styles.track, { backgroundColor: theme.surface2 }]}>
      <Animated.View style={[styles.bar, { width: `${Math.max(3, (whole / scale) * 100)}%`, transformOrigin: "left", transform: [{ scaleX: grown }] }]}>
        {kept > 0 ? <View style={{ flex: kept, backgroundColor: theme.text3 }} /> : null}
        {gained > 0 ? <View style={{ flex: gained, backgroundColor: theme.up }} /> : null}
        {lost > 0 ? <View style={{ flex: lost, backgroundColor: theme.down, opacity: 0.55 }} /> : null}
      </Animated.View>
    </View>
  );
}

function Savings({ item, of, theme }: { item: Portfolio; of: number; theme: Theme }) {
  const money = useMoney();
  const under = of > 1 ? `${savingsTypeName(item.account_type)} · 1 of ${of} savings accounts` : savingsTypeName(item.account_type);
  const trend = (item.history ?? []).map((point) => point.value);
  return (
    <View accessible accessibilityLabel={`${item.name}: ${money.round(item.current_value)}. ${under}.`} style={styles.row}>
      <View style={styles.line}>
        <Text numberOfLines={1} style={{ color: theme.text, fontSize: 16, fontWeight: "600", flex: 1, minWidth: 0 }}>
          {item.name}
        </Text>
        <Text numberOfLines={1} style={[{ color: theme.text, fontSize: 17, fontWeight: "600" }, NUM]}>
          {money.round(item.current_value)}
        </Text>
      </View>
      <Text numberOfLines={1} style={{ color: theme.text2, fontSize: 13, lineHeight: 18 }}>
        {under}
      </Text>
      {trend.length > 1 && !money.hidden ? (
        <View style={{ marginTop: 8 }}>
          <AreaSpark values={trend} color={homeColors(theme).savings} height={38} label={`${item.name}, balance month by month over the last year`} />
        </View>
      ) : null}
    </View>
  );
}

/** The pop-up that chooses: tick up to three investments, and one savings account. */
function Choose({ shown, onClose }: { shown: HomePortfolios; onClose: () => void }) {
  const theme = useTheme();
  const money = useMoney();
  const accounts = useLoad(loadSavings, "portfolio-choices");
  const limit = shown.limits.investments;
  const [investments, setInvestments] = useState<number[]>(() => shown.investments.map((item) => item.id));
  const [savings, setSavings] = useState<number | null>(() => shown.savings?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const list = [...(accounts.data ?? [])].filter((account) => account.is_active !== 0).sort((a, b) => b.current_value - a.current_value);
  const full = investments.length >= limit;
  const toggle = (id: number) => {
    void Haptics.selectionAsync().catch(() => {});
    setInvestments((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : ids.length < limit ? [...ids, id] : ids));
  };
  const save = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      // Largest first, whatever order they were ticked in.
      await setHomePortfolios(list.filter((account) => investments.includes(account.id)).map((account) => account.id), savings);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      dataChanged();
      onClose();
    } catch (err) {
      setError(describeError(err));
      setBusy(false);
    }
  };

  const option = (account: SavingsAccount, role: "checkbox" | "radio", on: boolean, disabled: boolean, onPress: () => void) => (
    <Pressable
      key={account.id}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={role}
      aria-checked={on}
      accessibilityState={{ checked: on, disabled }}
      accessibilityLabel={`${account.name}, ${money.round(account.current_value)}`}
      style={({ pressed }) => [styles.option, { backgroundColor: on ? theme.accentSoft : theme.surface2, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }]}
    >
      <View style={[styles.mark, role === "radio" && { borderRadius: 12 }, { borderColor: on ? theme.accent : theme.borderStrong, backgroundColor: on ? theme.accent : "transparent" }]}>
        {on ? <Icon name="check" size={15} color={theme.accentInk} strokeWidth={3} /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: theme.text, fontSize: 16, fontWeight: "500" }}>
          {account.name}
        </Text>
        <Text numberOfLines={1} style={{ color: theme.text2, fontSize: 13 }}>
          {savingsTypeName(account.account_type)}
        </Text>
      </View>
      <Text numberOfLines={1} style={[{ color: theme.text, fontSize: 15, fontWeight: "600" }, NUM]}>
        {money.round(account.current_value)}
      </Text>
    </Pressable>
  );
  const invest = list.filter((account) => account.is_investment === 1);
  const save_ = list.filter((account) => account.is_investment !== 1);

  return (
    <Popup visible onClose={onClose} placement="bottom" footer={<PopupActions theme={theme} actionLabel="Save" onCancel={onClose} onAction={() => void save()} busy={busy} disabled={!accounts.data} />}>
      <PopupTitle theme={theme} detail={`Up to ${limit} investments and one savings account, each shown by itself. The totals always count every account.`}>
        Portfolios on Home
      </PopupTitle>
      {!accounts.data ? (
        accounts.error ? <Notice text={accounts.error} onRetry={() => void accounts.reload()} /> : <Skeleton height={160} />
      ) : (
        <>
          <View style={styles.group}>
            <Text style={{ color: theme.text2, fontSize: 13, fontWeight: "600", flex: 1 }}>Investments</Text>
            <Text style={[{ color: theme.text2, fontSize: 13 }, NUM]}>
              {investments.length} of {limit} chosen
            </Text>
          </View>
          {invest.length ? (
            <View style={styles.options}>{invest.map((account) => option(account, "checkbox", investments.includes(account.id), full && !investments.includes(account.id), () => toggle(account.id)))}</View>
          ) : (
            <Text style={{ color: theme.text2, fontSize: 14 }}>No investment accounts yet. Add one on Control, under Savings.</Text>
          )}
          <View style={[styles.group, { marginTop: 18 }]}>
            <Text style={{ color: theme.text2, fontSize: 13, fontWeight: "600", flex: 1 }}>Savings</Text>
          </View>
          {save_.length ? (
            <View style={styles.options} accessibilityRole="radiogroup">
              {save_.map((account) =>
                option(account, "radio", savings === account.id, false, () => {
                  void Haptics.selectionAsync().catch(() => {});
                  setSavings(account.id);
                }),
              )}
            </View>
          ) : (
            <Text style={{ color: theme.text2, fontSize: 14 }}>No savings accounts yet. Add one on Control, under Savings.</Text>
          )}
          {error ? (
            <View style={{ marginTop: 12 }}>
              <Notice text={error} />
            </View>
          ) : null}
        </>
      )}
    </Popup>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 4 },
  choose: { flexDirection: "row", alignItems: "center", gap: 6, height: 34, paddingHorizontal: 12, borderRadius: 17 },
  row: { paddingVertical: 12, gap: 2 },
  line: { flexDirection: "row", alignItems: "baseline", gap: 12 },
  track: { height: 8, borderRadius: 4, overflow: "hidden", marginTop: 8 },
  bar: { height: 8, borderRadius: 4, overflow: "hidden", flexDirection: "row", gap: 2 },
  group: { flexDirection: "row", alignItems: "baseline", marginBottom: 8 },
  options: { gap: 8 },
  option: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16 },
  mark: { width: 24, height: 24, borderRadius: 8, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
});
