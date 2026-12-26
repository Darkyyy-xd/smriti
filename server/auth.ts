/**
 * server/auth.ts
 * -------------------------------------------------------------------------
 * Session & OTP authentication + RBAC + Consent enforcement middleware.
 *
 * - School/centre-issued accounts sign in with phone OTP.
 * - Sessions stored SHA-256 hashed in Postgres `sessions` table.
 * - Session token delivered strictly via HttpOnly cookie (`smriti_session`).
 * - Server-side identity: `req.user` is always resolved from the session cookie,
 *   never trusted from request URL or body `studentId`.
 */

import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getDb } from './db.js';
import type { AuthUser, ConsentRecord, UserRole } from './types.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
      sessionTokenHash?: string;
      activeConsent?: ConsentRecord;
    }
  }
}

export const SESSION_COOKIE_NAME = process.env.SESSION_COOKIE_NAME?.trim() || 'smriti_session';
const SESSION_TTL_HOURS = Number(process.env.SESSION_TTL_HOURS || 24);
const OTP_TTL_MINUTES = Number(process.env.OTP_TTL_MINUTES || 5);
const OTP_MAX_ATTEMPTS = 5;

const OTP_SECRET =
  process.env.OTP_HMAC_SECRET?.trim() ||
  crypto.randomBytes(32).toString('hex');

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function hashOtp(phone: string, code: string): string {
  return crypto
    .createHmac('sha256', OTP_SECRET)
    .update(`${normalizePhone(phone)}:${code}`)
    .digest('hex');
}

export function normalizePhone(raw: string): string {
  const cleaned = String(raw || '').replace(/[\s\-()]/g, '');
  if (cleaned.startsWith('+')) return cleaned;
  if (/^\d{10}$/.test(cleaned)) return `+91${cleaned}`;
  return cleaned;
}

export function setSessionCookie(res: Response, rawToken: string): void {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/',
    maxAge: SESSION_TTL_HOURS * 60 * 60 * 1000,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  });
}

function mapUserRow(r: Record<string, unknown>): AuthUser {
  return {
    id: String(r.id),
    phone: String(r.phone),
    role: r.role as UserRole,
    name: String(r.name),
    nameBn: String(r.name_bn),
    grade: String(r.grade || ''),
    gradeBn: String(r.grade_bn || ''),
    batchId: String(r.batch_id),
    targetExam: String(r.target_exam || ''),
    avatarInitials: String(r.avatar_initials || ''),
    isMinor: Boolean(r.is_minor),
    geniffySpace: String(r.geniffy_space),
    sessionDay: Number(r.session_day || 1),
    demoSteps: {
      saved: Boolean(r.demo_saved),
      returned: Boolean(r.demo_returned),
      retrieved: Boolean(r.demo_retrieved),
      continued: Boolean(r.demo_continued),
    },
  };
}

export async function requestOtpChallenge(rawPhone: string): Promise<{
  sent: boolean;
  expiresInSeconds: number;
  devOtp?: string;
}> {
  const phone = normalizePhone(rawPhone);
  if (!phone || phone.length < 8) {
    throw new Error('Valid phone number is required');
  }

  const db = getDb();
  const userRes = await db.query('SELECT id FROM users WHERE phone = $1', [phone]);
  if (userRes.rows.length === 0) {
    // Avoid user enumeration: pretend OTP was sent, do not create a challenge
    return { sent: true, expiresInSeconds: OTP_TTL_MINUTES * 60 };
  }

  const code = String(crypto.randomInt(100000, 999999));
  const codeHash = hashOtp(phone, code);
  const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000);

  await db.query(
    `INSERT INTO otp_challenges (phone, code_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [phone, codeHash, expiresAt.toISOString()]
  );

  const allowDevEcho =
    process.env.OTP_DEV_ECHO === 'true' && process.env.NODE_ENV !== 'production';

  if (process.env.NODE_ENV !== 'production') {
    console.log(`[OTP DEV] phone=${phone} code=${code} (expires in ${OTP_TTL_MINUTES}m)`);
  }

  return {
    sent: true,
    expiresInSeconds: OTP_TTL_MINUTES * 60,
    ...(allowDevEcho ? { devOtp: code } : {}),
  };
}

export async function verifyOtpAndCreateSession(
  rawPhone: string,
  code: string
): Promise<{ user: AuthUser; rawToken: string }> {
  const phone = normalizePhone(rawPhone);
  const cleanCode = String(code || '').trim();
  if (!phone || !/^\d{6}$/.test(cleanCode)) {
    throw new Error('Invalid phone or 6-digit OTP code');
  }

  const db = getDb();
  const challengeRes = await db.query<{
    id: string;
    code_hash: string;
    attempts: number;
    expires_at: Date;
    consumed_at: Date | null;
  }>(
    `SELECT id, code_hash, attempts, expires_at, consumed_at
     FROM otp_challenges
     WHERE phone = $1
     ORDER BY created_at DESC
     LIMIT 1`,
    [phone]
  );

  const challenge = challengeRes.rows[0];
  if (!challenge || challenge.consumed_at) {
    throw new Error('OTP expired or not found. Request a new code.');
  }
  if (new Date(challenge.expires_at).getTime() < Date.now()) {
    throw new Error('OTP has expired. Request a new code.');
  }
  if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
    throw new Error('Too many failed attempts. Request a new OTP.');
  }

  const expected = Buffer.from(challenge.code_hash, 'hex');
  const actual = Buffer.from(hashOtp(phone, cleanCode), 'hex');
  const match = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);

  if (!match) {
    await db.query('UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = $1', [challenge.id]);
    throw new Error('Incorrect OTP code.');
  }

  await db.query('UPDATE otp_challenges SET consumed_at = NOW() WHERE id = $1', [challenge.id]);

  const userRes = await db.query(
    `UPDATE users
     SET phone_verified = TRUE, last_login_at = NOW()
     WHERE phone = $1
     RETURNING *`,
    [phone]
  );
  if (userRes.rows.length === 0) {
    throw new Error('Account not found.');
  }
  const user = mapUserRow(userRes.rows[0]);

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);

  await db.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, $3)`,
    [tokenHash, user.id, expiresAt.toISOString()]
  );

  return { user, rawToken };
}

