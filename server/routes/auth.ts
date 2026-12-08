import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { BRANCHES } from '../services/knowledge.ts';
import {
  COOKIE,
  HttpError,
  badRequest,
  conflict,
  issueSession,
  rateLimit,
  requireAuth,
  validate,
  wrap,
} from '../http.ts';

export const DEMO_ACCOUNTS = {
  junior: 'demo.junior@seniorbridge.demo',
  senior: 'demo.senior@seniorbridge.demo',
  admin: 'demo.admin@seniorbridge.demo',
} as const;

const password = z
  .string()
  .min(8, 'must be at least 8 characters')
  .max(72)
  .regex(/[a-zA-Z]/, 'must contain a letter')
  .regex(/[0-9]/, 'must contain a number');

const registerSchema = z.object({
  name: z.string().trim().min(2).max(60),
  email: z.string().trim().toLowerCase().email().max(120),
  password,
  role: z.enum(['junior', 'senior']), // admins are never self-registered
  branch: z.enum(BRANCHES),
  year: z.coerce.number().int().min(1).max(5),
});
const loginSchema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(72) });

const authLimiter = rateLimit({
  windowMs: 15 * 60_000,
  max: 30,
  message: 'Too many login attempts. Try again in a few minutes.',
});
/** Per-account limit, so guessing one account's password from many IPs is also throttled */
const accountLimiter = rateLimit({
  windowMs: 15 * 60_000,
  max: 10,
  key: (req) =>
    `login:${String(req.body?.email ?? '')
      .trim()
      .toLowerCase()}`,
  message: 'Too many login attempts for this account. Try again in a few minutes.',
});
/** Compared against when the email is unknown, so both failure paths take the same bcrypt time */
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-not-a-password', 10);

export function authRoutes() {
  const r = Router();

  r.post(
    '/register',
    authLimiter,
    wrap(async (req, res) => {
      const body = validate(registerSchema, req.body);
      if (body.role === 'senior' && body.year < 2) throw badRequest('Seniors must be in year 2 or above to mentor');
      if (req.db.get('SELECT 1 FROM users WHERE email = ?', body.email))
        throw conflict('An account with this email already exists');
      const hash = await bcrypt.hash(body.password, 10);
      const id = req.db.tx(() => {
        const { id } = req.db.run(
          'INSERT INTO users (email, password_hash, name, role, branch, year) VALUES (?, ?, ?, ?, ?, ?)',
          body.email,
          hash,
          body.name,
          body.role,
          body.branch,
          body.year,
        );
        if (body.role === 'senior') req.db.run('INSERT INTO mentor_profiles (user_id) VALUES (?)', id);
        return id;
      });
      issueSession(res, id, body.email);
      res.status(201).json({ user: { id, name: body.name, email: body.email, role: body.role } });
    }),
  );

  r.post(
    '/login',
    authLimiter,
    accountLimiter,
    wrap(async (req, res) => {
      const body = validate(loginSchema, req.body);
      const u = req.db.get(
        'SELECT id, name, email, role, status, password_hash FROM users WHERE email = ?',
        body.email,
      );
      // Same message and same work for unknown email and wrong password (no account enumeration)
      const valid = await bcrypt.compare(body.password, u?.password_hash ?? DUMMY_HASH);
      if (!u || !valid) throw new HttpError(401, 'Invalid email or password');
      if (u.status !== 'active')
        throw new HttpError(403, `This account is ${u.status}. Contact the campus administrator.`);
      req.db.run(`UPDATE users SET last_active_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`, u.id);
      issueSession(res, u.id, u.email);
      res.json({ user: { id: u.id, name: u.name, email: u.email, role: u.role } });
    }),
  );

  r.post('/demo', authLimiter, (req, res) => {
    if (process.env.DEMO_MODE === 'false') throw new HttpError(404, 'Demo mode is disabled');
    const role = validate(z.object({ role: z.enum(['junior', 'senior', 'admin']) }), req.body).role;
    const u = req.db.get(
      `SELECT id, name, email, role FROM users WHERE email = ? AND is_demo = 1 AND status = 'active'`,
      DEMO_ACCOUNTS[role],
    );
    if (!u) throw new HttpError(404, 'Demo account not available');
    issueSession(res, u.id, u.email);
    res.json({ user: u });
  });

  r.post('/logout', (_req, res) => {
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  r.get('/me', requireAuth, (req, res) => {
    const unread = req.db.get(
      'SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read = 0',
      req.user!.id,
    )!.n;
    const u = req.db.get('SELECT id, name, email, role, branch, year, is_demo FROM users WHERE id = ?', req.user!.id)!;
    res.json({ user: { ...u, isDemo: !!u.is_demo, unread } });
  });

  return r;
}
