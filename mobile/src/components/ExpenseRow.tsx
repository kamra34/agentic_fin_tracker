import { Pressable, StyleSheet, Text, View } from "react-native";
import { soft } from "@/components/assistant/Turn";
import { NUM, useMoney } from "@/components/ui";
import { subcategoryOf, type Expense } from "@/lib/data";
import { useTheme } from "@/lib/theme";

/** What an expense is called: its subcategory or typed name, or else its category. */
export function expenseName(expense: Expense): string {
  return subcategoryOf(expense) ?? expense.category_name ?? "Expense";
}

/**
 * One expense on one line: a tile in its category's colour, its name, a line
 * of detail under it and the amount. Tapping it opens it for changing.
 */
export function ExpenseRow({ expense, color, under, onPress }: { expense: Expense; color: string; under?: string; onPress?: () => void }) {
  const theme = useTheme();
  const money = useMoney();
  const name = expenseName(expense);
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${money.money(expense.amount ?? 0)}${under ? `, ${under}` : ""}. Change`}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={[styles.tile, { backgroundColor: soft(color, theme.dark ? 0.22 : 0.16) }]}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: theme.text, fontSize: 16, lineHeight: 21, fontWeight: "500" }}>
          {name}
        </Text>
        {under ? (
          <Text numberOfLines={1} style={{ color: theme.text2, fontSize: 13, lineHeight: 17 }}>
            {under}
          </Text>
        ) : null}
      </View>
      <Text style={[{ color: theme.text, fontSize: 16, fontWeight: "600" }, NUM]}>{money.money(expense.amount ?? 0)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58, paddingVertical: 8 },
  tile: { width: 38, height: 38, borderRadius: 13, alignItems: "center", justifyContent: "center" },
});
