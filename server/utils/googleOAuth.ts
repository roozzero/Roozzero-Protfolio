import crypto from "crypto";
import bcrypt from "bcryptjs";
import { Request, Response } from "express";
import { OAuth2Client, TokenPayload } from "google-auth-library";
import { query } from "../db/pool";

export const OAUTH_STATE_COOKIE_NAME = "oauth_state_nonce";
export const OAUTH_PENDING_LINK_COOKIE_NAME = "oauth_pending_link";
const OAUTH_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_ENTRIES = 500;

export interface PendingOAuthState {
  state: string;
  nonceHash: string;
  codeVerifier: string;
  oidcNonce: string;
  mode: "login" | "signup";
  redirectUri: string;
  expiresAt: number;
}

export interface PendingGoogleLink {
  tokenHash: string;
  userId: string;
  email: string;
  name: string;
  picture: string | null;
  googleSub: string;
  expiresAt: number;
}

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  picture: string | null;
  iss?: string;
  aud?: string | string[];
  nonce?: string;
}

declare global {
  // eslint-disable-next-line no-var
  var __roozzeroPendingOAuth: Map<string, PendingOAuthState> | undefined;
  // eslint-disable-next-line no-var
  var __roozzeroPendingGoogleLinks: Map<string, PendingGoogleLink> | undefined;
}

function getPendingStates(): Map<string, PendingOAuthState> {
  if (!globalThis.__roozzeroPendingOAuth) {
    globalThis.__roozzeroPendingOAuth = new Map<string, PendingOAuthState>();
  }
  return globalThis.__roozzeroPendingOAuth;
}

function getPendingLinks(): Map<string, PendingGoogleLink> {
  if (!globalThis.__roozzeroPendingGoogleLinks) {
    globalThis.__roozzeroPendingGoogleLinks = new Map<string, PendingGoogleLink>();
  }
  return globalThis.__roozzeroPendingGoogleLinks;
}

function pruneMap<T extends { expiresAt: number }>(map: Map<string, T>) {
  const now = Date.now();
  for (const [key, entry] of map.entries()) {
    if (entry.expiresAt <= now) {
      map.delete(key);
    }
  }
  while (map.size >= MAX_PENDING_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (!oldestKey) break;
    map.delete(oldestKey);
  }
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function safeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
  } catch {
    return false;
  }
}

function base64UrlEncode(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}

/**
 * Resolves the canonical application base URL strictly from `APP_URL`
 * (never trusting the untrusted `Host` header for OAuth redirects or `postMessage`).
 */
export function getAppBaseUrl(): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  const port = process.env.PORT || "3000";
  return `http://localhost:${port}`;
}

export function getGoogleRedirectUri(): string {
  const explicit = process.env.GOOGLE_CALLBACK_URL?.trim();
  if (explicit) {
    return explicit.replace(/\/+$/, "");
  }
  return `${getAppBaseUrl()}/auth/callback`;
}

export function getOAuthCookieOptions(req: Request, maxAgeMs: number = OAUTH_TTL_MS) {
  const isLocalhost = Boolean(
    req.headers.host?.includes("localhost") || req.headers.host?.includes("127.0.0.1")
  );
  const isSecure =
    !isLocalhost &&
    (req.secure ||
      req.headers["x-forwarded-proto"] === "https" ||
      process.env.NODE_ENV === "production");

  return {
    httpOnly: true,
    secure: isSecure,
    sameSite: (isSecure ? "none" : "lax") as "none" | "lax",
    path: "/",
    maxAge: maxAgeMs,
  };
}

export function getClearOAuthCookieOptions(req: Request) {
  const opts = getOAuthCookieOptions(req, 0);
  return {
    httpOnly: opts.httpOnly,
    secure: opts.secure,
    sameSite: opts.sameSite,
    path: opts.path,
  };
}

