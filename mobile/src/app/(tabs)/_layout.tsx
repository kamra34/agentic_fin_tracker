import { View } from "react-native";
import { Redirect } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { TabBar } from "@/components/TabBar";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";

/** The main screens, with FinTrack's floating bar instead of the system's tab bar. */
export default function TabsLayout() {
  const auth = useAuth();
  const theme = useTheme();
  // Still reading the saved sign-in: show nothing yet rather than flash the sign-in screen.
  if (auth.status === "loading") return <View style={{ flex: 1, backgroundColor: theme.background }} />;
  if (auth.status === "signedOut") return <Redirect href="/login" />;
  return (
    <Tabs
      tabBar={(props) => <TabBar state={props.state} navigateToTab={props.navigateToTab} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: theme.background } }}
    >
      <Tabs.Screen name="index" options={{ title: "Home" }} />
      <Tabs.Screen name="month" options={{ title: "Month" }} />
      <Tabs.Screen name="wealth" options={{ title: "Wealth" }} />
      <Tabs.Screen name="control" options={{ title: "Control" }} />
      {/* Not in the bar: opened with the gear on Home and Control. */}
      <Tabs.Screen name="settings" options={{ title: "Settings" }} />
    </Tabs>
  );
}
