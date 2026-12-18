import { useEffect, useState, type ReactNode } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { Appear, NATIVE, useLoop } from "@/components/assistant/Orb";
import { ExpenseRow } from "@/components/ExpenseRow";
import { Icon } from "@/components/Icon";
import { Popup, PopupTitle } from "@/components/Sheet";
import { Button, Card, CardTitle, Divider, NUM, Stat, useMoney } from "@/components/ui";
import type { Expense } from "@/lib/data";
import type { AccountFlow, Flows, PersonFlow } from "@/lib/flows";
import { dayLabel } from "@/lib/format";
import { useTheme, type Theme } from "@/lib/theme";
import { useCategoryColors } from "@/lib/useCategoryColors";

/**
 * The heart of the Month screen: what has to be put on each payment account,
 * and what each person has left after that. A row opens the items behind it.
 */
export function MoneyFlows({ flows, onEdit }: { flows: Flows; onEdit: (expense: Expense) => void }) {
  const theme = useTheme();
  const money = useMoney();
  const [open, setOpen] = useState<{ kind: "account" | "person"; key: string } | null>(null);
  // Looked up afresh each time, so an open pop-up follows the data when something is saved.
  const account = open?.kind === "account" ? [...flows.paying, ...flows.people.flatMap((p) => p.accounts)].find((flow) => flow.key === open.key) : undefined;
  const person = open?.kind === "person" ? flows.people.find((p) => p.key === open.key) : undefined;
  const most = Math.max(1, ...flows.paying.map((flow) => flow.out));

  return (
    <>
      {flows.paying.length ? (
        <Card>
          <CardTitle note={money.round(flows.need)}>To put on each account</CardTitle>
          <Text style={[styles.lead, { color: theme.text2 }]}>What this month takes from each account. Tap one to see what it pays for.</Text>
          <View style={{ gap: 16 }}>
            {flows.paying.map((flow, index) => (
              <Appear key={flow.key} delay={Math.min(index, 8) * 60}>
                <AccountRow flow={flow} share={flow.out / most} index={index} theme={theme} onPress={() => setOpen({ kind: "account", key: flow.key })} />
              </Appear>
            ))}
          </View>
        </Card>
      ) : null}

      {flows.people.length ? (
        <Card>
          <CardTitle note={money.round(flows.in - flows.out)}>What is left</CardTitle>
          <Text style={[styles.lead, { color: theme.text2 }]}>Each person&apos;s income, less what their accounts pay. An account that is topped up counts for whoever tops it up.</Text>
          <View style={{ gap: 18 }}>
            {flows.people.map((p, index) => (
              <Appear key={p.key} delay={Math.min(index, 8) * 60}>
                <PersonRow person={p} index={index} theme={theme} onPress={() => setOpen({ kind: "person", key: p.key })} />
              </Appear>
            ))}
          </View>
        </Card>
      ) : null}

      <Popup visible={!!account} onClose={() => setOpen(null)} placement="bottom" footer={<Button label="Done" kind="quiet" onPress={() => setOpen(null)} />}>
        {account ? (
          <AccountDetail
            flow={account}
            theme={theme}
            onEdit={(expense) => {
              setOpen(null);
              onEdit(expense);
            }}
          />
        ) : null}
      </Popup>
      <Popup visible={!!person} onClose={() => setOpen(null)} placement="bottom" footer={<Button label="Done" kind="quiet" onPress={() => setOpen(null)} />}>
        {person ? <PersonDetail person={person} theme={theme} onAccount={(key) => setOpen({ kind: "account", key })} /> : null}
      </Popup>
    </>
  );
}

const items = (count: number) => `${count} ${count === 1 ? "item" : "items"}`;