export function isAllowedOrigin(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // Same-origin/curl/server requests without Origin header
  const appUrl = getAppBaseUrl();
  if (origin === appUrl) return true;
  if (process.env.NODE_ENV !== "production") {
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
    try {
      const host = new URL(origin).hostname;
      if (host.endsWith(".run.app")) return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function createGoogleAuthorizationRequest(
  req: Request,
  res: Response,
  mode: "login" | "signup" = "login"
): { url: string; state: string } {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || "";
  const redirectUri = getGoogleRedirectUri();

  const state = crypto.randomBytes(32).toString("hex");
  const browserNonce = crypto.randomBytes(32).toString("hex");
  const oidcNonce = crypto.randomBytes(32).toString("hex");
  const codeVerifier = base64UrlEncode(crypto.randomBytes(32));
  const codeChallenge = base64UrlEncode(crypto.createHash("sha256").update(codeVerifier).digest());

  const pendingStates = getPendingStates();
  pruneMap(pendingStates);
  pendingStates.set(state, {
    state,
    nonceHash: sha256Hex(browserNonce),
    codeVerifier,
    oidcNonce,
    mode,
    redirectUri,
    expiresAt: Date.now() + OAUTH_TTL_MS,
  });

  res.cookie(OAUTH_STATE_COOKIE_NAME, browserNonce, getOAuthCookieOptions(req, OAUTH_TTL_MS));

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid profile email",
    state,
    nonce: oidcNonce,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });

  return {
    url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    state,
  };
}

export function consumeOAuthState(
  req: Request,
  res: Response,
  returnedState: string | undefined
): PendingOAuthState | null {
  const browserNonce = req.cookies?.[OAUTH_STATE_COOKIE_NAME];
  res.clearCookie(OAUTH_STATE_COOKIE_NAME, getClearOAuthCookieOptions(req));

  if (!returnedState || typeof returnedState !== "string" || !browserNonce || typeof browserNonce !== "string") {
    return null;
  }

  const pendingStates = getPendingStates();
  const entry = pendingStates.get(returnedState);
  // Single-use: consume immediately regardless of nonce result
  pendingStates.delete(returnedState);

  if (!entry || entry.expiresAt <= Date.now()) {
    return null;
  }

  if (!safeEqualHex(entry.nonceHash, sha256Hex(browserNonce))) {
    return null;
  }

  return entry;
}

export function storePendingGoogleLink(
  req: Request,
  res: Response,
  data: { userId: string; email: string; name: string; picture: string | null; googleSub: string }
): void {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = sha256Hex(rawToken);
  const pendingLinks = getPendingLinks();
  pruneMap(pendingLinks);
  pendingLinks.set(tokenHash, {
    tokenHash,
    userId: data.userId,
    email: data.email,
    name: data.name,
    picture: data.picture,
    googleSub: data.googleSub,
    expiresAt: Date.now() + OAUTH_TTL_MS,
  });

  res.cookie(OAUTH_PENDING_LINK_COOKIE_NAME, rawToken, getOAuthCookieOptions(req, OAUTH_TTL_MS));
}

export function peekPendingGoogleLink(req: Request): PendingGoogleLink | null {
  const rawToken = req.cookies?.[OAUTH_PENDING_LINK_COOKIE_NAME];
  if (!rawToken || typeof rawToken !== "string") return null;
  const tokenHash = sha256Hex(rawToken);
  const pendingLinks = getPendingLinks();
  const entry = pendingLinks.get(tokenHash);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) pendingLinks.delete(tokenHash);
    return null;
  }
  return entry;
}

export function consumePendingGoogleLink(req: Request, res: Response): PendingGoogleLink | null {
  const rawToken = req.cookies?.[OAUTH_PENDING_LINK_COOKIE_NAME];
  res.clearCookie(OAUTH_PENDING_LINK_COOKIE_NAME, getClearOAuthCookieOptions(req));
  if (!rawToken || typeof rawToken !== "string") return null;
  const tokenHash = sha256Hex(rawToken);
  const pendingLinks = getPendingLinks();
  const entry = pendingLinks.get(tokenHash);
  pendingLinks.delete(tokenHash);
  if (!entry || entry.expiresAt <= Date.now()) return null;
  if (!safeEqualHex(entry.tokenHash, tokenHash)) return null;
  return entry;
}

