import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { Redirect, router } from "expo-router";
import { Appear, Aurora, Orb } from "@/components/assistant/Orb";
import { AGENTS, AssistantTurn, ModelChip, soft, toneOf } from "@/components/assistant/Turn";
import { Icon, type IconName } from "@/components/Icon";
import { Popup, PopupActions, PopupTitle } from "@/components/Sheet";
import { Button, Notice, RoundButton, Skeleton } from "@/components/ui";
import { describeError } from "@/lib/api";
import { deleteChat, loadAssistantSettings, loadChats, renameChat, SUGGESTIONS, whenLabel, type AssistantSettings, type ChatSummary } from "@/lib/assistant";
import { ask, chatDeleted, chatRenamed, newChat, openChat, reloadChat, retry, stop, useAssistant } from "@/lib/assistantStore";
import { useAuth } from "@/lib/auth";
import { confirmDestructive } from "@/lib/confirm";
import { useKeyboardVisible, useLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme";
import { useLoad } from "@/lib/useLoad";

/**
 * The assistant: ask about your money in your own words. A small team of
 * Claude models works the answer out, and the screen shows who is doing what
 * while they do. The same chats as on the website.
 */
export default function AssistantScreen() {
  const auth = useAuth();
  const theme = useTheme();
  const { insets, gutter, width } = useLayout();
  const keyboard = useKeyboardVisible();
  const { thread, run, saved } = useAssistant();
  const settings = useLoad(loadAssistantSettings, "assistant-settings");
  const [draft, setDraft] = useState("");
  const [chatsOpen, setChatsOpen] = useState(false);
  const [away, setAway] = useState(false);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const stuck = useRef(true);

  const mine = run !== null && run.threadKey === thread.key;
  const running = run?.status === "running";
  const empty = thread.items.length === 0 && !mine && !thread.loading && !thread.error;
  const connected = settings.data ? settings.data.connected : true;
  const canAsk = !running && !thread.loading && connected;
  const isAdmin = auth.status === "signedIn" && auth.user.is_superuser === true;
  const models = settings.data?.models;

  const toEnd = useCallback((animated: boolean) => {
    stuck.current = true;
    setAway(false);
    scroller.current?.scrollToEnd({ animated });
  }, []);

  const send = useCallback(
    (question: string) => {
      if (!ask(question)) return;
      setDraft("");
      // After the question has been drawn.
      setTimeout(() => toEnd(true), 60);
    },
    [toEnd],
  );

  const again = useCallback(() => {
    if (retry()) setTimeout(() => toEnd(true), 60);
  }, [toEnd]);

  // A chat that has just been opened starts at its newest message.
  const seenThread = useRef(thread.key);
  useEffect(() => {
    if (seenThread.current === thread.key && !thread.loading) return;
    seenThread.current = thread.key;
    stuck.current = true;
    setAway(false);
  }, [thread.key, thread.loading]);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const fromEnd = contentSize.height - layoutMeasurement.height - contentOffset.y;
    stuck.current = fromEnd < 90;
    const far = fromEnd > 260;
    if (far !== away) setAway(far);
  };

  if (auth.status === "loading") return <View style={{ flex: 1, backgroundColor: theme.background }} />;
  if (auth.status === "signedOut") return <Redirect href="/login" />;

  const firstName = (auth.user.full_name ?? "").trim().split(/\s+/)[0];
  const lastAnswer = [...thread.items].reverse().find((item) => item.kind === "answer")?.key;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: theme.background }}>
      <Aurora width={width} height={empty ? 460 : 240} />

      <View style={[styles.header, { paddingTop: insets.top + 8, paddingHorizontal: gutter }]}>
        <RoundButton icon="left" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} theme={theme} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} accessibilityRole="header" style={{ color: theme.text, fontSize: 18, fontWeight: "700", letterSpacing: -0.3 }}>
            {thread.title || "Assistant"}
          </Text>
          {thread.title ? (
            <Text numberOfLines={1} style={{ color: theme.text2, fontSize: 12.5 }}>
              Assistant
            </Text>
          ) : null}
        </View>
        <RoundButton icon="chats" label="Your chats" onPress={() => setChatsOpen(true)} theme={theme} />
        <RoundButton icon="compose" label="New chat" onPress={newChat} theme={theme} disabled={empty} />
      </View>

      <ScrollView
        ref={scroller}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: 14, paddingBottom: 24, gap: 18, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={64}
        onScroll={onScroll}
        onContentSizeChange={() => {
          // Follow the answer as it grows, unless the reader has scrolled up to read something.
          if (stuck.current && !empty) scroller.current?.scrollToEnd({ animated: false });
        }}
      >
        {!connected ? (
          <View style={[styles.offline, { backgroundColor: theme.warningSoft }]} accessibilityRole="alert">
            <Icon name="alert" size={18} color={theme.warning} />
            <Text style={{ color: theme.text, fontSize: 15, lineHeight: 21, flex: 1 }}>
              The assistant is not connected to Claude yet. {isAdmin ? "Add ANTHROPIC_API_KEY to the server's variables, then test it under Settings, Assistant." : "Ask the person who runs FinTrack to connect it."}
            </Text>
          </View>
        ) : null}

        {thread.error ? <Notice text={thread.error} onRetry={reloadChat} /> : null}
        {thread.loading ? (
          <>
            <Skeleton height={44} style={{ width: "62%", alignSelf: "flex-end" }} />
            <Skeleton height={54} />
            <Skeleton height={170} />
          </>
        ) : null}

        {empty ? <Welcome name={firstName} settings={settings.data} canAsk={canAsk} onAsk={send} /> : null}

        {thread.items.map((item) =>
          item.kind === "question" ? (
            <Question key={item.key} text={item.text} />
          ) : (
            <AssistantTurn key={item.key} turn={item.turn} models={models} isAdmin={isAdmin} isLast={item.key === lastAnswer && !mine} canAsk={canAsk} onAsk={send} onRetry={item.key === lastAnswer && !mine ? again : undefined} />
          ),
        )}

        {mine && run ? (
          <>
            <Question text={run.question} />
            <AssistantTurn turn={run.turn} live models={models} isAdmin={isAdmin} canAsk={false} onAsk={send} />
          </>
        ) : null}
      </ScrollView>

      {away ? (
        <Pressable onPress={() => toEnd(true)} accessibilityRole="button" accessibilityLabel="Go to the latest" style={[styles.jump, { bottom: (keyboard ? 8 : Math.max(insets.bottom, 12)) + 70, backgroundColor: theme.surface2, borderColor: theme.borderStrong }]}>
          <Icon name="arrowDown" size={18} color={theme.text} strokeWidth={2} />
        </Pressable>
      ) : null}

      <View style={{ paddingHorizontal: gutter, paddingTop: 6, paddingBottom: keyboard ? 8 : Math.max(insets.bottom, 12) }}>
        {running && !mine ? (
          <Pressable onPress={() => run && run.conversationId !== null && openChat(run.conversationId)} accessibilityRole="button" style={[styles.elsewhere, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
            <Orb size={16} active />
            <Text numberOfLines={1} style={{ color: theme.text2, fontSize: 13.5, flex: 1 }}>
              An answer is being worked out in another chat
            </Text>
            <Text style={{ color: theme.accentText, fontSize: 13.5, fontWeight: "600" }}>Show</Text>
          </Pressable>
        ) : null}
        <Composer value={draft} onChange={setDraft} onSend={() => send(draft)} onStop={stop} running={running} canAsk={canAsk} />
      </View>

      <Chats visible={chatsOpen} onClose={() => setChatsOpen(false)} activeId={thread.id} runningId={running ? (run?.conversationId ?? null) : null} saved={saved} />
    </KeyboardAvoidingView>
  );
}

