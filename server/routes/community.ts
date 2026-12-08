import { Router } from 'express';
import { z } from 'zod';
import { parseJson, type Row } from '../db.ts';
import { BRANCHES } from '../services/knowledge.ts';
import { scoreOpportunity } from '../services/insights.ts';
import { normalizeSkills } from '../services/parser.ts';
import { campusDate, isValidDate } from '../services/time.ts';
import {
  badRequest,
  categorySlug,
  conflict,
  forbidden,
  idParam,
  notFound,
  rateLimit,
  requireAuth,
  requireRole,
  validate,
} from '../http.ts';
import { categoryId, notify, studentContext, tagEntitySkills } from '../repo.ts';

// Basic abuse filter; real deployments would plug in a moderation service
const BLOCKED_TERMS = ['idiot', 'stupid', 'fuck', 'shit', 'bitch', 'bastard', 'chutiya', 'madarchod', 'bhenchod'];
export function containsAbuse(text: string): boolean {
  const t = text.toLowerCase();
  return BLOCKED_TERMS.some((w) => new RegExp(`\\b${w}`).test(t));
}
const looksLikeSpam = (text: string) => /(https?:\/\/\S+.*){3,}/i.test(text) || /(.)\1{9,}/.test(text);

function guardContent(...texts: string[]) {
  for (const t of texts) {
    if (containsAbuse(t)) throw badRequest('Please keep the language respectful');
    if (looksLikeSpam(t)) throw badRequest('This looks like spam (too many links or repeated characters)');
  }
}

// ----------------------------------------------------------------- questions

const questionSchema = z.object({
  title: z.string().trim().min(10, 'should be at least 10 characters').max(150),
  body: z.string().trim().min(10, 'should be at least 10 characters').max(2000),
  category: categorySlug,
  anonymous: z.boolean().default(true),
});

const questionLimiter = rateLimit({
  windowMs: 60 * 60_000,
  max: 6,
  key: (req) => `q:${req.user?.id}`,
  message: 'You can post up to 6 questions per hour',
});
const answerLimiter = rateLimit({ windowMs: 10 * 60_000, max: 20, key: (req) => `a:${req.user?.id}` });

/** The asker's identity is never sent to other users when anonymous */
function presentAuthor(row: Row, viewerId: number, askerId: number, anonymous: boolean) {
  const isAsker = row.author_id === askerId;
  if (isAsker && anonymous)
    return { name: row.author_id === viewerId ? 'You (anonymous)' : 'Anonymous asker', role: 'junior', isAsker: true };
  return { name: row.author_name, role: row.author_role, id: row.author_id, isAsker };
}