export function clearPendingGoogleLink(req: Request, res: Response): void {
  const rawToken = req.cookies?.[OAUTH_PENDING_LINK_COOKIE_NAME];
  if (rawToken && typeof rawToken === "string") {
    getPendingLinks().delete(sha256Hex(rawToken));
  }
  res.clearCookie(OAUTH_PENDING_LINK_COOKIE_NAME, getClearOAuthCookieOptions(req));
}

const VALID_GOOGLE_ISSUERS = new Set(["accounts.google.com", "https://accounts.google.com"]);

/**
 * Validates a Google ID Token payload strictly (issuer, audience, expiration, email_verified, nonce, sub).
 */
export function validateGoogleTokenPayload(
  payload: TokenPayload | undefined,
  expectedClientId: string,
  expectedNonce?: string
): VerifiedGoogleIdentity {
  if (!payload) {
    throw new Error("INVALID_ID_TOKEN: Missing Google identity payload.");
  }
  if (!payload.iss || !VALID_GOOGLE_ISSUERS.has(payload.iss)) {
    throw new Error("INVALID_ISSUER: Google token issuer is not trusted.");
  }
  const audMatches = Array.isArray(payload.aud)
    ? payload.aud.includes(expectedClientId)
    : payload.aud === expectedClientId;
  if (!audMatches) {
    throw new Error("INVALID_AUDIENCE: Google token audience does not match this application.");
  }
  if (!payload.exp || payload.exp * 1000 <= Date.now()) {
    throw new Error("TOKEN_EXPIRED: Google identity token has expired.");
  }
  if (!payload.sub || typeof payload.sub !== "string" || payload.sub.length > 100) {
    throw new Error("INVALID_SUBJECT: Google account identifier is missing or invalid.");
  }
  if (!payload.email || typeof payload.email !== "string") {
    throw new Error("MISSING_EMAIL: Google account did not return an email address.");
  }
  if (payload.email_verified !== true) {
    throw new Error("EMAIL_NOT_VERIFIED: Your Google email address must be verified before signing in.");
  }
  if (expectedNonce && payload.nonce !== expectedNonce) {
    throw new Error("INVALID_NONCE: Google identity token nonce verification failed.");
  }

  return {
    sub: payload.sub.trim(),
    email: payload.email.trim().toLowerCase(),
    emailVerified: true,
    name: String(payload.name || payload.email.split("@")[0] || "Google User").trim().slice(0, 150),
    picture: payload.picture && /^https:\/\//i.test(payload.picture) ? payload.picture : null,
    iss: payload.iss,
    aud: payload.aud,
    nonce: payload.nonce,
  };
}

/**
 * Exchanges authorization code + PKCE verifier with Google and verifies the returned ID token
 * cryptographically using `google-auth-library`.
 */
export async function exchangeAndVerifyGoogleCode(
  code: string,
  codeVerifier: string,
  redirectUri: string,
  expectedNonce?: string
): Promise<VerifiedGoogleIdentity> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("OAUTH_NOT_CONFIGURED: Google OAuth credentials are not configured.");
  }

  const client = new OAuth2Client(clientId, clientSecret, redirectUri);
  const { tokens } = await client.getToken({
    code,
    codeVerifier,
    redirect_uri: redirectUri,
  });

  if (!tokens?.id_token) {
    throw new Error("MISSING_ID_TOKEN: Google did not return a valid OpenID Connect ID token.");
  }

  const ticket = await client.verifyIdToken({
    idToken: tokens.id_token,
    audience: clientId,
  });

  return validateGoogleTokenPayload(ticket.getPayload(), clientId, expectedNonce);
}

