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

export type AuthErrorKind = 'offline' | 'rateLimited' | 'badCode' | 'invalidEmail' | 'expired' | 'other';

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
  /** Emails a one-time code. Creates the account on first use. */
  sendCode(email: string): Promise<void>;
  /** Exchanges the emailed code for a session. */
  verifyCode(email: string, code: string): Promise<Session>;
  /** Gets a new session from a refresh token. A refresh token can be used once. */
  refresh(refreshToken: string): Promise<Session>;
  /** Ends the session on the server. Best effort. */
  signOut(accessToken: string): Promise<void>;
}

export const normaliseEmail = (s: string): string => s.trim().toLowerCase();
export const looksLikeEmail = (s: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normaliseEmail(s));
/** Digits only: the code may be pasted with spaces. */
export const normaliseCode = (s: string): string => s.replace(/\D/g, '');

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
    async sendCode(email) {
      const { status, json } = await call('otp', { email: normaliseEmail(email), create_user: true });
      if (status === 429) {
        throw new AuthError('Too many codes have been asked for. Wait a minute and try again.', 'rateLimited', 429);
      }
      if (status === 400 || status === 422) {
        throw new AuthError(message(json), 'invalidEmail', status);
      }
      if (status < 200 || status >= 300) throw new AuthError(message(json), 'other', status);
    },
    async verifyCode(email, code) {
      const { status, json } = await call('verify', {
        type: 'email',
        email: normaliseEmail(email),
        token: normaliseCode(code),
      });
      if (status === 429) throw new AuthError('Too many tries. Wait a minute and try again.', 'rateLimited', 429);
      if (status === 400 || status === 401 || status === 403 || status === 422) {
        throw new AuthError("That code isn't right, or it has run out. Ask for a new one.", 'badCode', status);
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
