import { useSyncExternalStore } from "react";
import * as Haptics from "expo-haptics";
import { ApiError, apiStream, describeError } from "./api";
import { loadChat, turnOf, type Step, type StreamEvent, type Turn } from "./assistant";

/**
 * The chat on screen and the answer being worked on. Both live outside React,
 * so an answer keeps arriving when you leave the Assistant screen, and the
 * chat is as you left it when you come back. One answer at a time.
 */

export type Item = { kind: "question"; key: string; text: string } | { kind: "answer"; key: string; turn: Turn };

export type Thread = {
  /** This phone's own name for the chat on screen; a new one each time a chat is opened or started. */
  key: string;
  /** The server's id, once the chat has been saved there. */
  id: number | null;
  title: string | null;
  items: Item[];
  loading: boolean;
  error: string | null;
};

export type Run = {
  key: string;
  /** The chat this answer belongs to (`Thread.key`). */
  threadKey: string;
  conversationId: number | null;
  question: string;
  status: "running" | "done" | "error" | "stopped";
  turn: Turn;
};

type State = {
  thread: Thread;
  run: Run | null;
  /** Goes up whenever the list of saved chats may have changed. */
  saved: number;
};

let counter = 0;
const newKey = () => `${Date.now().toString(36)}-${(counter += 1)}`;
const emptyThread = (): Thread => ({ key: newKey(), id: null, title: null, items: [], loading: false, error: null });

let thread: Thread = emptyThread();
let run: Run | null = null;
let saved = 0;
let controller: AbortController | null = null;

let snapshot: State = { thread, run, saved };
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function flush(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  snapshot = { thread: { ...thread }, run: run ? { ...run, turn: { ...run.turn } } : null, saved };
  for (const listener of listeners) listener();
}

/**
 * Words can arrive dozens of times a second, so the screen is told about
 * twenty times a second at most. Anything that starts or ends something is shown at once.
 */
function changed(now = false): void {
  if (now) flush();
  else if (!timer) timer = setTimeout(flush, 50);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAssistant(): State {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => snapshot,
  );
}

function apply(current: Run, event: StreamEvent): void {
  const turn = current.turn;
  switch (event.type) {
    case "start":
    case "title":
      current.conversationId = event.conversation_id;
      if (thread.key === current.threadKey) {
        thread.id = event.conversation_id;
        thread.title = event.title;
      }
      if (event.type === "start") saved += 1;
      break;
    case "step": {
      const at = turn.steps.findIndex((step) => step.id === event.step.id);
      const step: Step = { ...event.step, t0: at === -1 ? Date.now() : turn.steps[at].t0 };
      turn.steps = at === -1 ? [...turn.steps, step] : turn.steps.map((old, index) => (index === at ? step : old));
      break;
    }
    case "step_text":
      turn.steps = turn.steps.map((step) => (step.id === event.id ? { ...step, detail: { ...step.detail, text: (step.detail?.text ?? "") + event.delta } } : step));
      break;
    case "text":
      turn.text += event.delta;
      break;
    case "text_reset":
      turn.text = "";
      break;
    case "chart":
      turn.charts = [...turn.charts, event.chart];
      break;
    case "followups":
      turn.followups = event.items ?? [];
      break;
    case "done":
      current.status = "done";
      turn.ms = event.meta?.ms ?? Date.now() - (turn.startedAt ?? Date.now());
      turn.cost = event.meta?.cost_usd;
      turn.usage = event.meta?.usage;
      if (event.meta?.steps) turn.steps = event.meta.steps;
      break;
    case "error":
      current.status = "error";
      turn.error = event.message;
      break;
    default:
  }
}

