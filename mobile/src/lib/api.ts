import { fetch as streamingFetch } from "expo/fetch";
import { API_URL } from "./config";

/** A request the server answered with an error. `message` is fit to show the user. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export type Tokens = { access: string; refresh: string | null };

let tokens: Tokens | null = null;
let onTokens: ((next: Tokens | null) => void) | null = null;

/** Set by the auth provider when the saved sign-in is restored and when the user signs in or out. */
export function setApiTokens(next: Tokens | null): void {
  tokens = next;
}

/**
 * Called when the server hands out a fresh pair of tokens (so they can be
 * saved on the phone), and with null when the sign-in is no longer valid.
 */
export function setTokensHandler(handler: ((next: Tokens | null) => void) | null): void {
  onTokens = handler;
}

type Options = { method?: string; json?: unknown; form?: Record<string, string>; signal?: AbortSignal };

function send(path: string, options: Options, access: string | null): Promise<Response> {
  if (!API_URL) throw new ApiError(0, "This build has no server address yet (src/lib/config.ts).");
  const headers: Record<string, string> = {};
  let body: string | undefined;
  if (options.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.json);
  } else if (options.form) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    body = Object.entries(options.form)
      .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
      .join("&");
  }
  if (access) headers.Authorization = `Bearer ${access}`;
  return fetch(`${API_URL}${path}`, {
    method: options.method ?? (body === undefined ? "GET" : "POST"),
    headers,
    body,
    signal: options.signal,
  });
}

type TokenAnswer = { access_token: string; refresh_token?: string | null };

/** One refresh at a time: screens that load together share its answer. */
let refreshing: Promise<boolean> | null = null;

function refreshTokens(): Promise<boolean> {
  if (refreshing) return refreshing;
  const used = tokens?.refresh;
  if (!used) return Promise.resolve(false);
  refreshing = (async () => {
    try {
      const response = await send("/api/auth/refresh", { json: { refresh_token: used } }, null);
      if (!response.ok) {
        // The server refused the long-lived token: the sign-in is over.
        if (response.status === 401 || response.status === 403) {
          tokens = null;
          onTokens?.(null);
        }
        return false;
      }
      const answer = (await response.json()) as TokenAnswer;
      tokens = { access: answer.access_token, refresh: answer.refresh_token ?? used };
      onTokens?.(tokens);
      return true;
    } catch {
      return false; // no connection: keep the sign-in and try again later
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/**
 * Call the server. Resolves with the response for any HTTP status; rejects
 * only when the network fails. A short-lived token that has run out is
 * renewed once, quietly, and the request is sent again.
 */
export async function apiFetch(path: string, options: Options = {}): Promise<Response> {
  const response = await send(path, options, tokens?.access ?? null);
  if (response.status !== 401 || !tokens) return response;
  if (!(await refreshTokens())) return response;
  return send(path, options, tokens?.access ?? null);
}

function messageFrom(body: unknown, status: number): string {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return detail;
  // FastAPI's validation errors: a list of { msg }.
  if (Array.isArray(detail) && typeof (detail[0] as { msg?: unknown })?.msg === "string") return (detail[0] as { msg: string }).msg;
  return `The server answered ${status}.`;
}

/** Call the server and read a JSON answer; throws ApiError for an error status. */
export async function apiJson<T>(path: string, options: Options = {}): Promise<T> {
  const response = await apiFetch(path, options);
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    throw new ApiError(response.status, messageFrom(body, response.status));
  }
  if (response.status === 204) return undefined as T;
  return (await response.json().catch(() => undefined)) as T;
}

/**
 * Call the server and read its answer as it is sent: a stream of events, one
 * per line that starts with "data: " and holds JSON (the assistant's answers
 * arrive this way). `onEvent` gets each event as soon as it is complete.
 * Resolves when the server ends the stream; rejects when the connection fails
 * or `signal` stops it. Throws ApiError for an error status.
 *
 * Uses Expo's fetch, which hands over the answer piece by piece on a phone
 * (in the browser build it is the browser's own fetch).
 */
export async function apiStream(path: string, json: unknown, onEvent: (event: unknown) => void, signal?: AbortSignal): Promise<void> {
  if (!API_URL) throw new ApiError(0, "This build has no server address yet (src/lib/config.ts).");
  const post = (access: string | null) =>
    streamingFetch(`${API_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream", ...(access ? { Authorization: `Bearer ${access}` } : {}) },
      body: JSON.stringify(json),
      signal,
    });
  let response = await post(tokens?.access ?? null);
  if (response.status === 401 && tokens && (await refreshTokens())) response = await post(tokens?.access ?? null);
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    throw new ApiError(response.status, messageFrom(body, response.status));
  }
  if (!response.body) throw new ApiError(0, "This phone could not read the answer as it arrived.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const line = (bytes: Uint8Array) => {
    const text = decoder.decode(bytes);
    if (!text.startsWith("data: ")) return; // a keep-alive comment or a blank line
    const data = text.slice(6).trim();
    if (!data) return;
    let event: unknown;
    try {
      event = JSON.parse(data);
    } catch {
      return; // one malformed event should not end the whole stream
    }
    onEvent(event);
  };
  // A piece from the network can end in the middle of a line (even in the middle of a
  // letter), so bytes are kept until their line is complete and only whole lines are read.
  let kept = new Uint8Array(0);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value?.length) continue;
      let from = 0;
      for (let at = value.indexOf(10); at !== -1; at = value.indexOf(10, from)) {
        const tail = value.subarray(from, at);
        if (kept.length) {
          const whole = new Uint8Array(kept.length + tail.length);
          whole.set(kept);
          whole.set(tail, kept.length);
          kept = new Uint8Array(0);
          line(whole);
        } else {
          line(tail);
        }
        from = at + 1;
      }
      if (from < value.length) {
        const rest = value.subarray(from);
        const next = new Uint8Array(kept.length + rest.length);
        next.set(kept);
        next.set(rest, kept.length);
        kept = next;
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // already released by a stopped request
    }
  }
}

/** Sign in with e-mail and password. Does not use or change the saved tokens. */
export async function requestLogin(email: string, password: string): Promise<Tokens> {
  const response = await send("/api/auth/login", { form: { username: email, password } }, null);
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    throw new ApiError(response.status, response.status === 401 ? "That e-mail and password do not match." : messageFrom(body, response.status));
  }
  const answer = (await response.json()) as TokenAnswer;
  return { access: answer.access_token, refresh: answer.refresh_token ?? null };
}

/** A sentence for the user about something that went wrong. */
export function describeError(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  return "Could not reach the server. Check your connection and try again.";
}
