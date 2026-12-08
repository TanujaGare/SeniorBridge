import { parseJson, type DB, type Row } from '../db.ts';
import { entitySkills, loadMentorCandidates, studentContext, type StudentContext } from '../repo.ts';
import { buildGraph, seniorsForSkills } from './graph.ts';
import { analyzeSkillGap, findGoal, scoreOpportunity } from './insights.ts';
import { PROJECT_IDEAS } from './knowledge.ts';
import { rankMentors } from './matching.ts';
import { loadKnowledge, searchKnowledge } from './memory.ts';
import { normalizeSkills } from './parser.ts';
import { campusDate } from './time.ts';

/** Points added per goal-gap skill an opportunity lets the student practise */
export const GAP_SKILL_BONUS = 12;

const nodeId = (graphId: string) => Number(graphId.split(':')[1]);

/**
 * Opportunity Intelligence for one student. Scores every open opportunity, explains it,
 * lists missing requirements, and (for a goal) puts opportunities that practise the most
 * gap skills first.
 */
export function rankOpportunitiesFor(db: DB, ctx: StudentContext, focusSkills: string[], userId: number) {
  const oSkills = entitySkills(db, 'opportunity');
  const rows = db.all<Row>(
    `SELECT o.*, u.name AS owner_name, COALESCE(acc.n, 0) AS accepted, mine.status AS my_application
    FROM opportunities o
    JOIN users u ON u.id = o.owner_id
    LEFT JOIN (SELECT opportunity_id, COUNT(*) AS n FROM applications WHERE status = 'accepted' GROUP BY opportunity_id) acc ON acc.opportunity_id = o.id
    LEFT JOIN applications mine ON mine.opportunity_id = o.id AND mine.applicant_id = ?
    WHERE o.status = 'open' AND o.deadline >= ?`,
    userId,
    campusDate(),
  );
  return rows
    .map((o) => {
      const skills = normalizeSkills([...parseJson<string[]>(o.skills, []), ...(oSkills.get(o.id) ?? [])]);
      const m = scoreOpportunity(
        {
          id: o.id,
          skills,
          branchPref: o.branch_pref,
          minYear: o.min_year,
          deadline: o.deadline,
          positions: o.positions,
          accepted: o.accepted,
        },
        ctx,
      );
      const teaches = skills.filter((s) => focusSkills.includes(s));
      const reasons = [...m.reasons];
      if (teaches.length) reasons.unshift(`Practises your gap skill(s): ${teaches.join(', ')}`);
      if (ctx.interests.some((i) => o.type.includes(i.replace(/s$/, ''))))
        reasons.push(`Matches your interest in ${o.type.replace('-', ' ')}`);
      return {
        id: o.id as number,
        title: o.title as string,
        type: o.type as string,
        deadline: o.deadline as string,
        owner: o.owner_name as string,
        verified: !!o.verified,
        skills,
        myApplication: (o.my_application as string | null) ?? null,
        score: Math.min(100, m.score + (m.eligible ? GAP_SKILL_BONUS * teaches.length : 0)),
        eligible: m.eligible,
        reasons,
        missingRequirements: m.missingRequirements,
        teaches,
      };
    })
    .sort(
      (a, b) => Number(b.eligible) - Number(a.eligible) || b.teaches.length - a.teaches.length || b.score - a.score,
    );
}

/** Gap skills for the student's saved goal (used by dashboard recommendations) */
export function goalFocus(ctx: StudentContext) {
  const goal = ctx.goal ? findGoal(ctx.goal) : null;
  const focus = goal
    ? goal.requirements.filter((q) => !q.anyOf.some((s) => ctx.skills.includes(s))).flatMap((q) => q.anyOf)
    : [];
  return { goal, focus };
}

