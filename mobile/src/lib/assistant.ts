import { apiJson } from "./api";
import { MONTHS } from "./format";

/**
 * The assistant: the same team of Claude models as on the website, reached
 * through the same server. This file holds what the server sends (see
 * `../../backend/app/api/chat.py`) and the small pieces of text made from it.
 */

export type AgentKey = "coordinator" | "analyst" | "researcher" | "helper";

export type StepDetail = {
  /** What the model was thinking, as far as the server shares it. */
  text?: string;
  sql?: string;
  columns?: string[];
  rows?: unknown[][];
  row_count?: number;
  truncated?: boolean;
  error?: string;
  /** A few words shown beside a specialist once it is done ("2 queries"). */
  summary?: string;
  /** What a specialist handed back to the coordinator. */
  report?: string;
  sources?: { title?: string; url: string }[];
};

/** One thing the team did on the way to an answer. A step with `parent` belongs to a specialist. */
export type Step = {
  id: string;
  parent?: string | null;
  agent: AgentKey;
  agent_name: string;
  model: string;
  kind: "thinking" | "agent" | "sql" | "search" | "sift" | "chart" | "write" | "note";
  title: string;
  detail?: StepDetail | null;
  status: "running" | "done" | "error" | "stopped";
  ms?: number | null;
  /** When this phone first saw the step, for the time that ticks while it runs. */
  t0?: number;
};

export type Chart = {
  kind: "bar" | "line" | "donut";
  title: string;
  labels: string[];
  series: { name: string; values: (number | null)[] }[];
  unit?: "currency" | "percent" | "number";
  currency?: string | null;
};

/** One answer, in the shape the screen draws: live while it arrives, and the same once saved. */
export type Turn = {
  text: string;
  steps: Step[];
  charts: Chart[];
  followups: string[];
  ms?: number | null;
  cost?: number | null;
  /** Tokens used, by model id. */
  usage?: Record<string, unknown> | null;
  error?: string | null;
  stopped?: boolean;
  startedAt?: number;
};

type Meta = {
  steps?: Step[];
  charts?: Chart[];
  followups?: string[];
  ms?: number;
  cost_usd?: number;
  usage?: Record<string, unknown>;
  error?: string;
  stopped?: boolean;
};

export type StreamEvent =
  | { type: "start"; conversation_id: number; title: string }
  | { type: "step"; step: Step }
  | { type: "step_text"; id: string; delta: string }
  | { type: "text"; delta: string }
  | { type: "text_reset" }
  | { type: "chart"; chart: Chart }
  | { type: "followups"; items: string[] }
  | { type: "title"; conversation_id: number; title: string }
  | { type: "done"; message_id: number; meta?: Meta }
  | { type: "error"; message: string };

export type ChatSummary = { id: number; title: string; updated_at: string | null };
export type ChatMessage = { id: number; role: "user" | "assistant"; content: string; meta?: Meta | null; created_at?: string | null };
export type Chat = ChatSummary & { messages: ChatMessage[] };

/** A Claude model an admin can choose. Prices are US dollars per million tokens. */
export type ModelInfo = { id: string; name: string; note?: string; input?: number; output?: number };
export type EffortInfo = { id: string; name: string; note?: string };
export type Role = { key: AgentKey; name: string; job: string; model: string; effort: string; default_model?: string; default_effort?: string };
export type AssistantSettings = { connected: boolean; can_edit: boolean; web_search: boolean; roles: Role[]; models: ModelInfo[]; efforts?: EffortInfo[] };
/** What an admin saves: a model and an effort for each member of the team. */
export type TeamChoice = { roles: Record<string, { model: string; effort: string }>; web_search: boolean };
export type ConnectionTest = { ok: boolean; message: string; models: { model: string; ok: boolean; message: string }[] };

export const loadChats = () => apiJson<ChatSummary[]>("/api/chat/conversations");
export const loadChat = (id: number) => apiJson<Chat>(`/api/chat/conversations/${id}`);
export const renameChat = (id: number, title: string) => apiJson<unknown>(`/api/chat/conversations/${id}`, { method: "PATCH", json: { title } });
export const deleteChat = (id: number) => apiJson<unknown>(`/api/chat/conversations/${id}`, { method: "DELETE" });
export const loadAssistantSettings = () => apiJson<AssistantSettings>("/api/chat/settings");
export const saveAssistantSettings = (choice: TeamChoice) => apiJson<AssistantSettings>("/api/chat/settings", { method: "PUT", json: choice });
export const testAssistantConnection = () => apiJson<ConnectionTest>("/api/chat/settings/test", { method: "POST" });

/** A saved answer, in the shape the screen draws. */
export function turnOf(message: ChatMessage): Turn {
  const meta = message.meta ?? {};
  return {
    text: message.content || "",
    // Nothing is still happening in a saved answer, whatever its last step said.
    steps: (meta.steps ?? []).map((step) => (step.status === "running" ? { ...step, status: "stopped" } : step)),
    charts: meta.charts ?? [],
    followups: meta.followups ?? [],
    ms: meta.ms,
    cost: meta.cost_usd,
    usage: meta.usage,
    error: meta.error,
    stopped: meta.stopped,
  };
}

/** "Opus 5.5" from "claude-opus-5-5", or the name the server gives the model. */
export function modelName(id: string | undefined, models?: ModelInfo[] | null): string {
  const known = models?.find((model) => model.id === id);
  if (known) return known.name.replace(/^Claude\s+/, "");
  return String(id ?? "")
    .replace(/^claude-/, "")
    .replace(/-(\d+)-(\d+)$/, " $1.$2")
    .replace(/^\w/, (first) => first.toUpperCase());
}

/** "<1 s", "4.2 s", "38 s", "2 min 5 s". */
export function duration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "";
  if (ms < 950) return "<1 s";
  const seconds = ms / 1000;
  if (seconds < 10) return `${seconds.toFixed(1)} s`;
  if (seconds < 60) return `${Math.round(seconds)} s`;
  return `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`;
}

/** "Today", "Yesterday", "3 days ago" or "12 Nov": when a chat was last used. */
export function whenLabel(iso: string | null | undefined): string {
  if (!iso) return "";
  // The server's times are UTC, with or without saying so.
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  const base = `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

/** A figure as plain text, grouped by hand like the app's amounts: 12 345.6 */
export function plainNumber(value: number, digits = 1): string {
  const factor = 10 ** digits;
  const rounded = Math.round(Math.abs(value) * factor) / factor;
  const whole = Math.trunc(rounded);
  const part = Math.round((rounded - whole) * factor);
  const text = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + (part ? `.${String(part).padStart(digits, "0").replace(/0+$/, "")}` : "");
  return `${value < 0 ? "−" : ""}${text}`;
}

/**
 * With "Hide amounts" on, every digit in an answer becomes a dot. That also
 * hides years and counts, which is the safe side when someone can see the screen.
 */
export function maskDigits(text: string, hidden: boolean): string {
  return hidden ? text.replace(/\d/g, "•") : text;
}

/** The questions offered on an empty chat (the same as on the website). */
export const SUGGESTIONS = [
  { icon: "month", label: "This month", text: "Where did my money go this month?" },
  { icon: "repeat", label: "Compare", text: "How does this month compare with my usual month?" },
  { icon: "wealth", label: "Trends", text: "Which costs have grown the most over the past year?" },
  { icon: "chart", label: "Food", text: "How much do I spend on food, month by month?" },
  { icon: "wallet", label: "Savings", text: "How are my savings and investments doing?" },
  { icon: "globe", label: "Market", text: "What is a good savings interest rate right now, and what would it earn me?" },
] as const;
