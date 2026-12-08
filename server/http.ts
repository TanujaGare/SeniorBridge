import type { NextFunction, Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { z, type ZodTypeAny } from 'zod';
import type { DB, Row } from './db.ts';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const badRequest = (m: string) => new HttpError(400, m);
export const forbidden = (m = 'You are not allowed to do that') => new HttpError(403, m);
export const notFound = (m = 'Not found') => new HttpError(404, m);
export const conflict = (m: string) => new HttpError(409, m);

/** Validate untrusted input; throws a 400 with a human-readable message */
export function validate<S extends ZodTypeAny>(schema: S, data: unknown): z.infer<S> {
  const r = schema.safeParse(data);
  if (!r.success) {
    const issue = r.error.issues[0];
    const field = issue.path.join('.');
    throw badRequest(field ? `${field}: ${issue.message}` : issue.message);
  }
  return r.data;
}

/** Express 4 does not catch async errors; route them to the error handler */
export const wrap =
  (fn: (req: Request, res: Response, next: NextFunction) => unknown): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

export const idParam = (req: Request, name = 'id'): number => {
  const n = Number(req.params[name]);
  if (!Number.isInteger(n) || n <= 0) throw badRequest('Invalid id');
  return n;
};

// ------------------------------------------------------------------ auth

export interface AuthUser {
  id: number;
  role: 'junior' | 'senior' | 'admin';
  name: string;
  email: string;
  status: string;
}
// Express declares its request types in a global namespace, so augmentation has to use one too.
declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      db: DB;
    }
  }
}

export const COOKIE = 'sb_session';
const TOKEN_TTL_SEC = 60 * 60 * 24 * 7;

export function jwtSecret(): string {
  const s = process.env.JWT_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET must be set (16+ chars) in production');
  return 'dev-only-insecure-secret-change-me';
}

/** The token binds id AND email, so it can never resolve to a different user if ids are reused (e.g. a re-seeded instance) */
export function issueSession(res: Response, userId: number, email: string) {
  const token = jwt.sign({ sub: String(userId), email: email.toLowerCase() }, jwtSecret(), {
    expiresIn: TOKEN_TTL_SEC,
  });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: TOKEN_TTL_SEC * 1000,
    path: '/',
  });
}

/** Loads the user from the cookie on every request (so suspensions apply immediately) */
export const loadUser: RequestHandler = (req, _res, next) => {
  const token = req.cookies?.[COOKIE];
  if (token) {
    try {
      const payload = jwt.verify(token, jwtSecret()) as { sub: string; email?: string };
      const u = req.db.get<Row>('SELECT id, role, name, email, status FROM users WHERE id = ?', Number(payload.sub));
      if (u && u.status === 'active' && String(u.email).toLowerCase() === payload.email) req.user = u as AuthUser;
    } catch {
      /* invalid or expired token: treat as anonymous */
    }
  }
  next();
};

export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, 'Please log in to continue'));
  next();
};

export const requireRole =
  (...roles: AuthUser['role'][]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(new HttpError(401, 'Please log in to continue'));
    if (!roles.includes(req.user.role)) return next(forbidden('Your role cannot access this feature'));
    next();
  };

// ------------------------------------------------------------ rate limit

/** Small fixed-window in-memory limiter (single-instance deployment) */
export function rateLimit(opts: {
  windowMs: number;
  max: number;
  key?: (req: Request) => string;
  message?: string;
}): RequestHandler {
  const hits = new Map<string, { count: number; reset: number }>();
  return (req, _res, next) => {
    if (process.env.DISABLE_RATE_LIMIT === 'true') return next();
    const k = opts.key ? opts.key(req) : (req.ip ?? 'unknown');
    const now = Date.now();
    const h = hits.get(k);
    if (!h || h.reset < now) {
      hits.set(k, { count: 1, reset: now + opts.windowMs });
      if (hits.size > 10_000) for (const [key, v] of hits) if (v.reset < now) hits.delete(key);
      return next();
    }
    h.count += 1;
    if (h.count > opts.max) return next(new HttpError(429, opts.message ?? 'Too many requests, please slow down'));
    next();
  };
}

/** Category slugs are validated in shape here and against the DB (active categories) in the handlers */
export const categorySlug = z.string().regex(/^[a-z0-9-]{2,60}$/, 'invalid category');
