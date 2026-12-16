import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Redirect, router } from "expo-router";
import { Appear, Aurora, Orb } from "@/components/assistant/Orb";
import { AGENTS, soft, toneOf } from "@/components/assistant/Turn";
import { Icon } from "@/components/Icon";
import { Button, Notice, NUM, RoundButton, Skeleton } from "@/components/ui";
import { describeError } from "@/lib/api";
import { loadAssistantSettings, modelName, saveAssistantSettings, testAssistantConnection, type AssistantSettings, type ConnectionTest, type EffortInfo, type ModelInfo, type Role, type TeamChoice } from "@/lib/assistant";
import { useAuth } from "@/lib/auth";
import { useLayout } from "@/lib/layout";
import { useTheme, type Theme } from "@/lib/theme";
import { dataChanged, useLoad } from "@/lib/useLoad";

/** The names of the effort levels as they fit under five narrow bars. */
const EFFORT_SHORT: Record<string, string> = { low: "Low", medium: "Medium", high: "High", xhigh: "Extra", max: "Max" };

/** Used when the server is older than this screen and sends no list of efforts. */
const EFFORTS: EffortInfo[] = [
  { id: "low", name: "Low" },
  { id: "medium", name: "Medium" },
  { id: "high", name: "High" },
  { id: "xhigh", name: "Extra high" },
  { id: "max", name: "Maximum" },
];

/** What the user has changed and not yet saved, laid over what the server has. */
type Edits = { roles: Record<string, { model?: string; effort?: string }>; web_search?: boolean };
const NO_EDITS: Edits = { roles: {} };

const dollars = (amount: number | undefined) => (amount === undefined ? "" : `$${amount < 1 ? amount.toFixed(2) : amount}`);

/**
 * The assistant's team: which Claude model each member runs on and how hard
 * it thinks, whether it may search the web, and a test of the connection.
 * Everyone can read it. Only an admin can change it, and a change applies to
 * everyone who uses FinTrack. The same settings as on the website.
 */
