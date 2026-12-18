import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { forgetChoices } from "@/components/ExpenseSheet";
import { Icon, type IconName } from "@/components/Icon";
import { Button, Card, Divider, RoundButton, Screen, Segmented } from "@/components/ui";
import { resetAssistant } from "@/lib/assistantStore";
import { useAuth } from "@/lib/auth";
import { confirmDestructive } from "@/lib/confirm";
import { LOCK_AFTER_CHOICES, useLock } from "@/lib/lock";
import { updatePrefs, usePrefs, type Prefs } from "@/lib/prefs";
import { useTheme } from "@/lib/theme";
import { useAppUpdate } from "@/lib/useAppUpdate";
import { versionLabel } from "@/lib/version";

const APPEARANCES: readonly { value: Prefs["appearance"]; label: string }[] = [
  { value: "system", label: "Automatic" },
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
];

export default function SettingsScreen() {
  const theme = useTheme();
  const auth = useAuth();
  const lock = useLock();
  const prefs = usePrefs();
  const update = useAppUpdate();
  const [changing, setChanging] = useState(false);
  const [refused, setRefused] = useState(false);
  const user = auth.status === "signedIn" ? auth.user : null;
  // Settings has no place in the tab bar: the close button goes back to the tab it was opened from.
  const { from } = useLocalSearchParams<{ from?: string }>();

  const setFaceId = async (next: boolean) => {
    setChanging(true);
    setRefused(false);
    const ok = await lock.setEnabled(next);
    setChanging(false);
    if (!ok) setRefused(true);
  };

  const signOut = async () => {
    if (!(await confirmDestructive("Sign out?", "You will need your e-mail and password to get back in on this phone.", "Sign out"))) return;
    forgetChoices();
    resetAssistant();
    await auth.signOut();
    router.replace("/login");
  };

  const on = lock.available && lock.enabled;

  return (
    <Screen title="Settings" right={<RoundButton icon="close" label="Close settings" onPress={() => router.navigate(from === "control" ? "/control" : "/")} theme={theme} />}>
      {user ? (
        <Card>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <View style={[styles.avatar, { backgroundColor: theme.accentSoft }]}>
              <Text style={{ color: theme.accentText, fontSize: 20, fontWeight: "700" }}>{(user.full_name || user.email).trim().charAt(0).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: theme.text, fontSize: 18, fontWeight: "600" }}>
                {user.full_name || "Signed in"}
              </Text>
              <Text numberOfLines={1} style={{ color: theme.text2, fontSize: 14 }}>
                {user.email}
              </Text>
            </View>
          </View>
        </Card>
      ) : null}

      <Section title="Security">
        <Card>
          <Row icon="face" title={`Unlock with ${lock.name}`} dim={!lock.available}>
            <Switch
              value={on}
              onValueChange={(next) => void setFaceId(next)}
              disabled={!lock.available || changing}
              trackColor={{ true: theme.accent, false: theme.surface3 }}
              accessibilityLabel={`Unlock with ${lock.name}`}
            />
          </Row>
          <Text style={[styles.help, { color: refused ? theme.down : theme.text2 }]}>
            {!lock.available
              ? `${lock.name} is not set up on this phone. Set it up in the phone's Settings to use it here.`
              : refused
                ? `${lock.name} did not succeed, so the lock was left as it was.`
                : on
                  ? `The app asks for ${lock.name} when you open it, instead of your password. Amounts are hidden in the app switcher.`
                  : `Off: anyone who can open this phone can open FinTrack.`}
          </Text>
          {on ? (
            <>
              <Divider />
              <Text style={{ color: theme.text, fontSize: 16, marginTop: 14, marginBottom: 10 }}>Ask again after being away</Text>
              <Segmented options={LOCK_AFTER_CHOICES.map((choice) => ({ value: choice.seconds, label: choice.label }))} value={lock.after} onChange={lock.setAfter} />
            </>
          ) : null}
        </Card>
      </Section>

      <Section title="Display">
        <Card>
          <Row icon={prefs.hideAmounts ? "eyeOff" : "eye"} title="Hide amounts">
            <Switch
              value={prefs.hideAmounts}
              onValueChange={(next) => updatePrefs({ hideAmounts: next })}
              trackColor={{ true: theme.accent, false: theme.surface3 }}
              accessibilityLabel="Hide amounts"
            />
          </Row>
          <Text style={[styles.help, { color: theme.text2 }]}>Shows dots instead of every amount, for when someone can see your screen.</Text>
          <Divider />
          <Text style={{ color: theme.text, fontSize: 16, marginTop: 14, marginBottom: 10 }}>Appearance</Text>
          <Segmented options={APPEARANCES} value={prefs.appearance} onChange={(appearance) => updatePrefs({ appearance })} />
        </Card>
      </Section>

      <Section title="Assistant">
        <Pressable onPress={() => router.push("/assistant-team")} accessibilityRole="button" accessibilityLabel="Assistant team: models and web research" style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1 }]}>
          <Card>
            <Row icon="spark" title="Models and web research">
              <Icon name="right" size={18} color={theme.text3} strokeWidth={2} />
            </Row>
            <Text style={[styles.help, { color: theme.text2, marginBottom: 0 }]}>Which Claude model each member of the team runs on, and how hard it thinks.</Text>
          </Card>
        </Pressable>
      </Section>

      <Section title="About">
        <Card>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
            <Text style={{ color: theme.text, fontSize: 16 }}>Version</Text>
            <Text style={{ color: theme.text2, fontSize: 16, flexShrink: 1, textAlign: "right" }}>{versionLabel()}</Text>
          </View>
          {update.ready ? (
            <View style={{ marginTop: 14, gap: 8 }}>
              <Text style={{ color: theme.text2, fontSize: 14, lineHeight: 20 }}>A newer version has been downloaded. Restart to use it.</Text>
              <Button label="Restart now" icon="refresh" onPress={update.restart} />
            </View>
          ) : null}
          <Text style={[styles.help, { color: theme.text2, marginTop: 12, marginBottom: 0 }]}>
            Categories, accounts, recurring bills and income are set up on the website.
          </Text>
        </Card>
      </Section>

      <Button label="Sign out" kind="danger" icon="signOut" onPress={() => void signOut()} />
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <Text accessibilityRole="header" style={{ color: theme.text2, fontSize: 13, fontWeight: "600", marginLeft: 6 }}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function Row({ icon, title, dim = false, children }: { icon: IconName; title: string; dim?: boolean; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <Icon name={icon} size={22} color={dim ? theme.text3 : theme.text} />
      <Text style={{ color: dim ? theme.text2 : theme.text, fontSize: 17, flex: 1 }}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 40 },
  help: { fontSize: 14, lineHeight: 20, marginTop: 8, marginBottom: 14 },
});
