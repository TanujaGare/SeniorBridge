import { Router } from 'express';
import { z } from 'zod';
import { BRANCHES, COMM_METHODS, GOAL_PATHS } from '../services/knowledge.ts';
import { MATCH_WEIGHTS, MIN_MATCH_SCORE } from '../services/matching.ts';
import { OPPORTUNITY_WEIGHTS } from '../services/insights.ts';
import { CREDIT_RULES, LEVELS } from '../services/rewards.ts';
import { badRequest, conflict, idParam, notFound, requireAuth, requireRole, validate } from '../http.ts';
import { logAdmin, notify } from '../repo.ts';
import { mentorSummary } from './shared.ts';
import { OPPORTUNITY_TYPES } from './community.ts';

export function metaRoutes() {
  const r = Router();
  r.get('/', (req, res) => {
    res.json({
      categories: req.db.all('SELECT slug, name FROM categories WHERE active = 1 ORDER BY id'),
      branches: BRANCHES,
      commMethods: COMM_METHODS,
      opportunityTypes: OPPORTUNITY_TYPES,
      goals: GOAL_PATHS.map((g) => ({ id: g.id, label: g.label })),
      matchWeights: MATCH_WEIGHTS,
      minMatchScore: MIN_MATCH_SCORE,
      opportunityWeights: OPPORTUNITY_WEIGHTS,
      creditRules: CREDIT_RULES,
      levels: LEVELS,
      demoMode: process.env.DEMO_MODE !== 'false',
    });
  });
  return r;
}

export function notificationRoutes() {
  const r = Router();
  r.use(requireAuth);
  r.get('/', (req, res) => {
    res.json({
      notifications: req.db.all(
        'SELECT id, message, link, read, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 100',
        req.user!.id,
      ),
    });
  });
  r.post('/read-all', (req, res) => {
    req.db.run('UPDATE notifications SET read = 1 WHERE user_id = ?', req.user!.id);
    res.json({ ok: true });
  });
  r.post('/:id/read', (req, res) => {
    req.db.run('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?', idParam(req), req.user!.id);
    res.json({ ok: true });
  });
  return r;
}

export function rewardRoutes() {
  const r = Router();
  r.use(requireAuth);

  r.get('/me', requireRole('senior'), (req, res) => {
    const history = req.db.all(
      'SELECT amount, reason, created_at FROM mentor_credits WHERE mentor_id = ? ORDER BY id DESC LIMIT 50',
      req.user!.id,
    );
    res.json({ ...mentorSummary(req.db, req.user!.id), history, rules: CREDIT_RULES });
  });

  /** Leaderboards computed from completed sessions, credits and feedback */
  r.get('/leaderboard', (req, res) => {
    const mostActive = req.db
      .all(`SELECT u.id, u.name, u.branch, u.year, COALESCE(SUM(mc.amount), 0) AS credits, COUNT(mc.id) AS sessions
                                   FROM users u JOIN mentor_credits mc ON mc.mentor_id = u.id
                                   WHERE u.role = 'senior' AND u.status = 'active' GROUP BY u.id ORDER BY credits DESC, sessions DESC LIMIT 10`);
    const topRated = req.db
      .all(`SELECT u.id, u.name, u.branch, u.year, ROUND(AVG(f.overall), 2) AS rating, COUNT(f.id) AS reviews
                                 FROM users u JOIN feedback f ON f.mentor_id = u.id
                                 WHERE u.role = 'senior' AND u.status = 'active' GROUP BY u.id HAVING COUNT(f.id) >= 2
                                 ORDER BY rating DESC, reviews DESC LIMIT 10`);
    // Mentor of the Month: most credits in the last 30 days, ties broken by average rating
    const motm = req.db.get(`SELECT u.id, u.name, u.branch, SUM(mc.amount) AS credits,
                                    (SELECT ROUND(AVG(overall), 1) FROM feedback f WHERE f.mentor_id = u.id) AS rating
                             FROM mentor_credits mc JOIN users u ON u.id = mc.mentor_id
                             WHERE mc.created_at >= datetime('now', '-30 days') AND u.status = 'active'
                             GROUP BY u.id ORDER BY credits DESC, rating DESC LIMIT 1`);
    res.json({ mostActive, topRated, mentorOfMonth: motm ?? null });
  });

  return r;
}

