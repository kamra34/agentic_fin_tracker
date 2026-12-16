import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError, apiJson, describeError, requestLogin, setApiTokens, setTokensHandler, type Tokens } from "./api";
import { deleteItem, getItem, setItem } from "./storage";

const ACCESS_KEY = "fintrack.access";
const REFRESH_KEY = "fintrack.refresh";
const USER_KEY = "fintrack.user";

export type User = { id: number; email: string; full_name: string | null; currency: string | null; is_superuser?: boolean };

type AuthState = { status: "loading" } | { status: "signedOut" } | { status: "signedIn"; user: User };

type Auth = AuthState & {
  /** Resolves with null on success, or a message to show. */
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<Auth | null>(null);

async function saveTokens(tokens: Tokens): Promise<void> {
  await Promise.all([setItem(ACCESS_KEY, tokens.access), tokens.refresh ? setItem(REFRESH_KEY, tokens.refresh) : deleteItem(REFRESH_KEY)]);
}

function pickUser(raw: User): User {
  return { id: raw.id, email: raw.email, full_name: raw.full_name ?? null, currency: raw.currency ?? null, is_superuser: raw.is_superuser };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading" });

  const forget = useCallback(async () => {
    setApiTokens(null);
    setState({ status: "signedOut" });
    await Promise.all([deleteItem(ACCESS_KEY), deleteItem(REFRESH_KEY), deleteItem(USER_KEY)]).catch(() => {});
  }, []);

  // Renewed tokens are saved on the phone; a refused renewal ends the sign-in.
  useEffect(() => {
    setTokensHandler((next) => {
      if (next) void saveTokens(next).catch(() => {});
      else void forget();
    });
    return () => setTokensHandler(null);
  }, [forget]);

  // Restore the sign-in saved on this phone, then check it with the server.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [access, refresh, savedUser] = await Promise.all([getItem(ACCESS_KEY), getItem(REFRESH_KEY), getItem(USER_KEY)]).catch(
        () => [null, null, null] as const,
      );
      if (cancelled) return;
      if (!access) {
        setState({ status: "signedOut" });
        return;
      }
      setApiTokens({ access, refresh });
      let user: User | null = null;
      try {
        user = savedUser ? (JSON.parse(savedUser) as User) : null;
      } catch {
        user = null;
      }
      // On a bad connection, give up after a few seconds rather than keep the app waiting to open.
      const giveUp = new AbortController();
      const timer = setTimeout(() => giveUp.abort(), 8000);
      try {
        user = pickUser(await apiJson<User>("/api/auth/me", { signal: giveUp.signal }));
        clearTimeout(timer);
        await setItem(USER_KEY, JSON.stringify(user));
      } catch (err) {
        clearTimeout(timer);
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          if (!cancelled) await forget();
          return;
        }
        // No network: keep the saved sign-in; screens show their own "could not reach" note.
      }
      if (cancelled) return;
      if (user) setState({ status: "signedIn", user });
      else await forget();
    })();
    return () => {
      cancelled = true;
    };
  }, [forget]);

  const signIn = useCallback(async (email: string, password: string): Promise<string | null> => {
    try {
      const tokens = await requestLogin(email, password);
      setApiTokens(tokens);
      const user = pickUser(await apiJson<User>("/api/auth/me"));
      await Promise.all([saveTokens(tokens), setItem(USER_KEY, JSON.stringify(user))]);
      setState({ status: "signedIn", user });
      return null;
    } catch (err) {
      setApiTokens(null);
      return describeError(err);
    }
  }, []);

  const value = useMemo<Auth>(() => ({ ...state, signIn, signOut: forget }), [state, signIn, forget]);
  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): Auth {
  const auth = use(AuthContext);
  if (!auth) throw new Error("useAuth must be used inside AuthProvider");
  return auth;
}
