import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ApiError,
  NetworkError,
  type AuthClient,
  type LoginResult,
  type SessionInfo,
  type TotpEnrolment,
} from './types';

/**
 * What the app knows about the session.
 *
 * - `loading`: the first check on boot, before anything may render.
 * - `anonymous`: no session. Login screens.
 * - `authenticated`: a session, kept fresh by silent refresh.
 * - `expired`: there was a session and the server ended it. The screen says so in words (never a silent redirect).
 * - `error`: the check could not reach the server. The screen offers a retry.
 */
export type AuthStatus = 'loading' | 'anonymous' | 'authenticated' | 'expired' | 'error';

/** The step a sign-in is waiting on, after a first answer that was not AUTHENTICATED. */
export type PendingStep =
  | { kind: 'totp'; challengeToken: string }
  | { kind: 'totp-enrolment'; challengeToken: string }
  | { kind: 'password-change' }
  | null;

export interface AuthApi {
  status: AuthStatus;
  /** The realm this document signs in (ADR 0058). A session of another realm is shown in words, not used. */
  realm: SignInRealm;
  session: SessionInfo | null;
  pending: PendingStep;
  /** True after the user chose to sign out, until the next sign-in. Decides whether sign-in remembers where they were. */
  signedOut: boolean;
  /** True when the signed-in user holds the permission. The server enforces regardless. */
  can: (permission: string) => boolean;
  login: (identifier: string, password: string) => Promise<LoginResult['status']>;
  verifyTotp: (code: string) => Promise<void>;
  /** Show the secret for a sign-in that answered TOTP_ENROLMENT_REQUIRED (`startTotpEnrolment`). */
  startTotpEnrolment: () => Promise<TotpEnrolment>;
  /**
   * Confirm the enrolment with a first code (`confirmTotpEnrolment`). Resolves with the recovery codes. The
   * server has set the session cookies, but the session is not adopted yet, so the screen can show the codes
   * once before anything navigates; `finishTotpEnrolment` adopts it.
   */
  confirmTotpEnrolment: (code: string) => Promise<string[]>;
  /** Read the session the confirmed enrolment started (`getCurrentSession`) and sign in with it. */
  finishTotpEnrolment: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  requestPasswordReset: (identifier: string) => Promise<void>;
  resetPassword: (token: string, newPassword: string) => Promise<void>;
  logout: () => Promise<void>;
  /**
   * Refresh the session now, through the same one-at-a-time path as the silent timer. The data layer calls
   * it when any request gets a 401 (ADR 0021), so the timer and a 401 never run two refreshes.
   */
  refreshSession: () => Promise<void>;
  /**
   * Step up the current session with a TOTP code (API.md 3.4), for an operation the server refused with 403
   * `STEP_UP_REQUIRED`. Adopts the session the server answers with (a new `steppedUpAt`); the caller then
   * repeats the refused request with the same idempotency key.
   */
  stepUp: (code: string) => Promise<void>;
  /** End the session in the UI: the server refused a refresh. Shows the session expiry screen. */
  expire: () => void;
  /** Re-run the boot check after an `error`. */
  retry: () => void;
  /** Drop a pending sign-in step and go back to the first screen. */
  cancelPending: () => void;
}

const AuthContext = createContext<AuthApi | null>(null);

/** Refresh this long before the access token expires. */
export const REFRESH_LEAD_MS = 60 * 1000;
/**
 * Never refresh silently more often than this. A session whose `accessExpiresAt` is already past by this
 * device's clock (a clock running ahead of the server's, or the mock's fixed example) would otherwise be
 * refreshed again the moment each refresh lands: hundreds of times a second (ADR 0024).
 */
export const MIN_REFRESH_INTERVAL_MS = 30 * 1000;
const RETRY_AFTER_NETWORK_ERROR_MS = 15 * 1000;

/** The realms a console document signs in: staff in the back office and the till, investors in the portal. */
export type SignInRealm = 'STAFF' | 'INVESTOR';

/**
 * A device's own copy of the session, for a till reloaded with no network (ADR 0061). `keep` is told every
 * session the server sends and null when it ends; `restore` answers only when the device can open it safely.
 */
export interface DeviceSession {
  keep: (session: SessionInfo | null) => void;
  restore: () => Promise<SessionInfo | null>;
}

export interface AuthProviderProps {
  client: AuthClient;
  /** Which sign-in this document uses: `loginStaff` (default) or `loginInvestor` (ADR 0058). */
  realm?: SignInRealm;
  /** Only the till passes one (ADR 0061). Read when the provider mounts. */
  deviceSession?: DeviceSession;
  children: ReactNode;
  /** Overridable for tests. */
  now?: () => number;
}