export type GoogleAccountResolution =
  | { status: "login"; user: any; isNewUser: boolean }
  | { status: "link_required"; userId: string; email: string; name: string; picture: string | null; googleSub: string }
  | { status: "suspended"; message: string }
  | { status: "conflict"; message: string };

/**
 * Safe identity resolution against MySQL / SQLite `users` table:
 * 1. Existing user matched by unique `google_id` (`sub`) -> login, preserving role & permissions.
 * 2. Existing user matched by verified `email` WITHOUT matching `google_id`:
 *    - If linked to a different `google_id` -> reject (conflict).
 *    - If local password account -> require explicit ownership proof (`link_required`).
 *      NEVER auto-link or overwrite without password verification.
 * 3. Brand new Google user -> create with canonical public registration role `'User'`.
 */
export async function resolveGoogleIdentityAndAccount(
  identity: VerifiedGoogleIdentity
): Promise<GoogleAccountResolution> {
  // 1. Lookup by stable Google `sub`
  const [bySub]: [any[], any] = await query(
    `SELECT u.*, r.name as role_name
     FROM users u
     INNER JOIN roles r ON u.role_id = r.id
     WHERE u.google_id = ? AND u.deleted_at IS NULL
     LIMIT 1`,
    [identity.sub]
  );

  if (bySub && bySub.length > 0) {
    const user = bySub[0];
    if (user.status === "Suspended") {
      return {
        status: "suspended",
        message: "Your account has been suspended. Please contact academy administration.",
      };
    }
    // Preserve role, permissions, enrollments, and custom name; only backfill avatar/email_verified
    if (!user.avatar_url && identity.picture) {
      await query("UPDATE users SET avatar_url = ? WHERE id = ? AND (avatar_url IS NULL OR avatar_url = '')", [
        identity.picture,
        user.id,
      ]);
      user.avatar_url = identity.picture;
    }
    try {
      await query("UPDATE users SET email_verified = 1 WHERE id = ?", [user.id]);
    } catch {
      // Column may not exist prior to migration 011
    }
    return { status: "login", user, isNewUser: false };
  }

  // 2. Lookup by verified email
  const [byEmail]: [any[], any] = await query(
    `SELECT u.*, r.name as role_name
     FROM users u
     INNER JOIN roles r ON u.role_id = r.id
     WHERE LOWER(u.email) = ? AND u.deleted_at IS NULL
     LIMIT 1`,
    [identity.email]
  );

  if (byEmail && byEmail.length > 0) {
    const existing = byEmail[0];
    if (existing.status === "Suspended") {
      return {
        status: "suspended",
        message: "Your account has been suspended. Please contact academy administration.",
      };
    }
    if (existing.google_id && existing.google_id !== identity.sub) {
      return {
        status: "conflict",
        message: "This email is already linked to a different Google account.",
      };
    }
    // Safe account linking: require proof of ownership (existing account password)
    return {
      status: "link_required",
      userId: existing.id,
      email: existing.email,
      name: existing.name || identity.name,
      picture: identity.picture,
      googleSub: identity.sub,
    };
  }

  // 3. New account -> ALWAYS default public registration role 'User' (never Student/Teacher/Admin)
  const [userRoleRows]: [any[], any] = await query("SELECT id FROM roles WHERE name = 'User' LIMIT 1");
  const userRoleId = userRoleRows.length > 0 ? userRoleRows[0].id : 4;

  const baseUsername = identity.email
    .split("@")[0]
    .replace(/[^a-zA-Z0-9_]/g, "_")
    .slice(0, 40) || "google_user";
  let finalUsername = baseUsername;
  const [existingUsername]: [any[], any] = await query("SELECT id FROM users WHERE username = ? LIMIT 1", [
    finalUsername,
  ]);
  if (existingUsername && existingUsername.length > 0) {
    finalUsername = `${baseUsername}_${crypto.randomBytes(2).toString("hex")}`;
  }

  const newUserId = `usr-${crypto.randomBytes(8).toString("hex")}`;
  const randomPasswordHash = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10);

  try {
    await query(
      `INSERT INTO users (id, username, email, password_hash, role_id, name, avatar_url, status, provider, google_id, email_verified)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', 'google', ?, 1)`,
      [newUserId, finalUsername, identity.email, randomPasswordHash, userRoleId, identity.name, identity.picture, identity.sub]
    );
  } catch (err: any) {
    // Fallback if email_verified column isn't migrated yet
    if (/email_verified/i.test(err?.message || "")) {
      await query(
        `INSERT INTO users (id, username, email, password_hash, role_id, name, avatar_url, status, provider, google_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', 'google', ?)`,
        [newUserId, finalUsername, identity.email, randomPasswordHash, userRoleId, identity.name, identity.picture, identity.sub]
      );
    } else {
      throw err;
    }
  }

  const [createdRows]: [any[], any] = await query(
    `SELECT u.*, r.name as role_name FROM users u INNER JOIN roles r ON u.role_id = r.id WHERE u.id = ? LIMIT 1`,
    [newUserId]
  );

  return { status: "login", user: createdRows[0], isNewUser: true };
}

