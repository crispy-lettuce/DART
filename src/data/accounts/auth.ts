import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../sync/config';

/** A signed-in session, as the app keeps it. */
export interface Session {
  userId: string;
  email: string;
  accessToken: string;
  refreshToken: string;
  /** When the access token stops working (ms since 1970). */
  expiresAt: number;
}

export type AuthErrorKind =
  | 'offline'
  | 'rateLimited'
  | 'badLogin'
  | 'invalidEmail'
  | 'weakPassword'
  | 'exists'
  | 'confirmEmail'
  | 'expired'
  | 'other';

/** Shortest password the app accepts. Set the same minimum in the Supabase dashboard. */
export const MIN_PASSWORD_LENGTH = 8;

/** A failure of sign-in, with something the person can be told. */
export class AuthError extends Error {
  constructor(
    message: string,
    readonly kind: AuthErrorKind,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

export interface AuthClient {
  /** Creates an account and signs it in. */
  signUp(email: string, password: string): Promise<Session>;
  /** Signs in to an existing account. */
  signInWithPassword(email: string, password: string): Promise<Session>;
  /** Gets a new session from a refresh token. A refresh token can be used once. */
  refresh(refreshToken: string): Promise<Session>;
  /** Ends the session on the server. Best effort. */
  signOut(accessToken: string): Promise<void>;
}

export const normaliseEmail = (s: string): string => s.trim().toLowerCase();
export const looksLikeEmail = (s: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normaliseEmail(s));

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  user?: { id?: string; email?: string };
}

export function createAuthClient(
  fetchFn: typeof fetch = (...a) => fetch(...a),
  now: () => number = Date.now,
): AuthClient {
  async function call(path: string, body: unknown, bearer?: string): Promise<{ status: number; json: unknown }> {
    let res: Response;
    try {
      res = await fetchFn(`${SUPABASE_URL}/auth/v1/${path}`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_PUBLISHABLE_KEY,
          'Content-Type': 'application/json',
          ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      });
    } catch (e) {
      throw new AuthError(e instanceof Error ? e.message : 'Could not reach the server', 'offline');
    }
    const text = await res.text();
    let json: unknown;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: res.status, json };
  }

  const message = (json: unknown): string => {
    const j = json as { msg?: string; message?: string; error_description?: string; error?: string } | null;
    return j?.msg ?? j?.message ?? j?.error_description ?? j?.error ?? 'Something went wrong';
  };

  const errorCode = (json: unknown): string => (json as { error_code?: string } | null)?.error_code ?? '';

  function toSession(json: unknown, fallbackEmail: string): Session {
    const t = json as TokenResponse | null;
    if (!t?.access_token || !t.refresh_token || !t.user?.id) {
      throw new AuthError('The server sent back something unexpected', 'other');
    }
    return {
      userId: t.user.id,
      email: t.user.email ?? fallbackEmail,
      accessToken: t.access_token,
      refreshToken: t.refresh_token,
      expiresAt: now() + (t.expires_in ?? 3600) * 1000,
    };
  }

  return {
    async signUp(email, password) {
      const { status, json } = await call('signup', { email: normaliseEmail(email), password });
      if (status === 429) throw new AuthError('Too many tries. Wait a minute and try again.', 'rateLimited', 429);
      if (status === 422 && errorCode(json) === 'user_already_registered') {
        throw new AuthError('There is already an account for that email. Use Sign in instead.', 'exists', status);
      }
      if (status === 422 && errorCode(json) === 'weak_password') {
        throw new AuthError(message(json), 'weakPassword', status);
      }
      if (status === 400 || status === 422) throw new AuthError(message(json), 'invalidEmail', status);
      if (status < 200 || status >= 300) throw new AuthError(message(json), 'other', status);
      // With "Confirm email" switched on in Supabase, no session comes back until the link is clicked.
      if (!(json as TokenResponse | null)?.access_token) {
        throw new AuthError('Check your email and confirm your address, then sign in.', 'confirmEmail', status);
      }
      return toSession(json, normaliseEmail(email));
    },
    async signInWithPassword(email, password) {
      const { status, json } = await call('token?grant_type=password', { email: normaliseEmail(email), password });
      if (status === 429) throw new AuthError('Too many tries. Wait a minute and try again.', 'rateLimited', 429);
      if (status === 400 && errorCode(json) === 'email_not_confirmed') {
        throw new AuthError(
          'Confirm your email address first (check your inbox), then sign in.',
          'confirmEmail',
          status,
        );
      }
      if (status === 400 || status === 401 || status === 403 || status === 422) {
        throw new AuthError("That email and password don't match. Check them and try again.", 'badLogin', status);
      }
      if (status < 200 || status >= 300) throw new AuthError(message(json), 'other', status);
      return toSession(json, normaliseEmail(email));
    },
    async refresh(refreshToken) {
      const { status, json } = await call('token?grant_type=refresh_token', { refresh_token: refreshToken });
      if (status === 400 || status === 401 || status === 403) {
        throw new AuthError('Your sign-in has run out. Sign in again.', 'expired', status);
      }
      if (status < 200 || status >= 300) throw new AuthError(message(json), 'other', status);
      return toSession(json, '');
    },
    async signOut(accessToken) {
      try {
        await call('logout', {}, accessToken);
      } catch {
        // signing out of this device matters more than telling the server
      }
    },
  };
}