/**
 * Holds the session, runs the boot check and keeps the session fresh. The refresh is silent: a timer fires
 * shortly before `accessExpiresAt`, and a returning tab refreshes at once if the timer was throttled.
 * Only one refresh runs at a time, in this tab and, through the Web Locks API, across tabs, because every
 * refresh rotates the token and a second one racing the first would revoke the session (API.md 3.3).
 */
const defaultNow = () => Date.now();

export function AuthProvider({
  client,
  children,
  realm = 'STAFF',
  deviceSession,
  now = defaultNow,
}: AuthProviderProps) {
  // Read once: a document's device session is fixed for its life.
  const device = useRef(deviceSession);
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [pending, setPending] = useState<PendingStep>(null);
  const [signedOut, setSignedOut] = useState(false);
  const inFlight = useRef<Promise<SessionInfo> | null>(null);
  /** When the last refresh succeeded, by `now()`. */
  const lastRefresh = useRef<number | null>(null);
  const [bootAttempt, setBootAttempt] = useState(0);

  const adopt = useCallback((next: SessionInfo) => {
    device.current?.keep(next);
    setSession(next);
    setStatus('authenticated');
    setPending(null);
    setSignedOut(false);
  }, []);

  /** One refresh at a time. A concurrent caller shares the same promise. */
  const refresh = useCallback((): Promise<SessionInfo> => {
    if (inFlight.current) return inFlight.current;
    const run = async (): Promise<SessionInfo> => client.refreshSession();
    const locked: Promise<SessionInfo> =
      typeof navigator !== 'undefined' && navigator.locks
        ? navigator.locks.request('hk-session-refresh', run).then((session) => session)
        : run();
    const shared = locked
      .then((session) => {
        lastRefresh.current = now();
        return session;
      })
      .finally(() => {
        inFlight.current = null;
      });
    inFlight.current = shared;
    return shared;
  }, [client, now]);

  // Boot: is there a session already (a reload keeps the cookies)?
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        adoptIf(live, await client.getCurrentSession());
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          try {
            adoptIf(live, await refresh());
          } catch (refreshError) {
            if (!live) return;
            // A NetworkError is an ApiError with status 0: no answer is not the same as a refused session.
            if (refreshError instanceof ApiError && !(refreshError instanceof NetworkError)) {
              device.current?.keep(null);
              setStatus('anonymous');
            } else {
              await unreachable();
            }
          }
        } else if (live && error instanceof NetworkError) {
          await unreachable();
        } else if (live) {
          setStatus('error');
        }
      }
    })();
    function adoptIf(isLive: boolean, next: SessionInfo) {
      if (isLive) adopt(next);
    }
    /**
     * The server could not be reached. A till may start from its own copy, locked (ADR 0061); the silent
     * refresh below then keeps trying, and the server's answer replaces the copy once it comes.
     */
    async function unreachable() {
      const kept = await device.current?.restore().catch(() => null);
      if (!live) return;
      if (kept) {
        setSession(kept);
        setStatus('authenticated');
      } else {
        setStatus('error');
      }
    }
    return () => {
      live = false;
    };
  }, [client, refresh, adopt, bootAttempt]);

  // Silent refresh while signed in.
  useEffect(() => {
    if (status !== 'authenticated' || session === null) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let live = true;

    const run = async () => {
      try {
        const next = await refresh();
        if (live) adopt(next);
      } catch (error) {
        if (!live) return;
        if (error instanceof ApiError && error.status === 401) {
          device.current?.keep(null);
          setSession(null);
          setStatus('expired');
        } else if (error instanceof NetworkError || !(error instanceof ApiError)) {
          timer = setTimeout(() => void run(), RETRY_AFTER_NETWORK_ERROR_MS);
        }
      }
    };

    /** How long until the floor between refreshes allows another one. */
    const floor = () =>
      lastRefresh.current === null ? 0 : lastRefresh.current + MIN_REFRESH_INTERVAL_MS - now();
    const due = Date.parse(session.accessExpiresAt) - REFRESH_LEAD_MS - now();
    timer = setTimeout(() => void run(), Math.max(due, floor(), 0));

    const onVisible = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.parse(session.accessExpiresAt) - REFRESH_LEAD_MS <= now() &&
        floor() <= 0
      ) {
        clearTimeout(timer);
        void run();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      live = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [status, session, refresh, adopt, now]);

  const login = useCallback<AuthApi['login']>(
    async (identifier, password) => {
      const result =
        realm === 'INVESTOR'
          ? await client.loginInvestor({ identifier, password, deviceLabel: 'Investor portal' })
          : await client.loginStaff({ identifier, password, deviceLabel: 'Console' });
      if (result.status === 'AUTHENTICATED' && result.session) {
        adopt(result.session);
      } else if (result.status === 'TOTP_REQUIRED' && result.challengeToken) {
        setPending({ kind: 'totp', challengeToken: result.challengeToken });
      } else if (result.status === 'TOTP_ENROLMENT_REQUIRED' && result.challengeToken) {
        setPending({ kind: 'totp-enrolment', challengeToken: result.challengeToken });
      } else if (result.status === 'PASSWORD_CHANGE_REQUIRED') {
        setPending({ kind: 'password-change' });
      } else {
        // VERIFICATION_REQUIRED is a customer step; the console signs in staff only.
        throw new ApiError({
          status: 422,
          code: 'UNSUPPORTED_LOGIN_STEP',
          message: 'This sign-in step is not available in the console.',
          correlationId: '00000000-0000-0000-0000-000000000000',
        });
      }
      return result.status;
    },
    [client, adopt, realm],
  );

  const verifyTotp = useCallback<AuthApi['verifyTotp']>(
    async (code) => {
      if (pending?.kind !== 'totp') throw new Error('No TOTP challenge is pending.');
      const result = await client.verifyTotp({ challengeToken: pending.challengeToken, code });
      if (result.status === 'AUTHENTICATED' && result.session) adopt(result.session);
    },
    [client, pending, adopt],
  );

  const startTotpEnrolment = useCallback<AuthApi['startTotpEnrolment']>(async () => {
    if (pending?.kind !== 'totp-enrolment') throw new Error('No TOTP enrolment is pending.');
    return client.startTotpEnrolment({ challengeToken: pending.challengeToken });
  }, [client, pending]);

  const confirmTotpEnrolment = useCallback<AuthApi['confirmTotpEnrolment']>(
    async (code) => {
      if (pending?.kind !== 'totp-enrolment') throw new Error('No TOTP enrolment is pending.');
      const result = await client.confirmTotpEnrolment({
        challengeToken: pending.challengeToken,
        code,
      });
      return result.recoveryCodes;
    },
    [client, pending],
  );

  const finishTotpEnrolment = useCallback<AuthApi['finishTotpEnrolment']>(async () => {
    adopt(await client.getCurrentSession());
    setPending(null);
  }, [client, adopt]);

  const changePassword = useCallback<AuthApi['changePassword']>(
    async (currentPassword, newPassword) => {
      await client.changePassword({ currentPassword, newPassword });
      // After a forced change the user signs in again with the new password (assumption A-F1-03).
      // The pending step is left for the screen to drop once it has navigated, so it does not redirect early.
    },
    [client],
  );

  const logout = useCallback(async () => {
    try {
      await client.logout();
    } finally {
      device.current?.keep(null);
      setSession(null);
      setPending(null);
      setSignedOut(true);
      setStatus('anonymous');
    }
  }, [client]);

  const refreshSession = useCallback(async () => {
    adopt(await refresh());
  }, [refresh, adopt]);

  const stepUp = useCallback<AuthApi['stepUp']>(
    async (code) => {
      adopt(await client.stepUp({ code }));
    },
    [client, adopt],
  );

  const expire = useCallback(() => {
    device.current?.keep(null);
    setSession(null);
    setPending(null);
    setStatus('expired');
  }, []);

  const api = useMemo<AuthApi>(
    () => ({
      realm,
      status,
      session,
      pending,
      signedOut,
      can: (permission) => session?.permissions.includes(permission) ?? false,
      login,
      verifyTotp,
      startTotpEnrolment,
      confirmTotpEnrolment,
      finishTotpEnrolment,
      changePassword,
      requestPasswordReset: (identifier) => client.requestPasswordReset({ identifier, realm }),
      resetPassword: (token, newPassword) => client.resetPassword({ token, newPassword }),
      logout,
      refreshSession,
      stepUp,
      expire,
      retry: () => {
        setStatus('loading');
        setBootAttempt((n) => n + 1);
      },
      cancelPending: () => setPending(null),
    }),
    [
      realm,
      status,
      session,
      pending,
      signedOut,
      login,
      verifyTotp,
      startTotpEnrolment,
      confirmTotpEnrolment,
      finishTotpEnrolment,
      changePassword,
      logout,
      refreshSession,
      stepUp,
      expire,
      client,
    ],
  );

  return <AuthContext.Provider value={api}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthApi {
  const api = useContext(AuthContext);
  if (api === null) throw new Error('useAuth must be used inside AuthProvider.');
  return api;
}
