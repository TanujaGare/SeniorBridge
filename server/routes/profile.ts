import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { parseJson } from '../db.ts';
import { BRANCHES, COMM_METHODS } from '../services/knowledge.ts';
import { normalizeSkills } from '../services/parser.ts';
import {
  COOKIE,
  HttpError,
  badRequest,
  conflict,
  idParam,
  notFound,
  requireAuth,
  requireRole,
  validate,
  wrap,
  categorySlug,
} from '../http.ts';
import { getUserSkills, setMentorCategories, setUserSkills, tagEntitySkills } from '../repo.ts';

const skillList = z.array(z.string().trim().min(1).max(40)).max(30);

const profileSchema = z.object({
  name: z.string().trim().min(2).max(60),
  branch: z.enum(BRANCHES),
  year: z.coerce.number().int().min(1).max(5),
  bio: z.string().trim().max(600).default(''),
  goal: z.string().trim().max(200).default(''),
  skills: skillList.default([]),
  interests: skillList.default([]),
  showEmail: z.boolean().default(false),
});

const mentorSchema = z.object({
  headline: z.string().trim().max(120).default(''),
  available: z.boolean(),
  commMethods: z.array(z.enum(COMM_METHODS)).min(1, 'choose at least one communication method'),
  maxActive: z.coerce.number().int().min(1).max(20),
  categories: z.array(categorySlug).min(1, 'choose at least one guidance category').max(8),
});

const experienceSchema = z.object({
  type: z.enum(['project', 'internship', 'hackathon', 'certification', 'achievement']),
  title: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).default(''),
  skills: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
});

const slotSchema = z.object({
  dayOfWeek: z.coerce.number().int().min(0).max(6),
  startTime: z.string().regex(/^([01]\d|2[0-3]):(00|15|30|45)$/, 'use HH:MM in 15-minute steps'),
  durationMin: z.coerce.number().refine((n) => [30, 45, 60].includes(n), 'must be 30, 45 or 60'),
});

