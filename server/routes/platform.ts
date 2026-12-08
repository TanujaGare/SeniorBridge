/** Platform-wide endpoints: public metadata, notifications, rewards and role dashboards */
import { Router } from 'express';
import { BRANCHES, COMM_METHODS, GOAL_PATHS } from '../services/knowledge.ts';
import { MATCH_WEIGHTS, MIN_MATCH_SCORE } from '../services/matching.ts';
import { OPPORTUNITY_WEIGHTS } from '../services/insights.ts';
import { CREDIT_RULES, LEVELS } from '../services/rewards.ts';
import { idParam, requireAuth, requireRole } from '../http.ts';
import { mentorSummary } from './shared.ts';
import { OPPORTUNITY_TYPES } from './opportunities.ts';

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