/** Ask a question in the chat on screen. Returns false when an answer is already underway. */
export function ask(question: string): boolean {
  const text = question.trim();
  if (!text || run?.status === "running" || thread.loading) return false;
  const mine: Run = {
    key: newKey(),
    threadKey: thread.key,
    conversationId: thread.id,
    question: text,
    status: "running",
    turn: { text: "", steps: [], charts: [], followups: [], startedAt: Date.now() },
  };
  run = mine;
  const abort = new AbortController();
  controller = abort;
  changed(true);
  void Haptics.selectionAsync().catch(() => {});

  const live = () => run === mine;
  apiStream(
    "/api/chat/stream",
    { message: text, conversation_id: mine.conversationId },
    (event) => {
      if (!live() || mine.status !== "running") return;
      const type = (event as StreamEvent).type;
      apply(mine, event as StreamEvent);
      changed(type === "start" || type === "done" || type === "error" || type === "step");
    },
    abort.signal,
  )
    .then(() => {
      if (mine.status !== "running") return;
      mine.status = "error";
      mine.turn.error = "The connection closed before the answer was finished. Whatever was worked out so far is kept in this chat.";
    })
    .catch((err: unknown) => {
      if (mine.status !== "running") return;
      if (abort.signal.aborted) {
        mine.status = "stopped";
        mine.turn.stopped = true;
      } else {
        mine.status = "error";
        mine.turn.error = err instanceof ApiError ? err.message : "The connection was lost before the answer was finished. Check your connection and try again.";
      }
    })
    .finally(() => {
      if (controller === abort) controller = null;
      if (!live()) return;
      const turn = mine.turn;
      turn.ms ??= Date.now() - (turn.startedAt ?? Date.now());
      // Nothing is still happening once the answer has ended, whatever the last event said.
      turn.steps = turn.steps.map((step) => (step.status === "running" ? { ...step, status: mine.status === "done" ? "done" : "stopped" } : step));
      // The answer takes its place in the chat it belongs to, if that chat is still the one open.
      if (thread.key === mine.threadKey) {
        thread.items = [...thread.items, { kind: "question", key: `${mine.key}-q`, text: mine.question }, { kind: "answer", key: `${mine.key}-a`, turn: { ...turn } }];
      }
      run = null;
      saved += 1;
      changed(true);
      if (mine.status === "done") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    });
  return true;
}

/** Stop the answer underway. The server stops working on it and keeps what there was. */
export function stop(): void {
  controller?.abort();
}

/** Ask the last question again after an answer that did not finish. */
export function retry(): boolean {
  if (run?.status === "running") return false;
  const last = thread.items[thread.items.length - 1];
  const before = thread.items[thread.items.length - 2];
  if (last?.kind !== "answer" || before?.kind !== "question") return false;
  thread.items = thread.items.slice(0, -2);
  return ask(before.text);
}

/** Start an empty chat. An answer underway for another chat carries on and is saved there. */
export function newChat(): void {
  thread = emptyThread();
  changed(true);
}

/** Open a saved chat. */
export function openChat(id: number, title: string | null = null): void {
  if (thread.id === id && !thread.error) return;
  const opened: Thread = { ...emptyThread(), id, title, loading: true };
  thread = opened;
  // The answer underway is for this chat: it shows here again.
  if (run && run.conversationId === id) run.threadKey = opened.key;
  changed(true);
  loadChat(id)
    .then((chat) => {
      if (thread !== opened) return;
      let messages = chat.messages;
      // The server already has the question that is being answered; the live answer shows it.
      const last = messages[messages.length - 1];
      if (run && run.threadKey === opened.key && last?.role === "user") messages = messages.slice(0, -1);
      opened.items = messages.map(
        (message): Item =>
          message.role === "user" ? { kind: "question", key: `m${message.id}`, text: message.content } : { kind: "answer", key: `m${message.id}`, turn: turnOf(message) },
      );
      opened.title = chat.title;
      opened.loading = false;
      changed(true);
    })
    .catch((err: unknown) => {
      if (thread !== opened) return;
      opened.loading = false;
      opened.error = describeError(err);
      changed(true);
    });
}

/** Load the open chat again after it failed to load. */
export function reloadChat(): void {
  if (thread.id === null) return;
  const { id, title } = thread;
  thread = emptyThread();
  openChat(id, title);
}

/** A chat was renamed or deleted from the list. */
export function chatRenamed(id: number, title: string): void {
  if (thread.id === id) thread.title = title;
  saved += 1;
  changed(true);
}

export function chatDeleted(id: number): void {
  if (run && run.conversationId === id) stop();
  if (thread.id === id) thread = emptyThread();
  saved += 1;
  changed(true);
}

/** Forget everything (signing out). */
export function resetAssistant(): void {
  controller?.abort();
  run = null;
  thread = emptyThread();
  saved += 1;
  changed(true);
}
