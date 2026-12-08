import { BRANCH_GROUPS, GOAL_PATHS, type GoalPath } from './knowledge.ts';
import { containsTerm, relatedSkills } from './parser.ts';

// ---------------------------------------------------------------- Skill gap

export interface SkillGapResult {
  goal: { id: string; label: string; category: string };
  coverage: number; // 0-100
  have: { skill: string; why: string }[];
  partial: { skill: string; via: string; why: string }[];
  missing: { skill: string; why: string }[];
  milestones: string[];
}

export function findGoal(goalText: string): GoalPath | null {
  const text = ` ${goalText.toLowerCase()} `;
  const byId = GOAL_PATHS.find((g) => g.id === goalText);
  if (byId) return byId;
  // Prefer the goal with the longest matched keyword (most specific)
  let best: GoalPath | null = null;
  let bestLen = 0;
  for (const g of GOAL_PATHS) {
    for (const k of g.keywords) {
      if (k.length > bestLen && containsTerm(text, k)) {
        best = g;
        bestLen = k.length;
      }
    }
  }
  return best;
}

export function analyzeSkillGap(currentSkills: string[], goal: GoalPath): SkillGapResult {
  const have = new Set(currentSkills);
  const out: SkillGapResult = {
    goal: { id: goal.id, label: goal.label, category: goal.category },
    coverage: 0,
    have: [],
    partial: [],
    missing: [],
    milestones: goal.milestones,
  };
  let points = 0;
  for (const req of goal.requirements) {
    const label = req.anyOf.join(' / ');
    const owned = req.anyOf.find((s) => have.has(s));
    if (owned) {
      out.have.push({ skill: owned, why: req.why });
      points += 1;
      continue;
    }
    const via = req.anyOf.flatMap((s) => [...relatedSkills(s)]).find((r) => have.has(r));
    if (via) {
      out.partial.push({ skill: label, via, why: req.why });
      points += 0.25;
      continue;
    }
    out.missing.push({ skill: label, why: req.why });
  }
  out.coverage = Math.round((points / goal.requirements.length) * 100);
  return out;
}

// ------------------------------------------------------ Opportunity matching

export const OPPORTUNITY_WEIGHTS = { skills: 60, eligibility: 20, deadline: 10, openings: 10 } as const;

export interface OpportunityLite {
  id: number;
  skills: string[];
  branchPref: string | null;
  minYear: number | null;
  deadline: string; // YYYY-MM-DD
  positions: number;
  accepted: number;
}
export interface StudentLite {
  skills: string[];
  interests: string[];
  branch: string | null;
  year: number | null;
}
export interface OpportunityMatch {
  opportunityId: number;
  score: number;
  eligible: boolean;
  reasons: string[];
  matchedSkills: string[];
  /** requirements the student does not meet yet (skills, eligibility) */
  missingRequirements: string[];
}

export function daysUntil(dateStr: string, now = new Date()): number {
  const end = new Date(`${dateStr}T23:59:59+05:30`).getTime();
  return Math.floor((end - now.getTime()) / 86_400_000);
}

export function scoreOpportunity(o: OpportunityLite, s: StudentLite, now = new Date()): OpportunityMatch {
  const reasons: string[] = [];
  const mine = new Set(s.skills);
  const interests = new Set(s.interests);
  const matched = o.skills.filter((k) => mine.has(k));
  const related = o.skills.filter((k) => !mine.has(k) && [...relatedSkills(k)].some((r) => mine.has(r)));
  // Interests show motivation but are not skills: half credit, still listed as missing
  const interested = o.skills.filter((k) => !mine.has(k) && !related.includes(k) && interests.has(k));
  const skillScore = o.skills.length
    ? (matched.length + 0.5 * related.length + 0.5 * interested.length) / o.skills.length
    : 0.5;
  if (matched.length) reasons.push(`You have ${matched.join(', ')}`);
  if (related.length) reasons.push(`Related experience for ${related.join(', ')}`);
  if (interested.length) reasons.push(`Matches your interest in ${interested.join(', ')}`);
  const missing = o.skills.filter((k) => !matched.includes(k) && !related.includes(k));
  const missingRequirements = missing.map((k) => `Skill: ${k}`);
  if (missing.length) reasons.push(`You would learn ${missing.slice(0, 3).join(', ')}`);

  let eligible = true;
  let elig = 1;
  if (o.minYear && s.year && s.year < o.minYear) {
    eligible = false;
    elig = 0;
    reasons.push(`Requires year ${o.minYear}+`);
    missingRequirements.unshift(`Eligibility: year ${o.minYear}+ (you are in year ${s.year})`);
  }
  if (o.branchPref && s.branch && o.branchPref !== s.branch) {
    const rel = BRANCH_GROUPS.some((g) => g.includes(o.branchPref as never) && g.includes(s.branch as never));
    elig *= rel ? 0.7 : 0.3;
    reasons.push(rel ? `Prefers ${o.branchPref} (related branch)` : `Prefers ${o.branchPref}`);
    if (!rel) missingRequirements.push(`Preference: ${o.branchPref} branch`);
  }

  const days = daysUntil(o.deadline, now);
  // Sooner deadlines rank a bit higher so juniors don't miss them
  const deadlineScore = days < 0 ? 0 : days <= 3 ? 1 : days <= 10 ? 0.8 : 0.5;
  if (days >= 0 && days <= 3) reasons.push(`Closes in ${days} day${days === 1 ? '' : 's'}`);
  const left = o.positions - o.accepted;
  const openingsScore = o.positions > 0 ? Math.max(0, left) / o.positions : 0;

  const w = OPPORTUNITY_WEIGHTS;
  const score = Math.round(
    w.skills * skillScore + w.eligibility * elig + w.deadline * deadlineScore + w.openings * openingsScore,
  );
  return {
    opportunityId: o.id,
    score: eligible ? score : Math.min(score, 30),
    eligible,
    reasons,
    matchedSkills: matched,
    missingRequirements,
  };
}