export function dashboardRoutes() {
  const r = Router();
  r.use(requireAuth);
  r.get('/', (req, res) => {
    const db = req.db;
    const uid = req.user!.id;
    const upcoming = db.all(
      `SELECT s.id, s.starts_at, s.duration_min, r.title, m.name AS mentor_name, j.name AS junior_name
                             FROM sessions s JOIN mentorship_requests r ON r.id = s.request_id
                             JOIN users m ON m.id = s.mentor_id JOIN users j ON j.id = s.junior_id
                             WHERE (s.mentor_id = ? OR s.junior_id = ?) AND s.status = 'scheduled' AND s.starts_at > ? ORDER BY s.starts_at LIMIT 5`,
      uid,
      uid,
      new Date().toISOString(),
    );
    const toConfirm = db.get(
      `SELECT COUNT(*) AS n FROM sessions WHERE status = 'scheduled' AND starts_at <= ? AND
                              ((mentor_id = ? AND mentor_confirmed = 0) OR (junior_id = ? AND junior_confirmed = 0))`,
      new Date().toISOString(),
      uid,
      uid,
    )!.n;
    if (req.user!.role === 'junior') {
      const counts = Object.fromEntries(
        db
          .all<{ status: string; n: number }>(
            'SELECT status, COUNT(*) AS n FROM mentorship_requests WHERE junior_id = ? GROUP BY status',
            uid,
          )
          .map((x) => [x.status, x.n]),
      );
      const feedbackDue = db.get(
        `SELECT COUNT(*) AS n FROM sessions s LEFT JOIN feedback f ON f.session_id = s.id
                                  WHERE s.junior_id = ? AND s.status = 'completed' AND f.id IS NULL`,
        uid,
      )!.n;
      const applications = db.get(
        `SELECT COUNT(*) AS n FROM applications WHERE applicant_id = ? AND status <> 'withdrawn'`,
        uid,
      )!.n;
      const questions = db.get(`SELECT COUNT(*) AS n FROM questions WHERE asker_id = ?`, uid)!.n;
      return res.json({
        role: 'junior',
        requestCounts: counts,
        upcoming,
        toConfirm,
        feedbackDue,
        applications,
        questions,
      });
    }
    if (req.user!.role === 'senior') {
      const pending = db
        .all(
          `SELECT r.id, r.title, r.is_anonymous, r.match_score, r.created_at, j.name AS junior_name, c.name AS category
                              FROM mentorship_requests r JOIN users j ON j.id = r.junior_id JOIN categories c ON c.id = r.category_id
                              WHERE r.mentor_id = ? AND r.status = 'pending' ORDER BY r.id DESC LIMIT 5`,
          uid,
        )
        .map((p) => ({ ...p, junior_name: p.is_anonymous ? 'Anonymous junior' : p.junior_name }));
      const openQuestions = db.get(
        `SELECT COUNT(*) AS n FROM questions WHERE status = 'open'
                                    AND category_id IN (SELECT category_id FROM mentor_categories WHERE user_id = ?)`,
        uid,
      )!.n;
      const pendingApplications = db.get(
        `SELECT COUNT(*) AS n FROM applications a JOIN opportunities o ON o.id = a.opportunity_id
                                          WHERE o.owner_id = ? AND a.status = 'pending'`,
        uid,
      )!.n;
      return res.json({
        role: 'senior',
        pending,
        upcoming,
        toConfirm,
        openQuestions,
        pendingApplications,
        ...mentorSummary(db, uid),
      });
    }
    res.json({ role: 'admin', upcoming: [], toConfirm: 0 });
  });
  return r;
}

// --------------------------------------------------------------------- admin