export async function revokeSession(rawToken: string | undefined): Promise<void> {
  if (!rawToken) return;
  const db = getDb();
  await db.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(rawToken)]);
}

export async function getActiveConsentForUser(userId: string): Promise<ConsentRecord | null> {
  const db = getDb();
  const res = await db.query<Record<string, unknown>>(
    `SELECT * FROM consents
     WHERE user_id = $1 AND status = 'active'
     ORDER BY granted_at DESC
     LIMIT 1`,
    [userId]
  );
  const r = res.rows[0];
  if (!r) return null;
  return {
    id: String(r.id),
    userId: String(r.user_id),
    guardianName: r.guardian_name ? String(r.guardian_name) : null,
    guardianPhone: r.guardian_phone ? String(r.guardian_phone) : null,
    guardianRelation: r.guardian_relation ? String(r.guardian_relation) : null,
    purpose: String(r.purpose),
    isMinorConsent: Boolean(r.is_minor_consent),
    consentVersion: String(r.consent_version),
    status: r.status as 'active' | 'withdrawn',
    grantedAt: new Date(String(r.granted_at)).toISOString(),
    withdrawnAt: r.withdrawn_at ? new Date(String(r.withdrawn_at)).toISOString() : null,
  };
}

/**
 * Resolves authenticated user strictly from HttpOnly session cookie.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    if (!rawToken) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }

    const tokenHash = hashToken(rawToken);
    const db = getDb();
    const result = await db.query<Record<string, unknown>>(
      `SELECT u.*, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1`,
      [tokenHash]
    );
    const row = result.rows[0];
    if (!row) {
      clearSessionCookie(res);
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }
    if (new Date(String(row.expires_at)).getTime() < Date.now()) {
      await db.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
      clearSessionCookie(res);
      res.status(401).json({ error: 'Session expired. Please sign in again.' });
      return;
    }

    req.user = mapUserRow(row);
    req.sessionTokenHash = tokenHash;
    next();
  } catch (err) {
    console.error('[Auth error]', err);
    res.status(500).json({ error: 'Authentication service error' });
  }
}

export function requireRole(...allowed: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!allowed.includes(req.user.role)) {
      res.status(403).json({
        error: `Forbidden: requires role ${allowed.join(' or ')}`,
      });
      return;
    }
    next();
  };
}

/**
 * Blocks saving any attempt without an active consent record.
 * For under-18 students (isMinor = true), requires parental/guardian consent.
 */
export async function requireConsent(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const consent = await getActiveConsentForUser(req.user.id);
    if (!consent) {
      res.status(403).json({
        error: req.user.isMinor
          ? 'Parental/guardian consent is required before saving attempts for under-18 students.'
          : 'Active consent record is required before saving attempts.',
        code: 'CONSENT_REQUIRED',
        isMinor: req.user.isMinor,
      });
      return;
    }
    if (req.user.isMinor && !consent.isMinorConsent) {
      res.status(403).json({
        error: 'Parental/guardian consent is required for under-18 students.',
        code: 'PARENTAL_CONSENT_REQUIRED',
        isMinor: true,
      });
      return;
    }
    req.activeConsent = consent;
    next();
  } catch (err) {
    console.error('[Consent check error]', err);
    res.status(500).json({ error: 'Consent verification failed' });
  }
}

/**
 * Rejects any attempt to read/write/delete another student's data by URL param or body field.
 */
export function rejectOtherStudentId(req: Request, res: Response, targetStudentId: string | undefined): boolean {
  if (!targetStudentId) return false;
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return true;
  }
  if (req.user.id !== targetStudentId) {
    res.status(403).json({ error: 'Forbidden: cannot access another student account.' });
    return true;
  }
  return false;
}

export async function canTeacherAccessStudent(teacher: AuthUser, studentId: string): Promise<boolean> {
  if (teacher.role !== 'teacher') return false;
  const db = getDb();
  const res = await db.query<{ batch_id: string; role: string }>(
    'SELECT batch_id, role FROM users WHERE id = $1',
    [studentId]
  );
  const target = res.rows[0];
  if (!target || target.role !== 'student') return false;
  return target.batch_id === teacher.batchId;
}
