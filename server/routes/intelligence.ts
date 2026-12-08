import { Router } from 'express';
import { z } from 'zod';
import { parseJson, type DB, type Row } from '../db.ts';
import { GOAL_PATHS, PROJECT_IDEAS } from '../services/knowledge.ts';
import { analyzeSkillGap, findGoal, scoreOpportunity } from '../services/insights.ts';
import { rankMentors } from '../services/matching.ts';
import { normalizeSkills, parseRequirement } from '../services/parser.ts';
import { buildGraph, seniorsForSkills } from '../services/graph.ts';
import { campusDate } from '../services/time.ts';
import { badRequest, categorySlug, forbidden, idParam, notFound, rateLimit, requireAuth, requireRole, validate } from '../http.ts';
import { categoryId, entitySkills, loadMentorCandidates, logAdmin, notify, setUserSkills, studentContext, tagEntitySkills } from '../repo.ts';
import { containsAbuse } from './community.ts';

// ------------------------------------------------------- Knowledge memory

export const KNOWLEDGE_TYPES = ['internship-experience', 'interview-tips', 'hackathon-learning', 'project-doc', 'resource', 'placement-experience'] as const;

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

interface KnowledgeRow extends Row { id: number; title: string; body: string; organization: string; verified: number; helpful: number }

function loadKnowledge(db: DB, viewerId: number) {
  const rows = db.all<KnowledgeRow>(`SELECT k.*, u.name AS author_name, u.role AS author_role, c.name AS category_name, c.slug AS category_slug,
      (SELECT COUNT(*) FROM knowledge_helpful h WHERE h.entry_id = k.id) AS helpful,
      EXISTS (SELECT 1 FROM knowledge_helpful h WHERE h.entry_id = k.id AND h.user_id = ?) AS my_helpful
    FROM knowledge_entries k JOIN users u ON u.id = k.author_id LEFT JOIN categories c ON c.id = k.category_id
    WHERE k.status = 'published'`, viewerId);
  const skills = entitySkills(db, 'knowledge');
  return rows.map((k) => ({
    id: k.id, type: k.type, title: k.title, body: k.body, organization: k.organization, batchYear: k.batch_year, url: k.url,
    category: k.category_slug ? { slug: k.category_slug, name: k.category_name } : null, verified: !!k.verified,
    helpful: k.helpful, myHelpful: !!k.my_helpful, isMine: k.author_id === viewerId, createdAt: k.created_at,
    author: { id: k.author_id, name: k.author_name, role: k.author_role }, skills: skills.get(k.id) ?? [],
  }));
}
type Knowledge = ReturnType<typeof loadKnowledge>[number];