/**
 * Cross-engine Goal-to-Achievement Navigator:
 * skill gap → roadmap → Campus Memory resources → seniors via the knowledge graph
 * → project recommendations → mentor ranking → Opportunity Intelligence.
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
  const goalSkills = new Set(goal.requirements.flatMap((r) => r.anyOf));

  const steps = gapReqs.map((req, i) => {
    const partial = gap.partial.find((p) => p.skill === req.anyOf.join(' / '));
    const resources = searchKnowledge(knowledge, '', req.anyOf)
      .filter((k) => k.skills.some((s) => req.anyOf.includes(s)))
      .slice(0, 2)
      .map((k) => ({
        id: k.id,
        title: k.title,
        type: k.type,
        verified: k.verified,
        author: k.author.name,
        why: k.reasons.join(' · '),
      }));
    const seniors = seniorsForSkills(graph, req.anyOf, userId)
      .slice(0, 2)
      .map((p) => ({
        id: nodeId(p.node.id),
        name: p.node.label,
        verified: !!p.node.verified,
        why: p.evidence.slice(0, 2).join('; '),
      }));
    return {
      order: i + 1,
      skill: req.anyOf.join(' / '),
      anyOf: req.anyOf,
      why: req.why,
      status: partial ? 'strengthen' : 'learn',
      note: partial ? `You already know ${partial.via}, which is related` : null,
      resources,
      seniors,
    };
  });

  const known = new Set(ctx.skills);
  const projects = PROJECT_IDEAS.map((p) => {
    const practises = p.skills.filter((s) => focusSkills.includes(s));
    const buildsOn = p.skills.filter((s) => known.has(s));
    return { ...p, practises, buildsOn, score: practises.length * 2 + buildsOn.length };
  })
    .filter((p) => p.practises.length > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((p) => ({
      title: p.title,
      outcome: p.outcome,
      skills: p.skills,
      why: `Practises ${p.practises.join(', ')}${p.buildsOn.length ? `; builds on your ${p.buildsOn.join(', ')}` : ''}`,
    }));

  // Real senior projects that used the goal's skills (examples to learn from)
  const seniorExamples = [...graph.nodes.values()]
    .filter((n) => n.type === 'experience' && n.sub === 'project')
    .map((n) => ({
      n,
      used: graph
        .neighbors(n.id)
        .filter((e) => e.label === 'uses')
        .map((e) => graph.nodes.get(e.to)!.label)
        .filter((s) => goalSkills.has(s)),
      owner: graph
        .neighbors(n.id)
        .map((e) => graph.nodes.get(e.to)!)
        .find((x) => x.type === 'person'),
    }))
    .filter((x) => x.used.length && x.owner)
    .sort((a, b) => b.used.length - a.used.length || Number(b.n.verified) - Number(a.n.verified))
    .slice(0, 3)
    .map((x) => ({
      title: x.n.label,
      ownerId: nodeId(x.owner!.id),
      owner: x.owner!.label,
      verified: !!x.n.verified,
      why: `Used ${x.used.join(', ')}`,
    }));

  const candidates = loadMentorCandidates(db).filter((m) => m.id !== userId);
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const mentors = rankMentors(
    candidates,
    {
      skills: focusSkills.length ? focusSkills : [...goalSkills],
      categories: [goal.category],
      branch: ctx.branch,
      year: ctx.year,
    },
    30,
  )
    .results.slice(0, 4)
    .map((r) => {
      const c = byId.get(r.mentorId)!;
      return {
        id: c.id,
        name: c.name,
        headline: c.headline,
        verified: c.verified,
        score: r.score,
        reasons: r.reasons.slice(0, 3),
      };
    });

  const opportunities = rankOpportunitiesFor(db, ctx, focusSkills, userId).slice(0, 4);
  const memory = searchKnowledge(knowledge, goal.label.toLowerCase(), [...goalSkills])
    .slice(0, 4)
    .map((k) => ({
      id: k.id,
      title: k.title,
      type: k.type,
      verified: k.verified,
      author: k.author.name,
      batchYear: k.batchYear,
      why: k.reasons.join(' · '),
    }));

  return {
    goal: gap.goal,
    coverage: gap.coverage,
    have: gap.have,
    partial: gap.partial,
    missing: gap.missing,
    milestones: goal.milestones,
    steps,
    projects,
    seniorExamples,
    mentors,
    opportunities,
    memory,
    profile: { skills: ctx.skills, branch: ctx.branch, year: ctx.year },
  };
}
