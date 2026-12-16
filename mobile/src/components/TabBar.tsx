import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ExpenseSheet } from "@/components/ExpenseSheet";
import { Icon, type IconName } from "@/components/Icon";
import { TAB_BAR_HEIGHT, useLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme";

const TABS: Record<string, { title: string; icon: IconName }> = {
  index: { title: "Home", icon: "home" },
  month: { title: "Month", icon: "month" },
  wealth: { title: "Wealth", icon: "wealth" },
  settings: { title: "Settings", icon: "settings" },
};

type Props = {
  state: { index: number; routes: { key: string; name: string }[] };
  /** Switch to a tab (what this router version hands a custom tab bar). */
  navigateToTab: (routeKey: string) => void;
};

/**
 * The bar at the bottom of the main screens: a capsule with the tabs, and
 * beside it the one solid button, +, which adds an expense from anywhere.
 */
export function TabBar({ state, navigateToTab }: Props) {
  const theme = useTheme();
  const { tabBarBottom, gutter } = useLayout();
  const [adding, setAdding] = useState(false);
  return (
    <View pointerEvents="box-none" style={[styles.bar, { bottom: tabBarBottom, left: gutter, right: gutter }]}>
      <View style={[styles.capsule, { backgroundColor: theme.surface2, borderColor: theme.borderStrong }]}>
        {state.routes.map((route, index) => {
          const tab = TABS[route.name];
          if (!tab) return null;
          const focused = state.index === index;
          const color = focused ? theme.accentText : theme.text2;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={tab.title}
              onPress={() => {
                if (!focused) navigateToTab(route.key);
              }}
              style={[styles.tab, focused && { backgroundColor: theme.accentSoft }]}
            >
              <Icon name={tab.icon} size={22} color={color} strokeWidth={focused ? 2 : 1.8} />
              <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ color, fontSize: 11, fontWeight: focused ? "600" : "400" }}>
                {tab.title}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable
        onPress={() => setAdding(true)}
        accessibilityRole="button"
        accessibilityLabel="Add an expense"
        style={({ pressed }) => [styles.plus, { backgroundColor: theme.accent, transform: [{ scale: pressed ? 0.94 : 1 }] }]}
      >
        <Icon name="plus" size={28} color={theme.accentInk} strokeWidth={2.3} />
      </Pressable>
      <ExpenseSheet request={adding ? {} : null} onClose={() => setAdding(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { position: "absolute", flexDirection: "row", alignItems: "center", gap: 10 },
  capsule: {
    flex: 1,
    height: TAB_BAR_HEIGHT,
    borderRadius: TAB_BAR_HEIGHT / 2,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 5,
    shadowColor: "#000000",
    shadowOpacity: 0.3,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  tab: { flex: 1, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", gap: 2 },
  plus: {
    width: TAB_BAR_HEIGHT,
    height: TAB_BAR_HEIGHT,
    borderRadius: TAB_BAR_HEIGHT / 2,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000000",
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
});