export default function AssistantTeamScreen() {
  const auth = useAuth();
  const theme = useTheme();
  const { insets, gutter, width, bottomSpace } = useLayout();
  const settings = useLoad(loadAssistantSettings, "assistant-settings");
  const [edits, setEdits] = useState<Edits>(NO_EDITS);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<ConnectionTest | null>(null);

  const data = settings.data;
  const form = useMemo<TeamChoice | null>(() => {
    if (!data) return null;
    return {
      roles: Object.fromEntries(data.roles.map((role) => [role.key, { model: edits.roles[role.key]?.model ?? role.model, effort: edits.roles[role.key]?.effort ?? role.effort }])),
      web_search: edits.web_search ?? data.web_search,
    };
  }, [data, edits]);

  if (auth.status === "loading") return <View style={{ flex: 1, backgroundColor: theme.background }} />;
  if (auth.status === "signedOut") return <Redirect href="/login" />;

  const canEdit = data?.can_edit === true;
  const dirty = !!data && !!form && (form.web_search !== data.web_search || data.roles.some((role) => form.roles[role.key].model !== role.model || form.roles[role.key].effort !== role.effort));

  const change = (next: Edits) => {
    setEdits(next);
    setSaved(false);
    setProblem(null);
    void Haptics.selectionAsync().catch(() => {});
  };
  const setRole = (key: string, patch: { model?: string; effort?: string }) => change({ ...edits, roles: { ...edits.roles, [key]: { ...edits.roles[key], ...patch } } });

  const save = async () => {
    if (!form || !dirty || saving) return;
    setSaving(true);
    setProblem(null);
    try {
      await saveAssistantSettings(form);
      // Show what the server now has before the changes are let go of, so nothing flickers back.
      await settings.reload();
      setEdits(NO_EDITS);
      setTest(null);
      setSaved(true);
      dataChanged();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err) {
      setProblem(describeError(err));
    } finally {
      setSaving(false);
    }
  };

  const runTest = async () => {
    if (testing) return;
    setTesting(true);
    setTest(null);
    setProblem(null);
    try {
      setTest(await testAssistantConnection());
    } catch (err) {
      setProblem(describeError(err));
    } finally {
      setTesting(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <Aurora width={width} height={240} />

      <View style={[styles.header, { paddingTop: insets.top + 8, paddingHorizontal: gutter }]}>
        <RoundButton icon="left" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/settings"))} theme={theme} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} accessibilityRole="header" style={{ color: theme.text, fontSize: 18, fontWeight: "700", letterSpacing: -0.3 }}>
            Assistant team
          </Text>
          <Text numberOfLines={1} style={{ color: theme.text2, fontSize: 12.5 }}>
            Models, effort and web research
          </Text>
        </View>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: 10, paddingBottom: bottomSpace + (dirty ? 84 : 0), gap: 14 }} showsVerticalScrollIndicator={false}>
        {settings.error && !data ? <Notice text={settings.error} onRetry={() => void settings.refresh()} /> : null}
        {!data || !form ? (
          settings.error ? null : (
            <>
              <Skeleton height={92} />
              <Skeleton height={250} />
              <Skeleton height={250} />
            </>
          )
        ) : (
          <>
            <Appear>
              <Text style={{ color: theme.text2, fontSize: 15, lineHeight: 21 }}>
                The assistant is a small team. Each member runs on a Claude model, and you choose which one and how hard it thinks.
                {canEdit ? " A change applies to everyone who uses FinTrack, from the next question." : " Only an administrator can change these."}
              </Text>
            </Appear>

            <Appear delay={40}>
              <Connection data={data} test={test} testing={testing} canTest={canEdit && data.connected} dirty={dirty} onTest={() => void runTest()} />
            </Appear>

            {data.roles.map((role, i) => (
              <Appear key={role.key} delay={90 + i * 50}>
                <Member
                  role={role}
                  choice={form.roles[role.key]}
                  models={data.models}
                  efforts={data.efforts?.length ? data.efforts : EFFORTS}
                  canEdit={canEdit}
                  off={role.key === "researcher" && !form.web_search}
                  onChange={(patch) => setRole(role.key, patch)}
                />
              </Appear>
            ))}

            <Appear delay={300}>
              <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border, gap: 8 }]}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <Icon name="globe" size={22} color={theme.text} />
                  <Text style={{ color: theme.text, fontSize: 17, flex: 1 }}>Web research</Text>
                  <Switch
                    value={form.web_search}
                    onValueChange={(next) => change({ ...edits, web_search: next })}
                    disabled={!canEdit}
                    trackColor={{ true: theme.accent, false: theme.surface3 }}
                    accessibilityLabel="Web research"
                  />
                </View>
                <Text style={{ color: theme.text2, fontSize: 14, lineHeight: 20 }}>
                  Lets the market researcher search the web for current prices and rates. Only the search words leave the app, never your figures. Web search must also be switched on for your Claude API account.
                </Text>
              </View>
            </Appear>

            <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 4 }}>
              <Icon name="alert" size={15} color={theme.text3} />
              <Text style={{ color: theme.text2, fontSize: 13, lineHeight: 18, flex: 1 }}>
                Bigger models and higher effort give better answers on hard questions, and are slower and cost more per question. The cost is charged to the Claude API key on the server.
              </Text>
            </View>

            {saved && !dirty ? (
              <View style={[styles.saved, { backgroundColor: theme.accentSoft }]} accessibilityRole="alert">
                <Icon name="check" size={17} color={theme.accentText} strokeWidth={2.4} />
                <Text style={{ color: theme.text, fontSize: 15, flex: 1 }}>Saved. It applies from the next question.</Text>
              </View>
            ) : null}
            {problem ? <Notice text={problem} /> : null}
          </>
        )}
      </ScrollView>

      {dirty ? (
        <View style={[styles.bar, { paddingHorizontal: gutter, paddingBottom: Math.max(insets.bottom, 12), backgroundColor: theme.background, borderTopColor: theme.border }]}>
          <View style={{ flex: 1 }}>
            <Button label="Discard" kind="quiet" onPress={() => change(NO_EDITS)} disabled={saving} />
          </View>
          <View style={{ flex: 1.6 }}>
            <Button label="Save changes" icon="check" onPress={() => void save()} busy={saving} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** Whether the server can reach Claude, and a way to prove it with the models chosen. */
function Connection({ data, test, testing, canTest, dirty, onTest }: { data: AssistantSettings; test: ConnectionTest | null; testing: boolean; canTest: boolean; dirty: boolean; onTest: () => void }) {
  const theme = useTheme();
  const ok = data.connected;
  return (
    <View style={[styles.card, { backgroundColor: ok ? theme.surface : theme.warningSoft, borderColor: ok ? theme.border : "transparent", gap: 12 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}>{ok ? <Orb size={28} active={testing} /> : <Icon name="alert" size={22} color={theme.warning} />}</View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: "600" }}>{ok ? "Connected to Claude" : "Not connected to Claude yet"}</Text>
          <Text style={{ color: theme.text2, fontSize: 13.5, lineHeight: 19 }}>
            {ok
              ? canTest
                ? "The server has an API key. The test checks that it works with the models chosen below."
                : "The server has an API key."
              : "Add a variable named ANTHROPIC_API_KEY, holding your Claude API key, to the server (in Railway: the service, then Variables). It restarts by itself."}
          </Text>
        </View>
      </View>

      {test ? (
        <View style={{ gap: 6 }} accessibilityRole="alert">
          {test.models.length === 0 ? <TestLine ok={false} name={test.message} theme={theme} /> : null}
          {test.models.map((result) => (
            <TestLine key={result.model} ok={result.ok} name={modelName(result.model, data.models)} message={result.message} theme={theme} />
          ))}
        </View>
      ) : null}

      {canTest ? (
        <>
          <Button label={testing ? "Asking each model…" : "Test connection"} kind="quiet" icon="refresh" onPress={onTest} busy={testing} disabled={dirty} />
          {dirty ? <Text style={{ color: theme.text3, fontSize: 12.5, textAlign: "center" }}>Save your changes first, then test.</Text> : null}
        </>
      ) : null}
    </View>
  );
}

function TestLine({ ok, name, message, theme }: { ok: boolean; name: string; message?: string; theme: Theme }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
      <View style={{ marginTop: 2 }}>
        <Icon name={ok ? "check" : "close"} size={15} color={ok ? theme.up : theme.down} strokeWidth={2.6} />
      </View>
      <Text style={{ color: theme.text, fontSize: 14, lineHeight: 19, flex: 1 }}>
        <Text style={{ fontWeight: "600" }}>{name}</Text>
        {message ? `  ${message}` : ""}
      </Text>
    </View>
  );
}

/** One member of the team: what it does, the model it runs on, and how hard it thinks. */
function Member({
  role,
  choice,
  models,
  efforts,
  canEdit,
  off,
  onChange,
}: {
  role: Role;
  choice: { model: string; effort: string };
  models: ModelInfo[];
  efforts: EffortInfo[];
  canEdit: boolean;
  off: boolean;
  onChange: (patch: { model?: string; effort?: string }) => void;
}) {
  const theme = useTheme();
  const tone = toneOf(role.key, theme);
  const model = models.find((m) => m.id === choice.model);
  const effort = efforts.find((e) => e.id === choice.effort);
  const level = Math.max(
    0,
    efforts.findIndex((e) => e.id === choice.effort),
  );
  const recommended = choice.model === role.default_model && choice.effort === role.default_effort;
  const hasDefault = !!role.default_model && !!role.default_effort;
  const price = model && model.input !== undefined && model.output !== undefined ? ` ${dollars(model.input)} in, ${dollars(model.output)} out per million tokens.` : "";

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border, gap: 14, opacity: off ? 0.55 : 1 }]}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
        <View style={[styles.avatar, { backgroundColor: soft(tone) }]}>
          <Icon name={(AGENTS[role.key] ?? AGENTS.coordinator).icon} size={20} color={tone} strokeWidth={2} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: "600" }}>{role.name}</Text>
            {recommended ? (
              <View style={[styles.badge, { backgroundColor: theme.accentSoft }]}>
                <Text maxFontSizeMultiplier={1.2} style={{ color: theme.accentText, fontSize: 11.5, fontWeight: "600" }}>
                  Recommended
                </Text>
              </View>
            ) : null}
          </View>
          <Text style={{ color: theme.text2, fontSize: 13.5, lineHeight: 19 }}>{off ? "Not used while web research is off." : role.job}</Text>
        </View>
      </View>

      <View style={{ gap: 8 }}>
        <Text style={[styles.label, { color: theme.text2 }]}>Model</Text>
        <View style={{ flexDirection: "row", gap: 6 }} accessibilityRole="radiogroup">
          {models.map((m) => {
            const on = m.id === choice.model;
            const [family, version] = splitName(modelName(m.id, models));
            return (
              <Pressable
                key={m.id}
                onPress={() => !on && onChange({ model: m.id })}
                disabled={!canEdit}
                accessibilityRole="radio"
                aria-checked={on}
                accessibilityState={{ checked: on, disabled: !canEdit }}
                accessibilityLabel={`${role.name}, model ${family} ${version}${m.id === role.default_model ? ", recommended" : ""}`}
                style={({ pressed }) => [styles.model, { backgroundColor: on ? soft(tone, 0.14) : theme.surface2, borderColor: on ? tone : theme.border, opacity: pressed ? 0.7 : 1 }]}
              >
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.2} style={{ color: on ? theme.text : theme.text2, fontSize: 14.5, fontWeight: on ? "700" : "500" }}>
                  {family}
                </Text>
                <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[{ color: on ? theme.text2 : theme.text3, fontSize: 12 }, NUM]}>
                  {version}
                </Text>
                {m.id === role.default_model ? <View style={[styles.star, { backgroundColor: on ? tone : theme.text3 }]} /> : null}
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
          <Text style={[styles.label, { color: theme.text2 }]}>Effort</Text>
          <Text style={{ color: theme.text, fontSize: 13.5, fontWeight: "600" }}>{effort?.name ?? choice.effort}</Text>
        </View>
        <View style={{ flexDirection: "row", gap: 6 }} accessibilityRole="radiogroup">
          {efforts.map((e, i) => {
            const on = e.id === choice.effort;
            return (
              <Pressable
                key={e.id}
                onPress={() => !on && onChange({ effort: e.id })}
                disabled={!canEdit}
                accessibilityRole="radio"
                aria-checked={on}
                accessibilityState={{ checked: on, disabled: !canEdit }}
                accessibilityLabel={`${role.name}, effort ${e.name}${e.id === role.default_effort ? ", recommended" : ""}`}
                style={({ pressed }) => [styles.effort, { opacity: pressed ? 0.6 : 1 }]}
              >
                <View style={styles.effortWell}>
                  <View style={{ height: 12 + i * 7, borderRadius: 6, backgroundColor: i <= level ? tone : theme.surface3, opacity: i <= level ? (on ? 1 : 0.55) : 1 }} />
                </View>
                <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ color: on ? theme.text : theme.text3, fontSize: 11.5, fontWeight: on ? "700" : "400", textAlign: "center" }}>
                  {EFFORT_SHORT[e.id] ?? e.name}
                </Text>
                {e.id === role.default_effort ? <View style={[styles.star, { position: "relative", top: 0, right: 0, alignSelf: "center", backgroundColor: on ? tone : theme.text3 }]} /> : <View style={{ height: 5 }} />}
              </Pressable>
            );
          })}
        </View>
      </View>

      <Text style={{ color: theme.text2, fontSize: 13, lineHeight: 18 }}>
        {model?.note ?? ""}
        {price}
        {effort?.note ? ` Effort: ${effort.note.charAt(0).toLowerCase()}${effort.note.slice(1)}` : ""}
      </Text>

      {hasDefault ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <View style={[styles.star, { position: "relative", top: 0, right: 0, backgroundColor: theme.text3 }]} />
          <Text style={{ color: theme.text3, fontSize: 12.5, flex: 1 }}>Recommended</Text>
          {canEdit && !recommended ? (
            <Pressable onPress={() => onChange({ model: role.default_model, effort: role.default_effort })} accessibilityRole="button" accessibilityLabel={`Use the recommended setup for ${role.name}`} hitSlop={10}>
              <Text style={{ color: theme.accentText, fontSize: 13.5, fontWeight: "600" }}>Use recommended</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** "Opus 5.5" as its two parts, for a tile with the family over the version. */
function splitName(name: string): [string, string] {
  const at = name.lastIndexOf(" ");
  return at < 0 ? [name, ""] : [name.slice(0, at), name.slice(at + 1)];
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingBottom: 8 },
  card: { borderRadius: 22, borderWidth: 1, padding: 16 },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 9 },
  label: { fontSize: 12.5, fontWeight: "600", letterSpacing: 0.2 },
  model: { flex: 1, minWidth: 0, minHeight: 56, borderRadius: 14, borderWidth: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, gap: 1 },
  star: { position: "absolute", top: 6, right: 6, width: 5, height: 5, borderRadius: 3 },
  effort: { flex: 1, minWidth: 0, gap: 5 },
  effortWell: { height: 44, justifyContent: "flex-end" },
  saved: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderRadius: 16 },
  bar: { flexDirection: "row", gap: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
});
