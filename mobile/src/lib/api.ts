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