export function profileRoutes() {
  const r = Router();
  r.use(requireAuth);

  r.get('/', (req, res) => {
    const db = req.db;
    const u = db.get(
      `SELECT id, name, email, role, branch, year, bio, goal, interests, show_email, created_at
                      FROM users WHERE id = ?`,
      req.user!.id,
    )!;
    const out: Record<string, unknown> = {
      ...u,
      showEmail: !!u.show_email,
      interests: parseJson(u.interests, []),
      skills: getUserSkills(db, u.id),
    };
    if (u.role === 'senior') {
      const mp = db.get('SELECT * FROM mentor_profiles WHERE user_id = ?', u.id)!;
      out.mentor = {
        headline: mp.headline,
        available: !!mp.available,
        commMethods: parseJson(mp.comm_methods, []),
        maxActive: mp.max_active,
        verified: !!mp.verified,
        categories: db
          .all<{ slug: string }>(
            `SELECT c.slug FROM mentor_categories mc JOIN categories c ON c.id = mc.category_id
                                              WHERE mc.user_id = ?`,
            u.id,
          )
          .map((c) => c.slug),
      };
      out.experiences = db.all(
        'SELECT id, type, title, description, verified FROM mentor_experiences WHERE user_id = ? ORDER BY id DESC',
        u.id,
      );
      out.slots = db.all(
        'SELECT id, day_of_week, start_time, duration_min FROM availability_slots WHERE mentor_id = ? ORDER BY day_of_week, start_time',
        u.id,
      );
    }
    res.json(out);
  });

  r.put('/', (req, res) => {
    const b = validate(profileSchema, req.body);
    if (req.user!.role === 'senior' && b.year < 2) throw badRequest('Seniors must be in year 2 or above');
    req.db.tx(() => {
      req.db.run(
        'UPDATE users SET name = ?, branch = ?, year = ?, bio = ?, goal = ?, interests = ?, show_email = ? WHERE id = ?',
        b.name,
        b.branch,
        b.year,
        b.bio,
        b.goal,
        JSON.stringify(normalizeSkills(b.interests)),
        b.showEmail ? 1 : 0,
        req.user!.id,
      );
      setUserSkills(req.db, req.user!.id, b.skills);
    });
    res.json({ ok: true });
  });

  r.put('/mentor', requireRole('senior'), (req, res) => {
    const b = validate(mentorSchema, req.body);
    req.db.tx(() => {
      req.db.run(
        'UPDATE mentor_profiles SET headline = ?, available = ?, comm_methods = ?, max_active = ? WHERE user_id = ?',
        b.headline,
        b.available ? 1 : 0,
        JSON.stringify(b.commMethods),
        b.maxActive,
        req.user!.id,
      );
      setMentorCategories(req.db, req.user!.id, b.categories);
    });
    res.json({ ok: true });
  });

  r.post('/experiences', requireRole('senior'), (req, res) => {
    const b = validate(experienceSchema, req.body);
    const count = req.db.get('SELECT COUNT(*) AS n FROM mentor_experiences WHERE user_id = ?', req.user!.id)!.n;
    if (count >= 25) throw badRequest('You can list up to 25 portfolio entries');
    // New entries always start unverified; only admins can verify
    const id = req.db.tx(() => {
      const { id } = req.db.run(
        'INSERT INTO mentor_experiences (user_id, type, title, description) VALUES (?, ?, ?, ?)',
        req.user!.id,
        b.type,
        b.title,
        b.description,
      );
      tagEntitySkills(req.db, 'experience', id, b.skills, `${b.title} ${b.description}`); // knowledge-graph edges
      return id;
    });
    res.status(201).json({ id });
  });

  r.delete('/experiences/:id', requireRole('senior'), (req, res) => {
    const { changes } = req.db.run(
      'DELETE FROM mentor_experiences WHERE id = ? AND user_id = ?',
      idParam(req),
      req.user!.id,
    );
    if (!changes) throw notFound('Entry not found');
    res.json({ ok: true });
  });

  r.post('/slots', requireRole('senior'), (req, res) => {
    const b = validate(slotSchema, req.body);
    if (
      req.db.get(
        'SELECT 1 FROM availability_slots WHERE mentor_id = ? AND day_of_week = ? AND start_time = ?',
        req.user!.id,
        b.dayOfWeek,
        b.startTime,
      )
    ) {
      throw conflict('You already have a slot at that time');
    }
    const { id } = req.db.run(
      'INSERT INTO availability_slots (mentor_id, day_of_week, start_time, duration_min) VALUES (?, ?, ?, ?)',
      req.user!.id,
      b.dayOfWeek,
      b.startTime,
      b.durationMin,
    );
    res.status(201).json({ id });
  });

  r.delete('/slots/:id', requireRole('senior'), (req, res) => {
    const { changes } = req.db.run(
      'DELETE FROM availability_slots WHERE id = ? AND mentor_id = ?',
      idParam(req),
      req.user!.id,
    );
    if (!changes) throw notFound('Slot not found');
    res.json({ ok: true });
  });

  /** Deactivation: anonymise personal data, keep anonymous aggregate records intact */
  r.post(
    '/deactivate',
    wrap(async (req, res) => {
      const { password } = validate(z.object({ password: z.string().min(1).max(72) }), req.body);
      const u = req.db.get('SELECT password_hash, role, is_demo FROM users WHERE id = ?', req.user!.id)!;
      if (u.is_demo) throw badRequest('Shared demo accounts cannot be deactivated');
      if (u.role === 'admin') throw badRequest('Administrator accounts cannot be self-deactivated');
      if (!(await bcrypt.compare(password, u.password_hash))) throw new HttpError(401, 'Incorrect password');
      const id = req.user!.id;
      req.db.tx(() => {
        req.db.run(
          `UPDATE users SET status = 'deactivated', name = 'Former member', email = ?, bio = '', goal = '',
                  interests = '[]', show_email = 0, password_hash = '!' WHERE id = ?`,
          `deactivated-${id}@invalid.local`,
          id,
        );
        req.db.run('DELETE FROM user_skills WHERE user_id = ?', id);
        req.db.run('DELETE FROM availability_slots WHERE mentor_id = ?', id);
        req.db.run('UPDATE mentor_profiles SET available = 0 WHERE user_id = ?', id);
        req.db.run(
          `UPDATE mentorship_requests SET status = 'cancelled', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
                  WHERE (junior_id = ? OR mentor_id = ?) AND status IN ('pending','accepted','scheduled')`,
          id,
          id,
        );
        req.db.run(
          `UPDATE sessions SET status = 'cancelled' WHERE (junior_id = ? OR mentor_id = ?) AND status = 'scheduled'`,
          id,
          id,
        );
        req.db.run(`UPDATE opportunities SET status = 'closed' WHERE owner_id = ?`, id);
      });
      res.clearCookie(COOKIE, { path: '/' });
      res.json({ ok: true });
    }),
  );

  return r;
}
