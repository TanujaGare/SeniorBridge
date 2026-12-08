import { Router } from 'express';
import { z } from 'zod';
import { GOAL_PATHS } from '../services/knowledge.ts';
import { normalizeSkills } from '../services/parser.ts';
import { buildGraph } from '../services/graph.ts';
import { KNOWLEDGE_TYPES, loadKnowledge, searchKnowledge } from '../services/memory.ts';
import { goalFocus, navigate, rankOpportunitiesFor } from '../services/navigator.ts';
import {
  badRequest,
  categorySlug,
  forbidden,
  idParam,
  notFound,
  rateLimit,
  requireAuth,
  requireRole,
  validate,
} from '../http.ts';
import { categoryId, logAdmin, notify, setUserSkills, studentContext, tagEntitySkills } from '../repo.ts';
import { containsAbuse } from './community.ts';

/**
 * HTTP layer for the Campus Intelligence engines. Business logic lives in
 * services/graph.ts, services/navigator.ts and services/memory.ts.
 */

const knowledgeSchema = z.object({
  type: z.enum(KNOWLEDGE_TYPES),
  title: z.string().trim().min(8, 'should be at least 8 characters').max(150),
  body: z.string().trim().min(40, 'share at least a few sentences (40+ characters)').max(5000),
  organization: z.string().trim().max(80).default(''),
  batchYear: z.coerce.number().int().min(2000).max(2100).nullable().default(null),
  url: z.string().trim().max(300).url('must be a valid URL').or(z.literal('')).default(''),
  category: categorySlug.nullable().default(null),
  skills: z.array(z.string().max(40)).max(12).default([]),
});

const GRAPH_NODE_ID = /^(person|skill|experience|knowledge|opportunity):.{1,60}$/;

// ------------------------------------------------------------------ Routes