export function adminRoutes() {
  const r = Router();
  r.use(requireRole('admin'));

  r.get('/analytics', (req, res) => {
    const db = req.db;
    const count = (sql: string) => db.get(sql)!.n as number;
    const usersByRole = db.all(`SELECT role, COUNT(*) AS n FROM users WHERE status = 'active' GROUP BY role`);
    const requestsByStatus = db.all('SELECT status, COUNT(*) AS n FROM mentorship_requests GROUP BY status');
    // Demand (requests + questions) vs supply (available mentors) per category: highlights mentor shortages
    const demandSupply = db.all(`SELECT c.slug, c.name,
        (SELECT COUNT(*) FROM mentorship_requests r WHERE r.category_id = c.id) +
        (SELECT COUNT(*) FROM questions q WHERE q.category_id = c.id) AS demand,
        (SELECT COUNT(*) FROM mentor_categories mc JOIN users u ON u.id = mc.user_id JOIN mentor_profiles mp ON mp.user_id = u.id
          WHERE mc.category_id = c.id AND u.status = 'active' AND mp.available = 1) AS supply
      FROM categories c WHERE c.active = 1 ORDER BY demand DESC`);
    const responseTime = db.get(`SELECT ROUND(AVG((julianday(updated_at) - julianday(created_at)) * 24), 1) AS hours
                                 FROM mentorship_requests WHERE status NOT IN ('pending','cancelled')`)!.hours;
    res.json({
      totals: {
        users: count(`SELECT COUNT(*) AS n FROM users WHERE status = 'active'`),
        requests: count('SELECT COUNT(*) AS n FROM mentorship_requests'),
        completedSessions: count(`SELECT COUNT(*) AS n FROM sessions WHERE status = 'completed'`),
        creditsAwarded: count('SELECT COALESCE(SUM(amount), 0) AS n FROM mentor_credits'),
        questions: count('SELECT COUNT(*) AS n FROM questions'),
        openReports: count(`SELECT COUNT(*) AS n FROM reports WHERE status = 'open'`),
        opportunities: count(`SELECT COUNT(*) AS n FROM opportunities WHERE status = 'open'`),
        avgRating: db.get('SELECT ROUND(AVG(overall), 2) AS n FROM feedback')!.n,
      },
      usersByRole,
      requestsByStatus,
      demandSupply,
      avgResponseHours: responseTime,
      acceptanceRate: (() => {
        const decided =
          db.get(`SELECT SUM(status IN ('accepted','scheduled','completed')) AS ok, SUM(status = 'rejected') AS no
                                FROM mentorship_requests`)!;
        const total = (decided.ok ?? 0) + (decided.no ?? 0);
        return total ? Math.round((100 * decided.ok) / total) : null;
      })(),
    });
  });

  r.get('/monitor', (req, res) => {
    const db = req.db;
    const unanswered =
      db.all(`SELECT r.id, r.title, r.created_at, m.id AS mentor_id, m.name AS mentor_name, c.name AS category,
                                      ROUND((julianday('now') - julianday(r.created_at)) * 24) AS hours_waiting
                               FROM mentorship_requests r JOIN users m ON m.id = r.mentor_id JOIN categories c ON c.id = r.category_id
                               WHERE r.status = 'pending' AND r.created_at < datetime('now', '-48 hours') ORDER BY r.created_at`);
    const unansweredQuestions =
      db.all(`SELECT q.id, q.title, c.name AS category, q.created_at FROM questions q JOIN categories c ON c.id = q.category_id
                                        WHERE q.status = 'open' AND q.created_at < datetime('now', '-48 hours') ORDER BY q.created_at`);
    // Inactive mentor = unavailable, no slots, or no login in 30 days
    const inactiveMentors = db.all(`SELECT u.id, u.name, u.branch, u.last_active_at, mp.available,
                                           (SELECT COUNT(*) FROM availability_slots s WHERE s.mentor_id = u.id) AS slots
                                    FROM users u JOIN mentor_profiles mp ON mp.user_id = u.id
                                    WHERE u.role = 'senior' AND u.status = 'active'
                                      AND (mp.available = 0 OR u.last_active_at < datetime('now', '-30 days')
                                           OR NOT EXISTS (SELECT 1 FROM availability_slots s WHERE s.mentor_id = u.id))`);
    res.json({ unanswered, unansweredQuestions, inactiveMentors });
  });

  r.get('/users', (req, res) => {
    const q = `%${String(req.query.q ?? '').slice(0, 60)}%`;
    const role = String(req.query.role ?? '');
    const rows = req.db.all(
      `SELECT u.id, u.name, u.email, u.role, u.branch, u.year, u.status, u.is_demo, u.created_at, mp.verified,
                                    (SELECT COUNT(*) FROM mentor_experiences e WHERE e.user_id = u.id AND e.verified = 0) AS unverified_entries
                             FROM users u LEFT JOIN mentor_profiles mp ON mp.user_id = u.id
                             WHERE (u.name LIKE ? OR u.email LIKE ?) ${role ? 'AND u.role = ?' : ''} ORDER BY u.id LIMIT 200`,
      ...(role ? [q, q, role] : [q, q]),
    );
    res.json({ users: rows });
  });

  r.post('/users/:id/status', (req, res) => {
    const id = idParam(req);
    const { status, note } = validate(
      z.object({ status: z.enum(['active', 'suspended']), note: z.string().max(300).default('') }),
      req.body,
    );
    const u = req.db.get('SELECT role, status FROM users WHERE id = ?', id);
    if (!u) throw notFound('User not found');
    if (u.role === 'admin') throw badRequest('Administrator accounts cannot be suspended here');
    if (u.status === 'deactivated') throw badRequest('Deactivated accounts cannot be changed');
    req.db.run('UPDATE users SET status = ? WHERE id = ?', status, id);
    logAdmin(req.db, req.user!.id, `user_${status}`, 'user', id, note);
    res.json({ ok: true });
  });

  r.get('/mentors/:id/experiences', (req, res) => {
    res.json({
      experiences: req.db.all(
        'SELECT id, type, title, description, verified FROM mentor_experiences WHERE user_id = ? ORDER BY id',
        idParam(req),
      ),
    });
  });

  r.post('/mentors/:id/verify', (req, res) => {
    const id = idParam(req);
    const { verified } = validate(z.object({ verified: z.boolean() }), req.body);
    const { changes } = req.db.run(
      `UPDATE mentor_profiles SET verified = ?, verified_at = CASE WHEN ? THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') END WHERE user_id = ?`,
      verified ? 1 : 0,
      verified ? 1 : 0,
      id,
    );
    if (!changes) throw notFound('Mentor profile not found');
    logAdmin(req.db, req.user!.id, verified ? 'mentor_verified' : 'mentor_unverified', 'user', id);
    if (verified) notify(req.db, id, 'Your mentor profile was verified by the campus administrator', '/achievements');
    res.json({ ok: true });
  });

  r.post('/experiences/:id/verify', (req, res) => {
    const id = idParam(req);
    const { verified } = validate(z.object({ verified: z.boolean() }), req.body);
    const e = req.db.get('SELECT user_id, title FROM mentor_experiences WHERE id = ?', id);
    if (!e) throw notFound('Entry not found');
    req.db.run('UPDATE mentor_experiences SET verified = ? WHERE id = ?', verified ? 1 : 0, id);
    logAdmin(req.db, req.user!.id, verified ? 'experience_verified' : 'experience_unverified', 'experience', id);
    if (verified) notify(req.db, e.user_id, `"${e.title}" on your portfolio was verified`, '/profile');
    res.json({ ok: true });
  });

  r.get('/reports', (req, res) => {
    const rows = req.db
      .all(`SELECT r.id, r.target_type, r.target_id, r.reason, r.status, r.created_at, u.name AS reporter
                             FROM reports r JOIN users u ON u.id = r.reporter_id ORDER BY r.status = 'open' DESC, r.id DESC LIMIT 200`);
    const preview = (type: string, id: number): string => {
      const q: Record<string, string> = {
        question: 'SELECT title AS t FROM questions WHERE id = ?',
        answer: 'SELECT body AS t FROM answers WHERE id = ?',
        opportunity: 'SELECT title AS t FROM opportunities WHERE id = ?',
        user: 'SELECT name AS t FROM users WHERE id = ?',
        feedback: 'SELECT comment AS t FROM feedback WHERE id = ?',
        knowledge: 'SELECT title AS t FROM knowledge_entries WHERE id = ?',
      };
      return String(req.db.get(q[type], id)?.t ?? '(deleted)').slice(0, 160);
    };
    res.json({ reports: rows.map((r) => ({ ...r, preview: preview(r.target_type, r.target_id) })) });
  });

  r.post('/reports/:id', (req, res) => {
    const id = idParam(req);
    const { action, hideContent, note } = validate(
      z.object({
        action: z.enum(['resolve', 'dismiss']),
        hideContent: z.boolean().default(false),
        note: z.string().max(300).default(''),
      }),
      req.body,
    );
    const rep = req.db.get('SELECT * FROM reports WHERE id = ?', id);
    if (!rep) throw notFound('Report not found');
    if (rep.status !== 'open') throw conflict('Report already handled');
    req.db.tx(() => {
      req.db.run('UPDATE reports SET status = ? WHERE id = ?', action === 'resolve' ? 'resolved' : 'dismissed', id);
      if (action === 'resolve' && hideContent) {
        const hide: Record<string, string> = {
          question: `UPDATE questions SET status = 'hidden' WHERE id = ?`,
          answer: 'UPDATE answers SET hidden = 1 WHERE id = ?',
          opportunity: `UPDATE opportunities SET status = 'hidden' WHERE id = ?`,
          user: `UPDATE users SET status = 'suspended' WHERE id = ? AND role <> 'admin'`,
          feedback: `UPDATE feedback SET comment = '[removed by moderator]' WHERE id = ?`,
          knowledge: `UPDATE knowledge_entries SET status = 'hidden' WHERE id = ?`,
        };
        req.db.run(hide[rep.target_type], rep.target_id);
      }
      logAdmin(
        req.db,
        req.user!.id,
        `report_${action}${hideContent ? '_hidden' : ''}`,
        rep.target_type,
        rep.target_id,
        note,
      );
    });
    res.json({ ok: true });
  });

  /**
   * Reveals the author of an anonymous question ONLY when it has an open/resolved
   * report against it. Every reveal is written to the audit log.
   */
  r.post('/questions/:id/reveal', (req, res) => {
    const id = idParam(req);
    const { reason } = validate(
      z.object({ reason: z.string().trim().min(10, 'a safety reason is required').max(300) }),
      req.body,
    );
    if (
      !req.db.get(
        `SELECT 1 FROM reports WHERE target_type = 'question' AND target_id = ? AND status <> 'dismissed'`,
        id,
      )
    ) {
      throw badRequest('Identity can only be revealed for reported questions');
    }
    const q = req.db.get(
      'SELECT u.id, u.name, u.email FROM questions q JOIN users u ON u.id = q.asker_id WHERE q.id = ?',
      id,
    );
    if (!q) throw notFound('Question not found');
    logAdmin(req.db, req.user!.id, 'anonymous_identity_revealed', 'question', id, reason);
    res.json({ asker: q });
  });

  r.get('/categories', (req, res) => {
    res.json({
      categories: req.db.all(`SELECT c.id, c.slug, c.name, c.active,
      (SELECT COUNT(*) FROM mentor_categories mc WHERE mc.category_id = c.id) AS mentors FROM categories c ORDER BY c.id`),
    });
  });

  r.post('/categories', (req, res) => {
    const { name } = validate(z.object({ name: z.string().trim().min(3).max(50) }), req.body);
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    if (!slug) throw badRequest('Invalid category name');
    if (req.db.get('SELECT 1 FROM categories WHERE slug = ?', slug)) throw conflict('Category already exists');
    const { id } = req.db.run('INSERT INTO categories (slug, name) VALUES (?, ?)', slug, name);
    logAdmin(req.db, req.user!.id, 'category_created', 'category', id, name);
    res.status(201).json({ id });
  });

  r.post('/categories/:id/toggle', (req, res) => {
    const id = idParam(req);
    const { changes } = req.db.run('UPDATE categories SET active = 1 - active WHERE id = ?', id);
    if (!changes) throw notFound('Category not found');
    logAdmin(req.db, req.user!.id, 'category_toggled', 'category', id);
    res.json({ ok: true });
  });

  r.get('/actions', (req, res) => {
    res.json({
      actions: req.db.all(
        `SELECT a.*, u.name AS admin_name FROM admin_actions a JOIN users u ON u.id = a.admin_id ORDER BY a.id DESC LIMIT 100`,
      ),
    });
  });

  return r;
}