export function questionRoutes() {
  const r = Router();
  r.use(requireAuth);

  r.get('/', (req, res) => {
    const uid = req.user!.id;
    const category = String(req.query.category ?? '');
    const mine = req.query.mine === 'true';
    const forMe = req.query.forMe === 'true' && req.user!.role === 'senior';
    const where: string[] = [`q.status <> 'hidden'`];
    const params: (string | number)[] = [];
    if (category) {
      where.push('c.slug = ?');
      params.push(category);
    }
    if (mine) {
      where.push('q.asker_id = ?');
      params.push(uid);
    }
    if (forMe) {
      // route questions to mentors who guide in that category
      where.push('q.category_id IN (SELECT category_id FROM mentor_categories WHERE user_id = ?)');
      params.push(uid);
    }
    const rows = req.db.all(
      `SELECT q.id, q.title, q.body, q.status, q.is_anonymous, q.asker_id, q.created_at, c.slug, c.name AS category,
                                    u.name AS asker_name,
                                    (SELECT COUNT(*) FROM answers a WHERE a.question_id = q.id AND a.hidden = 0) AS answer_count
                             FROM questions q JOIN categories c ON c.id = q.category_id JOIN users u ON u.id = q.asker_id
                             WHERE ${where.join(' AND ')} ORDER BY q.status = 'open' DESC, q.id DESC LIMIT 100`,
      ...params,
    );
    res.json({
      questions: rows.map((q) => ({
        id: q.id,
        title: q.title,
        body: q.body,
        status: q.status,
        category: { slug: q.slug, name: q.category },
        anonymous: !!q.is_anonymous,
        isMine: q.asker_id === uid,
        answerCount: q.answer_count,
        createdAt: q.created_at,
        askedBy: q.is_anonymous ? (q.asker_id === uid ? 'You (anonymous)' : 'Anonymous junior') : q.asker_name,
      })),
    });
  });

  r.get('/:id', (req, res) => {
    const uid = req.user!.id;
    const q = req.db.get(
      `SELECT q.*, c.name AS category, c.slug, u.name AS asker_name FROM questions q
                          JOIN categories c ON c.id = q.category_id JOIN users u ON u.id = q.asker_id WHERE q.id = ?`,
      idParam(req),
    );
    if (!q || (q.status === 'hidden' && req.user!.role !== 'admin')) throw notFound('Question not found');
    const answers = req.db.all(
      `SELECT a.id, a.body, a.created_at, a.author_id, u.name AS author_name, u.role AS author_role
                                FROM answers a JOIN users u ON u.id = a.author_id WHERE a.question_id = ? AND a.hidden = 0 ORDER BY a.id`,
      q.id,
    );
    res.json({
      question: {
        id: q.id,
        title: q.title,
        body: q.body,
        status: q.status,
        category: { slug: q.slug, name: q.category },
        anonymous: !!q.is_anonymous,
        isMine: q.asker_id === uid,
        createdAt: q.created_at,
        askedBy: q.is_anonymous ? (q.asker_id === uid ? 'You (anonymous)' : 'Anonymous junior') : q.asker_name,
      },
      answers: answers.map((a) => ({
        id: a.id,
        body: a.body,
        createdAt: a.created_at,
        isMine: a.author_id === uid,
        author: presentAuthor(a, uid, q.asker_id, !!q.is_anonymous),
      })),
    });
  });

  r.post('/', requireRole('junior'), questionLimiter, (req, res) => {
    const b = validate(questionSchema, req.body);
    guardContent(b.title, b.body);
    const db = req.db;
    if (
      db.get(
        `SELECT 1 FROM questions WHERE asker_id = ? AND lower(title) = lower(?) AND created_at > datetime('now', '-1 day')`,
        req.user!.id,
        b.title,
      )
    ) {
      throw conflict('You already asked this question today');
    }
    const catId = categoryId(db, b.category);
    const { id } = db.run(
      'INSERT INTO questions (asker_id, category_id, title, body, is_anonymous) VALUES (?, ?, ?, ?, ?)',
      req.user!.id,
      catId,
      b.title,
      b.body,
      b.anonymous ? 1 : 0,
    );
    // Route to up to 5 available mentors in that category
    const mentors = db.all<{ user_id: number }>(
      `SELECT mc.user_id FROM mentor_categories mc JOIN users u ON u.id = mc.user_id
                                                JOIN mentor_profiles mp ON mp.user_id = u.id
                                                WHERE mc.category_id = ? AND u.status = 'active' AND mp.available = 1 LIMIT 5`,
      catId,
    );
    for (const m of mentors) notify(db, m.user_id, `New question in your area: "${b.title}"`, `/questions/${id}`);
    res.status(201).json({ id, routedTo: mentors.length });
  });

  r.post('/:id/answers', answerLimiter, (req, res) => {
    const q = req.db.get('SELECT * FROM questions WHERE id = ?', idParam(req));
    if (!q || q.status === 'hidden') throw notFound('Question not found');
    const isAsker = q.asker_id === req.user!.id;
    if (req.user!.role !== 'senior' && !isAsker)
      throw forbidden('Only seniors can answer; the asker can post follow-ups');
    const { body } = validate(z.object({ body: z.string().trim().min(5, 'is too short').max(2000) }), req.body);
    guardContent(body);
    const { id } = req.db.run(
      'INSERT INTO answers (question_id, author_id, body) VALUES (?, ?, ?)',
      q.id,
      req.user!.id,
      body,
    );
    if (!isAsker) {
      req.db.run(`UPDATE questions SET status = 'answered' WHERE id = ? AND status = 'open'`, q.id);
      notify(req.db, q.asker_id, `Your question "${q.title}" received an answer`, `/questions/${q.id}`);
    } else {
      const answerers = req.db.all<{ author_id: number }>(
        'SELECT DISTINCT author_id FROM answers WHERE question_id = ? AND author_id <> ?',
        q.id,
        q.asker_id,
      );
      for (const a of answerers) notify(req.db, a.author_id, `Follow-up on "${q.title}"`, `/questions/${q.id}`);
    }
    res.status(201).json({ id });
  });

  return r;
}