/** What was asked: a bubble on the right. */
function Question({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <Appear style={{ alignSelf: "flex-end", maxWidth: "86%" }}>
      <View style={[styles.question, { backgroundColor: theme.accentSoft, borderColor: soft(theme.accent, 0.3) }]}>
        <Text selectable style={{ color: theme.text, fontSize: 16, lineHeight: 22 }}>
          {text}
        </Text>
      </View>
    </Appear>
  );
}

/** The empty chat: the mark, a greeting, questions to start from, and who will answer. */
function Welcome({ name, settings, canAsk, onAsk }: { name: string; settings: AssistantSettings | null; canAsk: boolean; onAsk: (question: string) => void }) {
  const theme = useTheme();
  const team = settings?.roles.filter((role) => role.key !== "helper" && (role.key !== "researcher" || settings.web_search)) ?? [];
  return (
    <View style={{ gap: 22, paddingTop: 10 }}>
      <Appear style={{ alignItems: "center", gap: 14 }}>
        <View style={{ height: 96, justifyContent: "center" }}>
          <Orb size={76} />
        </View>
        <View style={{ alignItems: "center", gap: 6 }}>
          <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 27, lineHeight: 33, fontWeight: "700", letterSpacing: -0.7, textAlign: "center" }}>
            {name ? `What would you like to know, ${name}?` : "What would you like to know?"}
          </Text>
          <Text style={{ color: theme.text2, fontSize: 15, lineHeight: 21, textAlign: "center", maxWidth: 330 }}>
            Ask in your own words. A small team reads your own figures, looks things up when that helps, and shows its work.
          </Text>
        </View>
      </Appear>

      <View style={{ gap: 8 }}>
        {SUGGESTIONS.map((suggestion, i) => (
          <Appear key={suggestion.text} delay={80 + i * 55}>
            <Pressable
              onPress={() => onAsk(suggestion.text)}
              disabled={!canAsk}
              accessibilityRole="button"
              accessibilityLabel={suggestion.text}
              style={({ pressed }) => [styles.suggestion, { backgroundColor: theme.surface, borderColor: theme.border, opacity: !canAsk ? 0.5 : pressed ? 0.7 : 1, transform: [{ scale: pressed ? 0.985 : 1 }] }]}
            >
              <View style={[styles.suggestionIcon, { backgroundColor: theme.accentSoft }]}>
                <Icon name={suggestion.icon as IconName} size={18} color={theme.accentText} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: theme.text2, fontSize: 12, fontWeight: "600" }}>{suggestion.label}</Text>
                <Text style={{ color: theme.text, fontSize: 15, lineHeight: 20 }}>{suggestion.text}</Text>
              </View>
              <Icon name="right" size={16} color={theme.text3} strokeWidth={2} />
            </Pressable>
          </Appear>
        ))}
      </View>

      {team.length ? (
        <Appear delay={460} style={{ gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, marginHorizontal: 6 }}>
            <Text accessibilityRole="header" style={{ color: theme.text2, fontSize: 13, fontWeight: "600" }}>
              Who answers
            </Text>
            <Pressable onPress={() => router.push("/assistant-team")} accessibilityRole="button" hitSlop={10} style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }]}>
              <Text style={{ color: theme.accentText, fontSize: 13.5, fontWeight: "600" }}>{settings?.can_edit ? "Change models" : "About the team"}</Text>
            </Pressable>
          </View>
          <View style={[styles.team, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            {team.map((role, i) => {
              const tone = toneOf(role.key, theme);
              return (
                <View key={role.key} style={[styles.teamRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.borderStrong }]}>
                  <View style={[styles.teamIcon, { backgroundColor: soft(tone) }]}>
                    <Icon name={(AGENTS[role.key] ?? AGENTS.coordinator).icon} size={18} color={tone} strokeWidth={2} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Text numberOfLines={1} style={{ color: theme.text, fontSize: 15, fontWeight: "600", flexShrink: 1 }}>
                        {role.name}
                      </Text>
                      <ModelChip id={role.model} models={settings?.models} />
                    </View>
                    <Text style={{ color: theme.text2, fontSize: 13.5, lineHeight: 19 }}>{role.job}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        </Appear>
      ) : null}
    </View>
  );
}

/** Where a question is typed. The button sends it, or stops the answer underway. */
function Composer({ value, onChange, onSend, onStop, running, canAsk }: { value: string; onChange: (text: string) => void; onSend: () => void; onStop: () => void; running: boolean; canAsk: boolean }) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const ready = canAsk && value.trim().length > 0;
  return (
    <View style={[styles.composer, { backgroundColor: theme.surface, borderColor: focused ? soft(theme.accent, 0.6) : theme.borderStrong }]}>
      <TextInput
        value={value}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={running ? "The team is working…" : "Ask about your money"}
        placeholderTextColor={theme.text3}
        multiline
        // One line to start with; it grows with what is typed (a phone does this by itself).
        rows={1}
        maxLength={2000}
        accessibilityLabel="Your question"
        // In the browser build, Enter sends and Shift+Enter starts a new line; a phone has the button.
        onKeyPress={(event) => {
          const key = event.nativeEvent as { key: string; shiftKey?: boolean };
          if (Platform.OS === "web" && key.key === "Enter" && !key.shiftKey) {
            event.preventDefault();
            if (ready) onSend();
          }
        }}
        style={[styles.input, { color: theme.text }]}
      />
      {running ? (
        <Pressable onPress={onStop} accessibilityRole="button" accessibilityLabel="Stop the answer" style={({ pressed }) => [styles.send, { backgroundColor: theme.surface3, opacity: pressed ? 0.6 : 1 }]}>
          <Icon name="stop" size={22} color={theme.text} strokeWidth={2.2} />
        </Pressable>
      ) : (
        <Pressable
          onPress={onSend}
          disabled={!ready}
          accessibilityRole="button"
          accessibilityLabel="Ask"
          accessibilityState={{ disabled: !ready }}
          style={({ pressed }) => [styles.send, { backgroundColor: ready ? theme.accent : theme.surface3, transform: [{ scale: pressed ? 0.92 : 1 }] }]}
        >
          <Icon name="up" size={22} color={ready ? theme.accentInk : theme.text3} strokeWidth={2.3} />
        </Pressable>
      )}
    </View>
  );
}

