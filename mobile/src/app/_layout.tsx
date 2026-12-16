import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ConfirmHost, SheetHost } from "@/components/Sheet";
import { AuthProvider } from "@/lib/auth";
import { LockProvider } from "@/lib/lock";
import { useTheme } from "@/lib/theme";

export default function RootLayout() {
  const theme = useTheme();
  return (
    <AuthProvider>
      {/* The lock draws its cover after everything inside it, so it sits above the screens and the pop-ups. */}
      <LockProvider>
        <StatusBar style={theme.dark ? "light" : "dark"} />
        {/* No system header: each screen has its own title. */}
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.background } }} />
        {/* Pop-ups asked for from any screen, and the "are you sure?" question. */}
        <SheetHost />
        <ConfirmHost />
      </LockProvider>
    </AuthProvider>
  );
}