/** Transparent relevance ranking for knowledge search; returns reasons for every hit */
export function searchKnowledge(entries: Knowledge[], q: string, filterSkills: string[] = []) {
  const query = q.toLowerCase().trim();
  const tokens = query.split(/[^a-z0-9+#.]+/).filter((t) => t.length > 1);
  const qSkills = normalizeSkills([...parseRequirement(query).skills, ...filterSkills]);
  return entries.map((e) => {
    let score = 0;
    const reasons: string[] = [];
    const skillHits = e.skills.filter((s) => qSkills.includes(s));
    if (skillHits.length) { score += 5 * skillHits.length; reasons.push(`Covers ${skillHits.join(', ')}`); }
    const title = e.title.toLowerCase(), org = e.organization.toLowerCase(), body = e.body.toLowerCase();
    const titleHits = tokens.filter((t) => title.includes(t));
    if (titleHits.length) { score += 3 * titleHits.length; reasons.push(`Title mentions "${titleHits.join('", "')}"`); }
    const orgHits = tokens.filter((t) => org.includes(t));
    if (orgHits.length) { score += 2 * orgHits.length; reasons.push(`From ${e.organization}`); }
    const bodyHits = tokens.filter((t) => body.includes(t) && !titleHits.includes(t));
    if (bodyHits.length) { score += bodyHits.length; reasons.push(`Discusses "${bodyHits.slice(0, 3).join('", "')}"`); }
    const relevant = score > 0 || (!query && !qSkills.length);
    if (e.verified) { score += 2; reasons.push('Verified by campus admin'); }
    if (e.helpful) { score += Math.min(e.helpful, 5) * 0.5; reasons.push(`${e.helpful} student(s) found this helpful`); }
    return { ...e, relevance: Math.round(score * 10) / 10, reasons, relevant };
  }).filter((e) => e.relevant).sort((a, b) => b.relevance - a.relevance || b.id - a.id);
}

// ------------------------------------------------------------- Navigator

function rankOpportunitiesFor(db: DB, ctx: ReturnType<typeof studentContext>, focusSkills: string[], userId: number) {
  const oSkills = entitySkills(db, 'opportunity');
  const rows = db.all(`SELECT o.*, u.name AS owner_name,
      (SELECT COUNT(*) FROM applications a WHERE a.opportunity_id = o.id AND a.status = 'accepted') AS accepted,
      (SELECT status FROM applications a WHERE a.opportunity_id = o.id AND a.applicant_id = ?) AS my_application
    FROM opportunities o JOIN users u ON u.id = o.owner_id WHERE o.status = 'open' AND o.deadline >= ?`, userId, campusDate());
  return rows.map((o) => {
    const skills = normalizeSkills([...parseJson<string[]>(o.skills, []), ...(oSkills.get(o.id) ?? [])]);
    const m = scoreOpportunity({ id: o.id, skills, branchPref: o.branch_pref, minYear: o.min_year, deadline: o.deadline, positions: o.positions, accepted: o.accepted }, ctx);
    const teaches = skills.filter((s) => focusSkills.includes(s));
    const reasons = [...m.reasons];
    if (teaches.length) reasons.unshift(`Practises your gap skill(s): ${teaches.join(', ')}`);
    if (ctx.interests.some((i) => o.type.includes(i.replace(/s$/, '')))) reasons.push(`Matches your interest in ${o.type.replace('-', ' ')}`);
    return {
      id: o.id, title: o.title, type: o.type, deadline: o.deadline, owner: o.owner_name, verified: !!o.verified, skills,
      myApplication: o.my_application, score: Math.min(100, m.score + (m.eligible ? 12 * teaches.length : 0)), // goal relevance: +12 per gap skill practised
      eligible: m.eligible, reasons, missingRequirements: m.missingRequirements, teaches,
    };
  // Goal-driven order: eligible first, then the most gap skills practised, then overall fit
  }).sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.teaches.length - a.teaches.length || b.score - a.score);
}

/**
 * Cross-engine Goal-to-Achievement Navigator: skill gap → roadmap → resources from
 * Campus Memory → seniors via the knowledge graph → projects → opportunities.
 */
export function navigate(db: DB, userId: number, goalText: string) {
  const goal = findGoal(goalText);
  if (!goal) return null;
  const ctx = studentContext(db, userId);
  const gap = analyzeSkillGap(ctx.skills, goal);
  const graph = buildGraph(db, userId);
  const knowledge = loadKnowledge(db, userId);

  const gapReqs = goal.requirements.filter((r) => !r.anyOf.some((s) => ctx.skills.includes(s)));
  const focusSkills = [...new Set(gapReqs.flatMap((r) => r.anyOf))];

  const steps = gapReqs.map((req, i) => {
    const partial = gap.partial.find((p) => p.skill === req.anyOf.join(' / '));
    const resources = searchKnowledge(knowledge, '', req.anyOf).filter((k) => k.skills.some((s) => req.anyOf.includes(s))).slice(0, 2)
      .map((k) => ({ id: k.id, title: k.title, type: k.type, verified: k.verified, author: k.author.name, why: k.reasons.join(' · ') }));
    const seniors = seniorsForSkills(graph, req.anyOf, userId).slice(0, 2)
      .map((p) => ({ id: Number(p.node.id.split(':')[1]), name: p.node.label, verified: !!p.node.verified, why: p.evidence.slice(0, 2).join('; ') }));
    return {
      order: i + 1, skill: req.anyOf.join(' / '), anyOf: req.anyOf, why: req.why,
      status: partial ? 'strengthen' : 'learn',
      note: partial ? `You already know ${partial.via}, which is related` : null,
      resources, seniors,
    };
  });

  const known = new Set(ctx.skills);
  const projects = PROJECT_IDEAS.map((p) => {
    const practises = p.skills.filter((s) => focusSkills.includes(s));
    const buildsOn = p.skills.filter((s) => known.has(s));
    return { ...p, practises, buildsOn, score: practises.length * 2 + buildsOn.length };
  }).filter((p) => p.practises.length > 0).sort((a, b) => b.score - a.score).slice(0, 3)
    .map((p) => ({ title: p.title, outcome: p.outcome, skills: p.skills,
      why: `Practises ${p.practises.join(', ')}${p.buildsOn.length ? `; builds on your ${p.buildsOn.join(', ')}` : ''}` }));

  // Real senior projects that used the goal's skills (examples to learn from)
  const goalSkills = new Set(goal.requirements.flatMap((r) => r.anyOf));
  const seniorExamples = [...graph.nodes.values()]
    .filter((n) => n.type === 'experience' && n.sub === 'project')
    .map((n) => ({ n, used: graph.neighbors(n.id).filter((e) => e.label === 'uses').map((e) => graph.nodes.get(e.to)!.label).filter((s) => goalSkills.has(s)),
      owner: graph.neighbors(n.id).map((e) => graph.nodes.get(e.to)!).find((x) => x.type === 'person') }))
    .filter((x) => x.used.length && x.owner)
    .sort((a, b) => b.used.length - a.used.length || Number(b.n.verified) - Number(a.n.verified)).slice(0, 3)
    .map((x) => ({ title: x.n.label, ownerId: Number(x.owner!.id.split(':')[1]), owner: x.owner!.label, verified: !!x.n.verified, why: `Used ${x.used.join(', ')}` }));

  const candidates = loadMentorCandidates(db).filter((m) => m.id !== userId);
  const mentors = rankMentors(candidates, { skills: focusSkills.length ? focusSkills : [...goalSkills], categories: [goal.category], branch: ctx.branch, year: ctx.year }, 30)
    .results.slice(0, 4).map((r) => {
      const c = candidates.find((m) => m.id === r.mentorId)!;
      return { id: c.id, name: c.name, headline: c.headline, verified: c.verified, score: r.score, reasons: r.reasons.slice(0, 3) };
    });

  const opportunities = rankOpportunitiesFor(db, ctx, focusSkills, userId).slice(0, 4);
  const memory = searchKnowledge(knowledge, goal.label.toLowerCase(), [...goalSkills]).slice(0, 4)
    .map((k) => ({ id: k.id, title: k.title, type: k.type, verified: k.verified, author: k.author.name, batchYear: k.batchYear, why: k.reasons.join(' · ') }));

  return {
    goal: gap.goal, coverage: gap.coverage, have: gap.have, partial: gap.partial, missing: gap.missing,
    milestones: goal.milestones, steps, projects, seniorExamples, mentors, opportunities, memory,
    profile: { skills: ctx.skills, branch: ctx.branch, year: ctx.year },
  };
}

// ------------------------------------------------------------------ Routes

export function intelligenceRoutes() {
  const r = Router();
  r.use(requireAuth);

  // ---- Knowledge graph
  r.get('/graph/search', (req, res) => {
    const q = String(req.query.q ?? '').toLowerCase().trim().slice(0, 60);
    const g = buildGraph(req.db, req.user!.id);
    const nodes = [...g.nodes.values()]
      .filter((n) => !q || n.label.toLowerCase().includes(q))
      .map((n) => ({ ...n, connections: g.degree(n.id) }))
      .sort((a, b) => Number(b.label.toLowerCase() === q) - Number(a.label.toLowerCase() === q) || b.connections - a.connections)
      .slice(0, 30);
    const counts = [...g.nodes.values()].reduce<Record<string, number>>((acc, n) => ({ ...acc, [n.type]: (acc[n.type] ?? 0) + 1 }), {});
    const edgeCount = [...g.adj.values()].reduce((s, a) => s + a.length, 0) / 2;
    res.json({ nodes, counts, edgeCount });
  });

  r.get('/graph/explore', (req, res) => {
    const node = String(req.query.node ?? '');
    if (!/^(person|skill|experience|knowledge|opportunity):.{1,60}$/.test(node)) throw badRequest('Invalid node id');
    const out = buildGraph(req.db, req.user!.id).explore(node, 2, 10);
    if (!out) throw notFound('That node is not in the campus graph');
    res.json(out);
  });

  // ---- Navigator (cross-engine)
  r.post('/navigator', (req, res) => {
    const b = validate(z.object({ goal: z.string().trim().min(2, 'enter a goal').max(200), save: z.boolean().default(true) }), req.body);
    const result = navigate(req.db, req.user!.id, b.goal);
    if (!result) return res.json({ result: null, goals: GOAL_PATHS.map((g) => ({ id: g.id, label: g.label })) });
    if (b.save && req.user!.role === 'junior') req.db.run('UPDATE users SET goal = ? WHERE id = ?', result.goal.label, req.user!.id);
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
    const goal = ctx.goal ? findGoal(ctx.goal) : null;
    const focus = goal ? goal.requirements.filter((q) => !q.anyOf.some((s) => ctx.skills.includes(s))).flatMap((q) => q.anyOf) : [];
    res.json({ goal: goal?.label ?? null, opportunities: rankOpportunitiesFor(req.db, ctx, focus, req.user!.id).slice(0, 5) });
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
    const related = (g.explore(`knowledge:${id}`, 2, 5)?.related ?? []).filter((n) => n.type !== 'skill' && n.depth === 2).slice(0, 6);
    res.json({ entry, related });
  });

  r.post('/knowledge', requireRole('senior', 'admin'), rateLimit({ windowMs: 60 * 60_000, max: 10, key: (rq) => `k:${rq.user?.id}` }), (req, res) => {
    const b = validate(knowledgeSchema, req.body);
    if (containsAbuse(`${b.title} ${b.body}`)) throw badRequest('Please keep the language respectful');
    const db = req.db;
    const id = db.tx(() => {
      const { id } = db.run(`INSERT INTO knowledge_entries (author_id, type, title, body, organization, batch_year, url, category_id)
                             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, req.user!.id, b.type, b.title, b.body, b.organization, b.batchYear, b.url,
        b.category ? categoryId(db, b.category) : null);
      tagEntitySkills(db, 'knowledge', id, b.skills, `${b.title} ${b.body}`);
      return id;
    });
    res.status(201).json({ id });
  });

  r.post('/knowledge/:id/helpful', (req, res) => {
    const id = idParam(req);
    const e = req.db.get('SELECT author_id FROM knowledge_entries WHERE id = ? AND status = ?', id, 'published');
    if (!e) throw notFound('Entry not found');
    if (e.author_id === req.user!.id) throw forbidden('You cannot upvote your own entry');
    const { changes } = req.db.run('DELETE FROM knowledge_helpful WHERE user_id = ? AND entry_id = ?', req.user!.id, id);
    if (!changes) req.db.run('INSERT INTO knowledge_helpful (user_id, entry_id) VALUES (?, ?)', req.user!.id, id);
    res.json({ helpful: !changes });
  });

  // ---- Admin verification queue
  r.get('/admin/verification', requireRole('admin'), (req, res) => {
    res.json({
      knowledge: req.db.all(`SELECT k.id, k.title, k.type, k.verified, k.organization, u.name AS author FROM knowledge_entries k JOIN users u ON u.id = k.author_id
                             WHERE k.status = 'published' ORDER BY k.verified, k.id DESC`),
      opportunities: req.db.all(`SELECT o.id, o.title, o.type, o.verified, u.name AS owner FROM opportunities o JOIN users u ON u.id = o.owner_id
                                 WHERE o.status <> 'hidden' ORDER BY o.verified, o.id DESC`),
    });
  });

  r.post('/admin/verify', requireRole('admin'), (req, res) => {
    const b = validate(z.object({ kind: z.enum(['knowledge', 'opportunity']), id: z.coerce.number().int().positive(), verified: z.boolean() }), req.body);
    const table = b.kind === 'knowledge' ? 'knowledge_entries' : 'opportunities';
    const owner = b.kind === 'knowledge' ? 'author_id' : 'owner_id';
    const row = req.db.get(`SELECT ${owner} AS uid, title FROM ${table} WHERE id = ?`, b.id);
    if (!row) throw notFound('Item not found');
    req.db.run(`UPDATE ${table} SET verified = ? WHERE id = ?`, b.verified ? 1 : 0, b.id);
    logAdmin(req.db, req.user!.id, `${b.kind}_${b.verified ? 'verified' : 'unverified'}`, b.kind, b.id);
    if (b.verified) notify(req.db, row.uid, `"${row.title}" was verified by the campus administrator`, b.kind === 'knowledge' ? `/memory?entry=${b.id}` : '/opportunities');
    res.json({ ok: true });
  });

  return r;
}