// ------------------------------------------------------------------- reports

const reportSchema = z.object({
  targetType: z.enum(['user', 'question', 'answer', 'opportunity', 'feedback', 'knowledge']),
  targetId: z.coerce.number().int().positive(),
  reason: z.string().trim().min(5, 'please explain briefly').max(500),
});
const TARGET_TABLE = {
  user: 'users',
  question: 'questions',
  answer: 'answers',
  opportunity: 'opportunities',
  feedback: 'feedback',
  knowledge: 'knowledge_entries',
} as const;

export function reportRoutes() {
  const r = Router();
  r.use(requireAuth);
  r.post('/', rateLimit({ windowMs: 60 * 60_000, max: 10, key: (req) => `rep:${req.user?.id}` }), (req, res) => {
    const b = validate(reportSchema, req.body);
    if (!req.db.get(`SELECT 1 FROM ${TARGET_TABLE[b.targetType]} WHERE id = ?`, b.targetId))
      throw notFound('Reported item not found');
    if (b.targetType === 'user' && b.targetId === req.user!.id) throw badRequest('You cannot report yourself');
    const { changes } = req.db.run(
      'INSERT OR IGNORE INTO reports (reporter_id, target_type, target_id, reason) VALUES (?, ?, ?, ?)',
      req.user!.id,
      b.targetType,
      b.targetId,
      b.reason,
    );
    if (!changes) throw conflict('You already reported this');
    res.status(201).json({ ok: true });
  });
  return r;
}

// ------------------------------------------------------------- opportunities

export const OPPORTUNITY_TYPES = [
  'internship',
  'hackathon',
  'hackathon-team',
  'project',
  'open-source',
  'community',
  'learning-group',
  'workshop',
  'internship-prep',
  'research',
] as const;

const opportunitySchema = z.object({
  type: z.enum(OPPORTUNITY_TYPES),
  title: z.string().trim().min(5).max(120),
  description: z.string().trim().min(20, 'should be at least 20 characters').max(2000),
  skills: z.array(z.string().max(40)).max(10).default([]),
  positions: z.coerce.number().int().min(1).max(50),
  branchPref: z.enum(BRANCHES).nullable().default(null),
  minYear: z.coerce.number().int().min(1).max(4).nullable().default(null),
  deadline: z.string().refine(isValidDate, 'must be a valid date'),
});

function presentOpportunity(o: Row) {
  return {
    id: o.id,
    type: o.type,
    title: o.title,
    description: o.description,
    skills: parseJson<string[]>(o.skills, []),
    positions: o.positions,
    accepted: o.accepted ?? 0,
    applicants: o.applicants ?? 0,
    branchPref: o.branch_pref,
    minYear: o.min_year,
    deadline: o.deadline,
    status: o.status,
    verified: !!o.verified,
    createdAt: o.created_at,
    owner: { id: o.owner_id, name: o.owner_name },
  };
}

/** One grouped pass over applications instead of two correlated subqueries per row */
const OPP_SELECT = `SELECT o.*, u.name AS owner_name, COALESCE(ap.accepted, 0) AS accepted, COALESCE(ap.applicants, 0) AS applicants
  FROM opportunities o
  JOIN users u ON u.id = o.owner_id
  LEFT JOIN (SELECT opportunity_id, SUM(status = 'accepted') AS accepted, SUM(status <> 'withdrawn') AS applicants
             FROM applications GROUP BY opportunity_id) ap ON ap.opportunity_id = o.id`;

