/** Community Q&A and moderation reports, plus the shared abuse filter */
import { Router } from 'express';
import { z } from 'zod';
import type { Row } from '../db.ts';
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
import { categoryId, notify } from '../repo.ts';

// Basic abuse filter; real deployments would plug in a moderation service
const BLOCKED_TERMS = ['idiot', 'stupid', 'fuck', 'shit', 'bitch', 'bastard', 'chutiya', 'madarchod', 'bhenchod'];
export function containsAbuse(text: string): boolean {
  const t = text.toLowerCase();
  return BLOCKED_TERMS.some((w) => new RegExp(`\\b${w}`).test(t));
}
const looksLikeSpam = (text: string) => /(https?:\/\/\S+.*){3,}/i.test(text) || /(.)\1{9,}/.test(text);

export function guardContent(...texts: string[]) {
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