/** The saved chats: open one, rename it, delete it, or start a new one. */
function Chats({ visible, onClose, activeId, runningId, saved }: { visible: boolean; onClose: () => void; activeId: number | null; runningId: number | null; saved: number }) {
  const theme = useTheme();
  const [items, setItems] = useState<ChatSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<ChatSummary | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  // Read the list when the sheet opens, and again whenever a chat was saved, renamed or deleted.
  useEffect(() => {
    if (!visible) return undefined;
    let current = true;
    loadChats()
      .then((list) => {
        if (!current) return;
        setItems(list);
        setError(null);
      })
      .catch((err: unknown) => {
        if (current) setError(describeError(err));
      });
    return () => {
      current = false;
    };
  }, [visible, saved]);

  const remove = async (chat: ChatSummary) => {
    if (!(await confirmDestructive("Delete this chat?", `"${chat.title}" and its answers are removed here and on the website.`, "Delete"))) return;
    try {
      await deleteChat(chat.id);
      setItems((list) => list?.filter((item) => item.id !== chat.id) ?? null);
      chatDeleted(chat.id);
    } catch (err) {
      setError(describeError(err));
    }
  };

  const rename = async () => {
    const title = name.trim();
    if (!renaming || !title) return;
    setBusy(true);
    try {
      await renameChat(renaming.id, title);
      chatRenamed(renaming.id, title);
      setRenaming(null);
    } catch (err) {
      setError(describeError(err));
      setRenaming(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Popup
        visible={visible}
        onClose={onClose}
        placement="bottom"
        footer={
          <Button
            label="New chat"
            icon="compose"
            onPress={() => {
              newChat();
              onClose();
            }}
          />
        }
      >
        <PopupTitle theme={theme} detail="The same chats as on the website.">
          Your chats
        </PopupTitle>
        {error ? <Notice text={error} /> : null}
        {items === null && !error ? (
          <View style={{ paddingVertical: 28 }}>
            <ActivityIndicator color={theme.text2} />
          </View>
        ) : null}
        {items?.length === 0 ? <Text style={{ color: theme.text2, fontSize: 15, lineHeight: 21, paddingVertical: 18, textAlign: "center" }}>Nothing yet. What you ask is kept here.</Text> : null}
        <View style={{ marginBottom: 10 }}>
          {items?.map((chat, i) => {
            const active = chat.id === activeId;
            return (
              <View key={chat.id} style={[styles.chat, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.borderStrong }]}>
                <Pressable
                  onPress={() => {
                    openChat(chat.id, chat.title);
                    onClose();
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={({ pressed }) => [{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56, opacity: pressed ? 0.6 : 1 }]}
                >
                  {chat.id === runningId ? <Orb size={14} active /> : <View style={{ width: 8, height: 8, borderRadius: 4, marginHorizontal: 3, backgroundColor: active ? theme.accent : theme.surface3 }} />}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ color: theme.text, fontSize: 16, fontWeight: active ? "600" : "400" }}>
                      {chat.title}
                    </Text>
                    <Text numberOfLines={1} style={{ color: theme.text3, fontSize: 13 }}>
                      {chat.id === runningId ? "Working on an answer" : whenLabel(chat.updated_at)}
                    </Text>
                  </View>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setName(chat.title);
                    setRenaming(chat);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Rename ${chat.title}`}
                  hitSlop={6}
                  style={({ pressed }) => [styles.chatAction, { opacity: pressed ? 0.5 : 1 }]}
                >
                  <Icon name="pen" size={18} color={theme.text2} />
                </Pressable>
                <Pressable onPress={() => void remove(chat)} accessibilityRole="button" accessibilityLabel={`Delete ${chat.title}`} hitSlop={6} style={({ pressed }) => [styles.chatAction, { opacity: pressed ? 0.5 : 1 }]}>
                  <Icon name="trash" size={18} color={theme.text2} />
                </Pressable>
              </View>
            );
          })}
        </View>
      </Popup>

      <Popup visible={renaming !== null} onClose={() => setRenaming(null)}>
        <PopupTitle theme={theme}>Rename chat</PopupTitle>
        <TextInput
          value={name}
          onChangeText={setName}
          autoFocus
          maxLength={120}
          returnKeyType="done"
          onSubmitEditing={() => void rename()}
          accessibilityLabel="The chat's name"
          placeholderTextColor={theme.text3}
          style={[styles.rename, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.borderStrong }]}
        />
        <PopupActions theme={theme} actionLabel="Save" onCancel={() => setRenaming(null)} onAction={() => void rename()} busy={busy} disabled={!name.trim()} />
      </Popup>
    </>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingBottom: 8 },
  offline: { flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 14, borderRadius: 16 },
  question: { borderRadius: 22, borderBottomRightRadius: 8, borderWidth: 1, paddingHorizontal: 15, paddingVertical: 10 },
  suggestion: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 60, borderRadius: 18, borderWidth: 1 },
  suggestionIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  team: { borderRadius: 20, borderWidth: 1, paddingHorizontal: 14 },
  teamRow: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 13 },
  teamIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, borderRadius: 26, borderWidth: 1, paddingLeft: 16, paddingRight: 6, paddingVertical: 6 },
  input: { flex: 1, fontSize: 16, lineHeight: 21, minHeight: 40, maxHeight: 128, paddingTop: 9, paddingBottom: 9, paddingHorizontal: 0 },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  jump: { position: "absolute", alignSelf: "center", width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  elsewhere: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 40, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, marginBottom: 8 },
  chat: { flexDirection: "row", alignItems: "center", gap: 4 },
  chatAction: { width: 40, height: 44, alignItems: "center", justifyContent: "center" },
  rename: { height: 50, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, fontSize: 17 },
});
