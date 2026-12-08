/** Opportunities hub: posting, skill-fit ranking, applications and decisions */
import { Router } from 'express';
import { z } from 'zod';
import { parseJson, type Row } from '../db.ts';
import { BRANCHES } from '../services/knowledge.ts';
import { scoreOpportunity } from '../services/insights.ts';
import { normalizeSkills } from '../services/parser.ts';
import { campusDate, isValidDate } from '../services/time.ts';
import {
  badRequest,
  conflict,
  forbidden,
  idParam,
  notFound,
  rateLimit,
  requireAuth,
  requireRole,
  validate,
} from '../http.ts';
import { notify, studentContext, tagEntitySkills } from '../repo.ts';
import { guardContent } from './community.ts';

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
