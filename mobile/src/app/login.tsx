import { useRef, useState, type ComponentRef } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Redirect } from "expo-router";
import { Logo } from "@/components/Icon";
import { Notice } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useLayout } from "@/lib/layout";
import { useLock } from "@/lib/lock";
import { useTheme } from "@/lib/theme";
import { versionLabel } from "@/lib/version";

export default function LoginScreen() {
  const auth = useAuth();
  const lock = useLock();
  const theme = useTheme();
  const layout = useLayout();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const passwordField = useRef<ComponentRef<typeof TextInput>>(null);

  if (auth.status === "signedIn") return <Redirect href="/" />;

  const submit = async () => {
    if (busy) return;
    if (!email.trim() || !password) {
      setError("Enter your e-mail and password.");
      return;
    }
    setBusy(true);
    setError(null);
    const problem = await auth.signIn(email.trim(), password);
    setBusy(false);
    if (problem) setError(problem);
  };

  const input = [styles.input, { borderColor: theme.borderStrong, backgroundColor: theme.surface, color: theme.text }];

  return (
    <View style={{ flex: 1, backgroundColor: theme.background, paddingTop: layout.insets.top, paddingBottom: layout.insets.bottom }}>
      {/* Centred when there is room; on a small phone with the keyboard up it scrolls instead of being cut off. */}
      <ScrollView
        contentContainerStyle={styles.center}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.form}>
          <Logo size={56} />
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
            FinTrack
          </Text>
          <Text style={[styles.subtitle, { color: theme.text2 }]}>Sign in to see where your money goes.</Text>

          <Text style={[styles.label, { color: theme.text }]}>E-mail</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="username"
            keyboardType="email-address"
            returnKeyType="next"
            onSubmitEditing={() => passwordField.current?.focus()}
            accessibilityLabel="E-mail"
            placeholder="you@example.com"
            placeholderTextColor={theme.text3}
            style={input}
          />

          <Text style={[styles.label, { color: theme.text }]}>Password</Text>
          <TextInput
            ref={passwordField}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={() => void submit()}
            accessibilityLabel="Password"
            placeholderTextColor={theme.text3}
            style={input}
          />

          {error ? (
            <View style={{ marginTop: 16 }}>
              <Notice text={error} />
            </View>
          ) : null}

          <Pressable
            onPress={() => void submit()}
            disabled={busy}
            accessibilityRole="button"
            accessibilityState={{ busy }}
            style={({ pressed }) => [styles.button, { backgroundColor: theme.accent, opacity: busy || pressed ? 0.75 : 1 }]}
          >
            {busy ? <ActivityIndicator color={theme.accentInk} /> : <Text style={{ color: theme.accentInk, fontSize: 17, fontWeight: "600" }}>Sign in</Text>}
          </Pressable>

          <Text style={[styles.note, { color: theme.text2 }]}>
            {lock.available && lock.enabled
              ? `You only type the password once. After that the app opens with ${lock.name}.`
              : "You stay signed in on this phone until you sign out."}
          </Text>
          <Text style={[styles.note, { color: theme.text3, marginTop: 6 }]}>New here? Create your account on the website first.</Text>
        </View>
        <Text style={{ color: theme.text3, fontSize: 12, textAlign: "center", marginTop: 28 }}>{versionLabel()}</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 24, paddingVertical: 24 },
  form: { width: "100%", maxWidth: 420, alignSelf: "center" },
  title: { fontSize: 38, lineHeight: 44, fontWeight: "700", letterSpacing: -1, marginTop: 16 },
  subtitle: { fontSize: 17, lineHeight: 24, marginTop: 4, marginBottom: 12 },
  label: { fontSize: 15, fontWeight: "600", marginTop: 16, marginBottom: 8 },
  input: { height: 54, borderRadius: 16, borderWidth: 1, paddingHorizontal: 16, fontSize: 17 },
  button: { height: 54, borderRadius: 27, alignItems: "center", justifyContent: "center", marginTop: 22 },
  note: { fontSize: 14, lineHeight: 20, textAlign: "center", marginTop: 16 },
});