export function opportunityRoutes() {
  const r = Router();
  r.use(requireAuth);

  /** Lists open opportunities; for juniors each one carries a personalised match score */
  r.get('/', (req, res) => {
    const today = campusDate();
    const type = String(req.query.type ?? '');
    const skill = String(req.query.skill ?? '')
      .toLowerCase()
      .trim();
    const rows = req.db.all(
      `${OPP_SELECT} WHERE o.status = 'open' AND o.deadline >= ? ${type ? 'AND o.type = ?' : ''} ORDER BY o.deadline`,
      ...(type ? [today, type] : [today]),
    );
    const myApps = new Map(
      req.db
        .all<{ opportunity_id: number; status: string }>(
          'SELECT opportunity_id, status FROM applications WHERE applicant_id = ?',
          req.user!.id,
        )
        .map((a) => [a.opportunity_id, a.status]),
    );
    const ctx = req.user!.role === 'junior' ? studentContext(req.db, req.user!.id) : null;
    let list = rows.map((o) => {
      const p = presentOpportunity(o);
      const match = ctx
        ? scoreOpportunity(
            {
              id: o.id,
              skills: p.skills,
              branchPref: o.branch_pref,
              minYear: o.min_year,
              deadline: o.deadline,
              positions: o.positions,
              accepted: p.accepted,
            },
            ctx,
          )
        : null;
      return { ...p, match, myApplication: myApps.get(o.id) ?? null, isOwner: o.owner_id === req.user!.id };
    });
    if (skill)
      list = list.filter((o) => o.skills.some((s) => s.includes(skill)) || o.title.toLowerCase().includes(skill));
    if (ctx) list.sort((a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0));
    res.json({ opportunities: list, types: OPPORTUNITY_TYPES });
  });

  r.get('/mine', requireRole('senior', 'admin'), (req, res) => {
    const rows = req.db.all(`${OPP_SELECT} WHERE o.owner_id = ? ORDER BY o.id DESC`, req.user!.id);
    const apps = req.db.all(
      `SELECT a.id, a.opportunity_id, a.message, a.status, a.created_at, u.id AS user_id, u.name, u.branch, u.year
                             FROM applications a JOIN users u ON u.id = a.applicant_id
                             JOIN opportunities o ON o.id = a.opportunity_id WHERE o.owner_id = ? AND a.status <> 'withdrawn' ORDER BY a.id`,
      req.user!.id,
    );
    const skillsByUser = new Map<number, string[]>();
    for (const row of req.db.all<{ user_id: number; name: string }>(
      `SELECT us.user_id, s.name FROM user_skills us JOIN skills s ON s.id = us.skill_id
                                  WHERE us.user_id IN (SELECT a.applicant_id FROM applications a JOIN opportunities o ON o.id = a.opportunity_id WHERE o.owner_id = ?)`,
      req.user!.id,
    )) {
      skillsByUser.set(row.user_id, [...(skillsByUser.get(row.user_id) ?? []), row.name]);
    }
    res.json({
      opportunities: rows.map((o) => {
        const p = presentOpportunity(o);
        return {
          ...p,
          applications: apps
            .filter((a) => a.opportunity_id === o.id)
            .map((a) => {
              const skills = skillsByUser.get(a.user_id) ?? [];
              return {
                id: a.id,
                message: a.message,
                status: a.status,
                createdAt: a.created_at,
                applicant: { id: a.user_id, name: a.name, branch: a.branch, year: a.year, skills },
                skillMatch: p.skills.length
                  ? Math.round((100 * p.skills.filter((s) => skills.includes(s)).length) / p.skills.length)
                  : null,
              };
            })
            .sort((x, y) => (y.skillMatch ?? 0) - (x.skillMatch ?? 0)),
        };
      }),
    });
  });

  r.get('/applications/mine', (req, res) => {
    const rows = req.db.all(
      `SELECT a.id, a.status, a.message, a.created_at, o.id AS opp_id, o.title, o.type, o.deadline, u.name AS owner_name
                             FROM applications a JOIN opportunities o ON o.id = a.opportunity_id JOIN users u ON u.id = o.owner_id
                             WHERE a.applicant_id = ? ORDER BY a.id DESC`,
      req.user!.id,
    );
    res.json({ applications: rows });
  });

  r.post(
    '/',
    requireRole('senior', 'admin'),
    rateLimit({ windowMs: 60 * 60_000, max: 10, key: (req) => `opp:${req.user?.id}` }),
    (req, res) => {
      const b = validate(opportunitySchema, req.body);
      guardContent(b.title, b.description);
      if (b.deadline < campusDate()) throw badRequest('deadline: must be today or later');
      const id = req.db.tx(() => {
        const { id } = req.db.run(
          `INSERT INTO opportunities (owner_id, type, title, description, skills, positions, branch_pref, min_year, deadline)
                                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          req.user!.id,
          b.type,
          b.title,
          b.description,
          JSON.stringify(normalizeSkills(b.skills)),
          b.positions,
          b.branchPref,
          b.minYear,
          b.deadline,
        );
        tagEntitySkills(req.db, 'opportunity', id, b.skills, `${b.title} ${b.description}`);
        return id;
      });
      res.status(201).json({ id });
    },
  );

  r.post('/:id/status', requireRole('senior', 'admin'), (req, res) => {
    const o = req.db.get('SELECT * FROM opportunities WHERE id = ?', idParam(req));
    if (!o) throw notFound('Opportunity not found');
    if (o.owner_id !== req.user!.id) throw forbidden('Only the owner can manage this opportunity');
    const { status } = validate(z.object({ status: z.enum(['open', 'closed']) }), req.body);
    req.db.run('UPDATE opportunities SET status = ? WHERE id = ?', status, o.id);
    res.json({ ok: true });
  });

  r.post('/:id/apply', requireRole('junior'), (req, res) => {
    const o = req.db.get(`${OPP_SELECT} WHERE o.id = ?`, idParam(req));
    if (!o || o.status === 'hidden') throw notFound('Opportunity not found');
    if (o.status !== 'open' || o.deadline < campusDate())
      throw badRequest('Applications for this opportunity are closed');
    if (o.accepted >= o.positions) throw badRequest('All positions have been filled');
    const { message } = validate(
      z.object({ message: z.string().trim().min(10, 'tell the owner briefly why you are interested').max(800) }),
      req.body,
    );
    guardContent(message);
    const existing = req.db.get(
      'SELECT id, status FROM applications WHERE opportunity_id = ? AND applicant_id = ?',
      o.id,
      req.user!.id,
    );
    if (existing && existing.status !== 'withdrawn') throw conflict('You have already applied');
    if (existing)
      req.db.run(`UPDATE applications SET status = 'pending', message = ? WHERE id = ?`, message, existing.id);
    else
      req.db.run(
        'INSERT INTO applications (opportunity_id, applicant_id, message) VALUES (?, ?, ?)',
        o.id,
        req.user!.id,
        message,
      );
    notify(req.db, o.owner_id, `${req.user!.name} applied to "${o.title}"`, '/opportunities/manage');
    res.status(201).json({ ok: true });
  });

  r.post('/applications/:id/decide', requireRole('senior', 'admin'), (req, res) => {
    const a = req.db.get(
      `SELECT a.*, o.owner_id, o.title, o.positions FROM applications a JOIN opportunities o ON o.id = a.opportunity_id WHERE a.id = ?`,
      idParam(req),
    );
    if (!a) throw notFound('Application not found');
    if (a.owner_id !== req.user!.id) throw forbidden('Only the opportunity owner can review applications');
    if (a.status !== 'pending') throw badRequest(`Application is already ${a.status}`);
    const { status } = validate(z.object({ status: z.enum(['accepted', 'rejected']) }), req.body);
    req.db.tx(() => {
      if (status === 'accepted') {
        const accepted = req.db.get(
          `SELECT COUNT(*) AS n FROM applications WHERE opportunity_id = ? AND status = 'accepted'`,
          a.opportunity_id,
        )!.n;
        if (accepted >= a.positions) throw badRequest('All positions are already filled');
        if (accepted + 1 >= a.positions)
          req.db.run(`UPDATE opportunities SET status = 'closed' WHERE id = ?`, a.opportunity_id);
      }
      req.db.run('UPDATE applications SET status = ? WHERE id = ?', status, a.id);
    });
    notify(req.db, a.applicant_id, `Your application to "${a.title}" was ${status}`, '/opportunities');
    res.json({ ok: true });
  });

  r.post('/applications/:id/withdraw', requireRole('junior'), (req, res) => {
    const { changes } = req.db.run(
      `UPDATE applications SET status = 'withdrawn' WHERE id = ? AND applicant_id = ? AND status = 'pending'`,
      idParam(req),
      req.user!.id,
    );
    if (!changes) throw badRequest('Only your own pending applications can be withdrawn');
    res.json({ ok: true });
  });

  return r;
}