function AccountRow({ flow, share, index, theme, onPress }: { flow: AccountFlow; share: number; index: number; theme: Theme; onPress: () => void }) {
  const money = useMoney();
  // An account whose own income pays for everything needs nothing moved onto it.
  const covered = flow.need === 0;
  const under = flow.in > 0 ? (covered ? "Pays for itself" : `${money.round(flow.in)} lands here`) : flow.fundedBy ? `From ${flow.fundedBy}` : flow.owner;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${flow.name}: ${covered ? `${money.round(flow.out)} goes out, nothing to put in` : `put in ${money.round(flow.need)}`}. ${[under, items(flow.expenses.length)].filter(Boolean).join(", ")}. Shows what it pays for`}
      style={({ pressed }) => ({ opacity: pressed ? 0.65 : 1 })}
    >
      <View style={styles.head}>
        <Initial theme={theme} text={flow.name} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: theme.text, fontSize: 16, lineHeight: 21, fontWeight: "600" }}>
            {flow.name}
          </Text>
          {under ? (
            <Text numberOfLines={1} style={{ color: theme.text2, fontSize: 13, lineHeight: 17 }}>
              {under}
            </Text>
          ) : null}
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={[{ color: covered ? theme.text2 : theme.text, fontSize: 17, fontWeight: "700" }, NUM]}>{money.round(covered ? flow.out : flow.need)}</Text>
          <Text style={{ color: theme.text3, fontSize: 12, lineHeight: 15 }}>{covered ? "goes out" : "to put in"}</Text>
        </View>
        <InfoMark theme={theme} />
      </View>
      <FlowBar share={share} color={covered ? theme.seriesOther : theme.series[1]} flowing={!covered} delay={120 + Math.min(index, 8) * 60} theme={theme} />
    </Pressable>
  );
}

function PersonRow({ person, index, theme, onPress }: { person: PersonFlow; index: number; theme: Theme; onPress: () => void }) {
  const money = useMoney();
  const lands = person.accounts.filter((flow) => flow.in > 0).map((flow) => flow.name);
  const under = lands.length ? `Into ${lands.join(", ")}` : "No income lands here";
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${person.name}: ${money.round(person.left)} left. ${money.round(person.in)} in, ${money.round(person.out)} out. Shows the detail`}
      style={({ pressed }) => ({ opacity: pressed ? 0.65 : 1 })}
    >
      <View style={styles.head}>
        <Initial theme={theme} text={person.name} on />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: theme.text, fontSize: 16, lineHeight: 21, fontWeight: "600" }}>
            {person.name}
          </Text>
          <Text numberOfLines={1} style={{ color: theme.text2, fontSize: 13, lineHeight: 17 }}>
            {under}
          </Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={[{ color: person.left < 0 ? theme.down : theme.text, fontSize: 17, fontWeight: "700" }, NUM]}>{money.round(person.left)}</Text>
          <Text style={{ color: theme.text3, fontSize: 12, lineHeight: 15 }}>left</Text>
        </View>
        <InfoMark theme={theme} />
      </View>
      <SplitBar income={person.in} out={person.out} delay={120 + Math.min(index, 8) * 60} theme={theme} />
      <View style={styles.ends}>
        <Text style={[{ color: theme.text2, fontSize: 13 }, NUM]}>In {money.round(person.in)}</Text>
        <Text style={[{ color: theme.text2, fontSize: 13 }, NUM]}>Out {money.round(person.out)}</Text>
      </View>
    </Pressable>
  );
}