export function intelligenceRoutes() {
  const r = Router();
  r.use(requireAuth);

  // ---- Knowledge graph
  r.get('/graph/search', (req, res) => {
    const q = String(req.query.q ?? '')
      .toLowerCase()
      .trim()
      .slice(0, 60);
    const g = buildGraph(req.db, req.user!.id);
    const nodes = [...g.nodes.values()]
      .filter((n) => !q || n.label.toLowerCase().includes(q))
      .map((n) => ({ ...n, connections: g.degree(n.id) }))
      .sort(
        (a, b) =>
          Number(b.label.toLowerCase() === q) - Number(a.label.toLowerCase() === q) || b.connections - a.connections,
      )
      .slice(0, 30);
    const counts = [...g.nodes.values()].reduce<Record<string, number>>(
      (acc, n) => ({ ...acc, [n.type]: (acc[n.type] ?? 0) + 1 }),
      {},
    );
    const edgeCount = [...g.adj.values()].reduce((s, a) => s + a.length, 0) / 2;
    res.json({ nodes, counts, edgeCount });
  });

  r.get('/graph/explore', (req, res) => {
    const node = String(req.query.node ?? '');
    if (!GRAPH_NODE_ID.test(node)) throw badRequest('Invalid node id');
    const out = buildGraph(req.db, req.user!.id).explore(node, 2, 10);
    if (!out) throw notFound('That node is not in the campus graph');
    res.json(out);
  });

  // ---- Navigator (cross-engine)
  r.post('/navigator', (req, res) => {
    const b = validate(
      z.object({ goal: z.string().trim().min(2, 'enter a goal').max(200), save: z.boolean().default(true) }),
      req.body,
    );
    const result = navigate(req.db, req.user!.id, b.goal);
    if (!result) return res.json({ result: null, goals: GOAL_PATHS.map((g) => ({ id: g.id, label: g.label })) });
    if (b.save && req.user!.role === 'junior')
      req.db.run('UPDATE users SET goal = ? WHERE id = ?', result.goal.label, req.user!.id);
    res.json({ result });
  });

  /** "I learned this": adds the skill to the profile so every engine recalculates */
  r.post('/navigator/learned', (req, res) => {
    const { skill } = validate(z.object({ skill: z.string().trim().min(1).max(40) }), req.body);
    const ctx = studentContext(req.db, req.user!.id);
    req.db.tx(() => setUserSkills(req.db, req.user!.id, [...ctx.skills, skill]));
    res.json({ ok: true, skills: normalizeSkills([...ctx.skills, skill]) });
  });

  r.get('/opportunities/recommended', (req, res) => {
    const ctx = studentContext(req.db, req.user!.id);
    const { goal, focus } = goalFocus(ctx);
    res.json({
      goal: goal?.label ?? null,
      opportunities: rankOpportunitiesFor(req.db, ctx, focus, req.user!.id).slice(0, 5),
    });
  });

  // ---- Campus Knowledge Memory
  r.get('/knowledge', (req, res) => {
    const q = String(req.query.q ?? '').slice(0, 100);
    const type = String(req.query.type ?? '');
    const skill = String(req.query.skill ?? '').slice(0, 40);
    const verifiedOnly = req.query.verified === 'true';
    let list = searchKnowledge(loadKnowledge(req.db, req.user!.id), q, skill ? [skill] : []);
    if (skill) list = list.filter((k) => k.skills.includes(normalizeSkills([skill])[0]));
    if (type) list = list.filter((k) => k.type === type);
    if (verifiedOnly) list = list.filter((k) => k.verified);
    res.json({ entries: list.slice(0, 60), types: KNOWLEDGE_TYPES });
  });

  r.get('/knowledge/:id', (req, res) => {
    const id = idParam(req);
    const entry = loadKnowledge(req.db, req.user!.id).find((k) => k.id === id);
    if (!entry) throw notFound('Entry not found');
    // Related through the graph: other entries / experiences sharing skills
    const g = buildGraph(req.db, req.user!.id);
    const related = (g.explore(`knowledge:${id}`, 2, 5)?.related ?? [])
      .filter((n) => n.type !== 'skill' && n.depth === 2)
      .slice(0, 6);
    res.json({ entry, related });
  });

  r.post(
    '/knowledge',
    requireRole('senior', 'admin'),
    rateLimit({ windowMs: 60 * 60_000, max: 10, key: (rq) => `k:${rq.user?.id}` }),
    (req, res) => {
      const b = validate(knowledgeSchema, req.body);
      if (containsAbuse(`${b.title} ${b.body}`)) throw badRequest('Please keep the language respectful');
      const db = req.db;
      const id = db.tx(() => {
        const { id } = db.run(
          `INSERT INTO knowledge_entries (author_id, type, title, body, organization, batch_year, url, category_id)
                             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          req.user!.id,
          b.type,
          b.title,
          b.body,
          b.organization,
          b.batchYear,
          b.url,
          b.category ? categoryId(db, b.category) : null,
        );
        tagEntitySkills(db, 'knowledge', id, b.skills, `${b.title} ${b.body}`);
        return id;
      });
      res.status(201).json({ id });
    },
  );

  r.post('/knowledge/:id/helpful', (req, res) => {
    const id = idParam(req);
    const e = req.db.get('SELECT author_id FROM knowledge_entries WHERE id = ? AND status = ?', id, 'published');
    if (!e) throw notFound('Entry not found');
    if (e.author_id === req.user!.id) throw forbidden('You cannot upvote your own entry');
    const { changes } = req.db.run(
      'DELETE FROM knowledge_helpful WHERE user_id = ? AND entry_id = ?',
      req.user!.id,
      id,
    );
    if (!changes) req.db.run('INSERT INTO knowledge_helpful (user_id, entry_id) VALUES (?, ?)', req.user!.id, id);
    res.json({ helpful: !changes });
  });

  // ---- Admin verification queue
  r.get('/admin/verification', requireRole('admin'), (req, res) => {
    res.json({
      knowledge: req.db
        .all(`SELECT k.id, k.title, k.type, k.verified, k.organization, u.name AS author FROM knowledge_entries k JOIN users u ON u.id = k.author_id
                             WHERE k.status = 'published' ORDER BY k.verified, k.id DESC`),
      opportunities: req.db
        .all(`SELECT o.id, o.title, o.type, o.verified, u.name AS owner FROM opportunities o JOIN users u ON u.id = o.owner_id
                                 WHERE o.status <> 'hidden' ORDER BY o.verified, o.id DESC`),
    });
  });

  r.post('/admin/verify', requireRole('admin'), (req, res) => {
    const b = validate(
      z.object({
        kind: z.enum(['knowledge', 'opportunity']),
        id: z.coerce.number().int().positive(),
        verified: z.boolean(),
      }),
      req.body,
    );
    const table = b.kind === 'knowledge' ? 'knowledge_entries' : 'opportunities';
    const owner = b.kind === 'knowledge' ? 'author_id' : 'owner_id';
    const row = req.db.get(`SELECT ${owner} AS uid, title FROM ${table} WHERE id = ?`, b.id);
    if (!row) throw notFound('Item not found');
    req.db.run(`UPDATE ${table} SET verified = ? WHERE id = ?`, b.verified ? 1 : 0, b.id);
    logAdmin(req.db, req.user!.id, `${b.kind}_${b.verified ? 'verified' : 'unverified'}`, b.kind, b.id);
    if (b.verified)
      notify(
        req.db,
        row.uid,
        `"${row.title}" was verified by the campus administrator`,
        b.kind === 'knowledge' ? `/memory?entry=${b.id}` : '/opportunities',
      );
    res.json({ ok: true });
  });

  return r;
}