/**
 * Renders the safe popup HTML page that notifies the opener window via `postMessage`
 * strictly targeting `getAppBaseUrl()` (never `*` and never leaking tokens).
 */
export function renderOAuthPopupHtml(payload: {
  type: "OAUTH_AUTH_SUCCESS" | "OAUTH_LINK_REQUIRED" | "OAUTH_AUTH_ERROR";
  message?: string;
  email?: string;
  name?: string;
  isNewUser?: boolean;
}): string {
  const targetOrigin = getAppBaseUrl();
  const safeJson = JSON.stringify(payload).replace(/</g, "\\u003c");
  const safeOriginJson = JSON.stringify(targetOrigin).replace(/</g, "\\u003c");
  const heading =
    payload.type === "OAUTH_AUTH_SUCCESS"
      ? "ورود با گوگل با موفقیت انجام شد"
      : payload.type === "OAUTH_LINK_REQUIRED"
        ? "تأیید مالکیت حساب الزامی است"
        : "خطا در احراز هویت گوگل";
  const detail =
    payload.type === "OAUTH_AUTH_SUCCESS"
      ? "در حال بازگشت به آکادمی روززیرو..."
      : payload.type === "OAUTH_LINK_REQUIRED"
        ? "لطفاً در پنجره اصلی رمز عبور حساب خود را وارد کنید."
        : payload.message || "احراز هویت با گوگل تکمیل نشد. لطفاً دوباره تلاش کنید.";

  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Roozzero Academy — Google Authentication</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #07080c;
      color: #f4f4f5;
      font-family: system-ui, -apple-system, sans-serif;
      padding: 24px;
      text-align: center;
    }
    .card {
      max-width: 380px;
      width: 100%;
      background: #0f1118;
      border: 1px solid rgba(255,255,255,0.1);
      border-radius: 20px;
      padding: 28px 24px;
    }
    h1 { font-size: 16px; margin: 0 0 10px; }
    p { font-size: 13px; color: rgba(255,255,255,0.65); margin: 0 0 16px; line-height: 1.6; }
    button {
      background: #6366f1;
      color: #fff;
      border: 0;
      border-radius: 10px;
      padding: 9px 18px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <div class="card">
    <h1>${heading.replace(/</g, "&lt;")}</h1>
    <p>${detail.replace(/</g, "&lt;")}</p>
    <button type="button" onclick="window.close()">بستن پنجره</button>
  </div>
  <script>
    (function () {
      var payload = ${safeJson};
      var targetOrigin = ${safeOriginJson};
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, targetOrigin);
          setTimeout(function () { window.close(); }, 180);
        }
      } catch (e) {
        // Fallback: user can close the popup manually
      }
    })();
  </script>
</body>
</html>`;
}
