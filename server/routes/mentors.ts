import { Router } from 'express';
import { z } from 'zod';
import { parseJson, type DB } from '../db.ts';
import { BRANCHES, CATEGORIES, COMM_METHODS, GOAL_PATHS } from '../services/knowledge.ts';
import { rankMentors, MATCH_WEIGHTS, MIN_MATCH_SCORE, type MatchQuery } from '../services/matching.ts';
import { normalizeSkills, parseRequirement } from '../services/parser.ts';
import { analyzeSkillGap, findGoal } from '../services/insights.ts';
import { mentorSummary } from './shared.ts';
import { badRequest, idParam, notFound, requireAuth, validate, categorySlug } from '../http.ts';
import { loadMentorCandidates, studentContext } from '../repo.ts';
import { addDays, campusDate, toInstant, weekdayOf } from '../services/time.ts';

const matchSchema = z.object({
  text: z.string().trim().max(1000).default(''),
  skills: z.array(z.string().max(40)).max(15).default([]),
  categories: z.array(categorySlug).max(5).default([]),
  branch: z.enum(BRANCHES).nullable().optional(),
  year: z.coerce.number().int().min(1).max(5).nullable().optional(),
  commMethod: z.enum(COMM_METHODS).nullable().optional(),
  useProfile: z.boolean().default(true),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

/** Concrete bookable openings for the next `days` days, excluding already-booked instants */
export function upcomingOpenings(db: DB, mentorId: number, days = 14, now = new Date()) {
  const slots = db.all(
    'SELECT id, day_of_week, start_time, duration_min FROM availability_slots WHERE mentor_id = ? ORDER BY start_time',
    mentorId,
  );
  const booked = new Set(
    db
      .all<{ starts_at: string }>(
        `SELECT starts_at FROM sessions WHERE mentor_id = ? AND status = 'scheduled' AND starts_at > ?`,
        mentorId,
        now.toISOString(),
      )
      .map((r) => r.starts_at),
  );
  const today = campusDate(now);
  const out: {
    slotId: number;
    date: string;
    startTime: string;
    durationMin: number;
    startsAt: string;
    booked: boolean;
  }[] = [];
  for (let i = 0; i <= days; i++) {
    const date = addDays(today, i);
    const dow = weekdayOf(date);
    for (const s of slots) {
      if (s.day_of_week !== dow) continue;
      const startsAt = toInstant(date, s.start_time);
      if (startsAt.getTime() - now.getTime() < 60 * 60_000) continue; // need at least 1h notice
      out.push({
        slotId: s.id,
        date,
        startTime: s.start_time,
        durationMin: s.duration_min,
        startsAt: startsAt.toISOString(),
        booked: booked.has(startsAt.toISOString()),
      });
    }
  }
  return out;
}

export function mentorRoutes() {
  const r = Router();
  r.use(requireAuth);

  /** Intelligent matching: parse free text + structured filters + junior profile, then rank */
  r.post('/match', (req, res) => {
    const b = validate(matchSchema, req.body);
    const parsed = parseRequirement(b.text);
    const profile = req.user!.role === 'junior' ? studentContext(req.db, req.user!.id) : null;

    const query: MatchQuery = {
      skills: normalizeSkills([...b.skills, ...parsed.skills]),
      categories: [...new Set([...b.categories, ...parsed.categories])],
      branch: b.branch ?? parsed.branch ?? (b.useProfile ? profile?.branch : null) ?? null,
      year: b.year ?? parsed.year ?? (b.useProfile ? profile?.year : null) ?? null,
      commMethod: b.commMethod ?? parsed.commMethod ?? null,
    };
    if (!query.skills.length && !query.categories.length) {
      throw badRequest('Describe what you need help with (a skill, topic or goal) so we can find mentors');
    }

    const candidates = loadMentorCandidates(req.db).filter((m) => m.id !== req.user!.id);
    const { results, excluded } = rankMentors(candidates, query);
    const byId = new Map(candidates.map((c) => [c.id, c]));
    const top = results.slice(0, b.limit).map((m) => {
      const c = byId.get(m.mentorId)!;
      return {
        ...m,
        mentor: {
          id: c.id,
          name: c.name,
          branch: c.branch,
          year: c.year,
          headline: c.headline,
          verified: c.verified,
          skills: c.skills,
          categories: c.categories,
          commMethods: c.commMethods,
        },
      };
    });

    // Helpful alternatives when nothing matched
    let suggestions: string[] = [];
    if (!top.length) {
      const cats = new Set(candidates.filter((c) => c.active && c.available).flatMap((c) => c.categories));
      suggestions = CATEGORIES.filter((c) => cats.has(c.slug) && !query.categories.includes(c.slug))
        .slice(0, 4)
        .map((c) => c.name);
    }

    // Skill-gap hint when a goal was detected
    const goal = parsed.goalIds.length
      ? GOAL_PATHS.find((g) => g.id === parsed.goalIds[0])
      : profile?.goal
        ? findGoal(profile.goal)
        : null;
    const skillGap = goal && profile ? analyzeSkillGap(profile.skills, goal) : null;

    res.json({
      query,
      parsed,
      weights: MATCH_WEIGHTS,
      minScore: MIN_MATCH_SCORE,
      results: top,
      excludedCount: excluded.length,
      excludedReasons: excluded.reduce<Record<string, number>>(
        (acc, e) => ({ ...acc, [e.reason]: (acc[e.reason] ?? 0) + 1 }),
        {},
      ),
      suggestions,
      skillGap,
    });
  });

  /** Public mentor directory (browse without the matching engine) */
  r.get('/', (req, res) => {
    const q = String(req.query.q ?? '')
      .toLowerCase()
      .slice(0, 60);
    const category = String(req.query.category ?? '');
    const stats = new Map(
      req.db
        .all(
          `SELECT u.id, (SELECT AVG(overall) FROM feedback f WHERE f.mentor_id = u.id) AS avg,
        (SELECT COUNT(*) FROM sessions s WHERE s.mentor_id = u.id AND s.status = 'completed') AS done
        FROM users u WHERE u.role = 'senior'`,
        )
        .map((row) => [row.id as number, row]),
    );
    const list = loadMentorCandidates(req.db)
      .filter((m) => m.active && (!category || m.categories.includes(category)))
      .filter(
        (m) =>
          !q ||
          m.name.toLowerCase().includes(q) ||
          m.skills.some((s) => s.includes(q)) ||
          m.headline.toLowerCase().includes(q),
      )
      .map((m) => ({
        id: m.id,
        name: m.name,
        branch: m.branch,
        year: m.year,
        headline: m.headline,
        verified: m.verified,
        available: m.available,
        skills: m.skills,
        categories: m.categories,
        avgRating: stats.get(m.id)?.avg ? Math.round(stats.get(m.id)!.avg * 10) / 10 : null,
        completedSessions: stats.get(m.id)?.done ?? 0,
      }))
      .sort((a, b) => Number(b.available) - Number(a.available) || b.completedSessions - a.completedSessions);
    res.json({ mentors: list });
  });

  r.get('/:id', (req, res) => {
    const id = idParam(req);
    const db = req.db;
    const u = db.get(
      `SELECT u.id, u.name, u.email, u.show_email, u.branch, u.year, u.bio, u.status, mp.headline, mp.available,
                             mp.comm_methods, mp.verified, mp.max_active
                      FROM users u JOIN mentor_profiles mp ON mp.user_id = u.id WHERE u.id = ? AND u.role = 'senior'`,
      id,
    );
    if (!u || u.status !== 'active') throw notFound('Mentor not found');
    const reviews = db.all(
      `SELECT f.id, f.overall, f.helpfulness, f.relevance, f.communication, f.comment, f.mentor_response, f.created_at
                            FROM feedback f WHERE f.mentor_id = ? ORDER BY f.id DESC LIMIT 20`,
      id,
    );
    const ratings = db.get(
      `SELECT AVG(helpfulness) AS helpfulness, AVG(relevance) AS relevance, AVG(communication) AS communication
                            FROM feedback WHERE mentor_id = ?`,
      id,
    );
    res.json({
      mentor: {
        id: u.id,
        name: u.name,
        email: u.show_email ? u.email : null,
        branch: u.branch,
        year: u.year,
        bio: u.bio,
        headline: u.headline,
        available: !!u.available,
        verified: !!u.verified,
        commMethods: parseJson(u.comm_methods, []),
        skills: db
          .all<{ name: string }>(
            'SELECT s.name FROM user_skills us JOIN skills s ON s.id = us.skill_id WHERE us.user_id = ?',
            id,
          )
          .map((s) => s.name),
        categories: db.all(
          `SELECT c.slug, c.name FROM mentor_categories mc JOIN categories c ON c.id = mc.category_id WHERE mc.user_id = ?`,
          id,
        ),
        experiences: db
          .all(
            'SELECT id, type, title, description, verified FROM mentor_experiences WHERE user_id = ? ORDER BY type, id',
            id,
          )
          .map((e) => ({ ...e, verified: !!e.verified })),
      },
      ...mentorSummary(db, id),
      ratingBreakdown: ratings,
      reviews,
      openings: upcomingOpenings(db, id),
    });
  });

  r.get('/:id/openings', (req, res) => {
    res.json({ openings: upcomingOpenings(req.db, idParam(req)) });
  });

  return r;
}

export function insightRoutes() {
  const r = Router();
  r.use(requireAuth);

  r.get('/goals', (_req, res) => {
    res.json({ goals: GOAL_PATHS.map((g) => ({ id: g.id, label: g.label })) });
  });

  r.post('/skill-gap', (req, res) => {
    const b = validate(
      z.object({
        goal: z.string().trim().min(2, 'enter a goal').max(200),
        skills: z.array(z.string().max(40)).max(30).optional(),
      }),
      req.body,
    );
    const skills = normalizeSkills(b.skills ?? studentContext(req.db, req.user!.id).skills);
    const goal = findGoal(b.goal);
    if (!goal) {
      return res.json({
        result: null,
        message: 'We could not map that goal yet. Try one of the listed career goals.',
        goals: GOAL_PATHS.map((g) => ({ id: g.id, label: g.label })),
      });
    }
    res.json({ result: analyzeSkillGap(skills, goal), skillsUsed: skills });
  });

  return r;
}