function Initial({ theme, text, on = false }: { theme: Theme; text: string; on?: boolean }) {
  return (
    <View style={[styles.initial, { backgroundColor: on ? theme.accentSoft : theme.surface3 }]}>
      <Text maxFontSizeMultiplier={1.2} style={{ color: on ? theme.accentText : theme.text2, fontSize: 14, fontWeight: "700" }}>
        {text.trim().charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

/** The small "i" that says a row opens its detail. The row itself is the button. */
function InfoMark({ theme }: { theme: Theme }) {
  return (
    <View style={[styles.info, { backgroundColor: theme.surface2 }]}>
      <Icon name="info" size={17} color={theme.text2} strokeWidth={1.9} />
    </View>
  );
}

/** A value that runs once from 0 to 1 when the thing appears. */
function useGrow(delay: number): Animated.Value {
  const [grown] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(grown, { toValue: 1, duration: 720, delay, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
  }, [grown, delay]);
  return grown;
}

/** How far apart the bands of light are on a flowing bar. */
const STEP = 26;

/**
 * Money on its way to an account: a bar as long as the account's share, with
 * bands of light marching along it toward the account while there is
 * something to move. The bands shift by exactly one step and start over, so
 * the movement never jumps.
 */
function FlowBar({ share, color, flowing, delay, theme }: { share: number; color: string; flowing: boolean; delay: number; theme: Theme }) {
  const [width, setWidth] = useState(0);
  const grown = useGrow(delay);
  const loop = useLoop(850, flowing);
  const fill = Math.max(12, width * Math.min(1, share));
  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={[styles.track, { backgroundColor: theme.surface2 }]}>
      {width ? (
        <Animated.View style={[styles.fill, { width: fill, backgroundColor: color, transformOrigin: "left", transform: [{ scaleX: grown }] }]}>
          {flowing ? (
            <Animated.View style={[styles.bands, { transform: [{ translateX: loop.interpolate({ inputRange: [0, 1], outputRange: [0, STEP] }) }] }]}>
              {Array.from({ length: Math.ceil(fill / STEP) + 2 }, (_, band) => (
                <View key={band} style={styles.band} />
              ))}
            </Animated.View>
          ) : null}
        </Animated.View>
      ) : null}
    </View>
  );
}

/** Income as one bar: the part that goes out, then the part that is left. */
export function SplitBar({ income, out, delay = 0, theme }: { income: number; out: number; delay?: number; theme: Theme }) {
  const grown = useGrow(delay);
  const whole = Math.max(income, out);
  const outShare = whole > 0 ? out / whole : 0;
  const left = Math.max(0, income - out);
  return (
    <View style={[styles.track, { backgroundColor: theme.surface2 }]}>
      <Animated.View style={[styles.split, { transformOrigin: "left", transform: [{ scaleX: grown }] }]}>
        {out > 0 ? <View style={[styles.part, { flex: outShare, backgroundColor: theme.series[1] }]} /> : null}
        {left > 0 ? <View style={[styles.part, { flex: 1 - outShare, backgroundColor: theme.accent }]} /> : null}
      </Animated.View>
    </View>
  );
}

function Section({ theme, title, note, children }: { theme: Theme; title: string; note?: string; children: ReactNode }) {
  return (
    <View style={{ marginTop: 18 }}>
      <View style={styles.section}>
        <Text accessibilityRole="header" style={{ color: theme.text2, fontSize: 13, fontWeight: "600" }}>
          {title}
        </Text>
        {note ? <Text style={[{ color: theme.text2, fontSize: 13 }, NUM]}>{note}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function Line({ theme, title, under, amount, onPress }: { theme: Theme; title: string; under?: string | null; amount: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? "button" : undefined} accessibilityLabel={`${title}, ${amount}${under ? `, ${under}` : ""}`} style={({ pressed }) => [styles.line, { opacity: pressed ? 0.6 : 1 }]}>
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
      <Text style={[{ color: theme.text, fontSize: 16, fontWeight: "600" }, NUM]}>{amount}</Text>
      {onPress ? <Icon name="right" size={16} color={theme.text3} /> : null}
    </Pressable>
  );
}

function AccountDetail({ flow, theme, onEdit }: { flow: AccountFlow; theme: Theme; onEdit: (expense: Expense) => void }) {
  const money = useMoney();
  const colors = useCategoryColors();
  const detail = [flow.owner, flow.fundedBy ? `topped up from ${flow.fundedBy}` : null].filter(Boolean).join(" · ");
  return (
    <>
      <PopupTitle theme={theme} detail={detail || undefined}>
        {flow.name}
      </PopupTitle>
      <View style={[styles.figures, { backgroundColor: theme.surface2 }]}>
        <Stat label="To put in" value={money.round(flow.need)} />
        <Stat label="Goes out" value={money.round(flow.out)} />
        {flow.in > 0 ? <Stat label="Lands here" value={money.round(flow.in)} /> : null}
      </View>
      {flow.expenses.length ? (
        <Section theme={theme} title="Paid from it" note={items(flow.expenses.length)}>
          {flow.expenses.map((expense, index) => (
            <View key={expense.id}>
              {index ? <Divider /> : null}
              <ExpenseRow
                expense={expense}
                color={colors.get(expense.category_id) ?? theme.seriesOther}
                under={[expense.subcategory_obj?.name || expense.subcategory ? expense.category_name : null, dayLabel(expense.date.slice(0, 10))].filter(Boolean).join(" · ")}
                onPress={() => onEdit(expense)}
              />
            </View>
          ))}
        </Section>
      ) : null}
      {flow.incomes.length ? (
        <Section theme={theme} title="Lands here" note={money.round(flow.in)}>
          {flow.incomes.map((income, index) => (
            <View key={income.id}>
              {index ? <Divider /> : null}
              <Line theme={theme} title={income.source_name} under={income.is_one_time ? "One-off" : null} amount={money.money(income.amount)} />
            </View>
          ))}
        </Section>
      ) : null}
    </>
  );
}

function PersonDetail({ person, theme, onAccount }: { person: PersonFlow; theme: Theme; onAccount: (key: string) => void }) {
  const money = useMoney();
  const incomes = person.accounts.flatMap((flow) => flow.incomes.map((income) => ({ income, account: flow.name })));
  const paying = person.accounts.filter((flow) => flow.out > 0);
  return (
    <>
      <PopupTitle theme={theme} detail="What comes in, what the accounts pay, and what is left.">
        {person.name}
      </PopupTitle>
      <View style={[styles.figures, { backgroundColor: theme.surface2 }]}>
        <Stat label="Left" value={money.round(person.left)} tone={person.left < 0 ? "down" : undefined} />
        <Stat label="In" value={money.round(person.in)} />
        <Stat label="Out" value={money.round(person.out)} />
      </View>
      {incomes.length ? (
        <Section theme={theme} title="Comes in" note={money.round(person.in)}>
          {incomes.map(({ income, account }, index) => (
            <View key={income.id}>
              {index ? <Divider /> : null}
              <Line theme={theme} title={income.source_name} under={`On ${account}`} amount={money.money(income.amount)} />
            </View>
          ))}
        </Section>
      ) : null}
      {paying.length ? (
        <Section theme={theme} title="Goes out, by account" note={money.round(person.out)}>
          {paying.map((flow, index) => (
            <View key={flow.key}>
              {index ? <Divider /> : null}
              <Line
                theme={theme}
                title={flow.name}
                under={[flow.fundedBy ? `From ${flow.fundedBy}` : flow.owner, items(flow.expenses.length)].filter(Boolean).join(" · ")}
                amount={money.round(flow.out)}
                onPress={() => onAccount(flow.key)}
              />
            </View>
          ))}
        </Section>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  lead: { fontSize: 13.5, lineHeight: 19, marginTop: -6, marginBottom: 16 },
  head: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 9 },
  initial: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  info: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  track: { height: 10, borderRadius: 5, overflow: "hidden" },
  fill: { height: 10, borderRadius: 5, overflow: "hidden" },
  bands: { position: "absolute", top: -4, bottom: -4, left: -STEP, flexDirection: "row" },
  band: { width: 8, marginRight: STEP - 8, backgroundColor: "rgba(255,255,255,0.34)", transform: [{ skewX: "-24deg" }] },
  split: { flex: 1, flexDirection: "row", gap: 2 },
  part: { height: 10, borderRadius: 5 },
  ends: { flexDirection: "row", justifyContent: "space-between", marginTop: 6 },
  figures: { flexDirection: "row", gap: 12, borderRadius: 16, padding: 14 },
  section: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginBottom: 2 },
  line: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingVertical: 8 },
});
