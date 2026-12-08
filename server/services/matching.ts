import { BRANCH_GROUPS, CATEGORIES, type CommMethod } from './knowledge.ts';
import { containsTerm, relatedSkills } from './parser.ts';

/**
 * Transparent weighted mentor-matching engine.
 * Score = Σ weight_i × score_i  over the criteria the junior actually specified,
 * with weights re-normalised to 100 when a criterion is not applicable.
 */
export const MATCH_WEIGHTS = {
  skills: 30,
  category: 20,
  projects: 15,
  experience: 10, // internships + hackathons
  branch: 10,
  availability: 10,
  communication: 5,
} as const;
export type Criterion = keyof typeof MATCH_WEIGHTS;

export const MIN_MATCH_SCORE = 35;
/** Unverified portfolio entries count a little less than admin-verified ones */
const UNVERIFIED_FACTOR = 0.75;

export interface MatchQuery {
  skills: string[];
  categories: string[];
  branch?: string | null;
  year?: number | null;
  commMethod?: CommMethod | null;
}

export interface MentorExperience {
  type: 'project' | 'internship' | 'hackathon' | 'certification' | 'achievement';
  title: string;
  description: string;
  verified: boolean;
}

export interface MentorCandidate {
  id: number;
  name: string;
  branch: string | null;
  year: number | null;
  skills: string[];
  categories: string[];
  experiences: MentorExperience[];
  available: boolean;
  active: boolean;
  slotCount: number;
  openLoad: number; // accepted + scheduled requests currently in progress
  maxLoad: number;
  commMethods: string[];
}

export interface CriterionResult {
  criterion: Criterion;
  weight: number;
  score: number;
  points: number;
  note: string;
}
export interface MatchResult {
  mentorId: number;
  score: number;
  breakdown: CriterionResult[];
  reasons: string[];
  matchedSkills: string[];
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

function branchesRelated(a: string, b: string): boolean {
  return BRANCH_GROUPS.some((g) => g.includes(a as never) && g.includes(b as never));
}

function relevantText(exp: MentorExperience, query: MatchQuery): boolean {
  const text = `${exp.title} ${exp.description}`.toLowerCase();
  const catKeywords = CATEGORIES.filter((c) => query.categories.includes(c.slug)).flatMap((c) => c.keywords);
  return [...query.skills, ...catKeywords].some((term) => containsTerm(text, term));
}

/** Hard eligibility rules; returns a reason when the mentor must be excluded */
export function exclusionReason(m: MentorCandidate, q: MatchQuery): string | null {
  if (!m.active) return 'inactive account';
  if (!m.available) return 'mentor marked unavailable';
  if (q.year && m.year && m.year <= q.year) return 'not senior to the student';
  return null;
}

export function scoreMentor(m: MentorCandidate, q: MatchQuery): MatchResult {
  const breakdown: CriterionResult[] = [];
  const reasons: string[] = [];
  const push = (criterion: Criterion, score: number, note: string) =>
    breakdown.push({ criterion, weight: MATCH_WEIGHTS[criterion], score: clamp01(score), points: 0, note });

  // 1. Skills — exact match = 1, related (same cluster) = 0.5
  const mentorSkills = new Set(m.skills);
  const matchedSkills: string[] = [];
  if (q.skills.length > 0) {
    let sum = 0;
    const partial: string[] = [];
    for (const s of q.skills) {
      if (mentorSkills.has(s)) {
        sum += 1;
        matchedSkills.push(s);
      } else if ([...relatedSkills(s)].some((r) => mentorSkills.has(r))) {
        sum += 0.5;
        partial.push(s);
      }
    }
    push(
      'skills',
      sum / q.skills.length,
      `${matchedSkills.length}/${q.skills.length} skills matched${partial.length ? `, related experience for ${partial.join(', ')}` : ''}`,
    );
    if (matchedSkills.length) reasons.push(`Knows ${matchedSkills.join(', ')}`);
  }

  // 2. Guidance category — direct = 1, related = 0.5
  if (q.categories.length > 0) {
    let best = 0;
    for (const c of q.categories) {
      if (m.categories.includes(c)) best = 1;
      else if (best < 0.5 && CATEGORIES.find((d) => d.slug === c)?.related.some((r) => m.categories.includes(r)))
        best = 0.5;
    }
    const names = CATEGORIES.filter((c) => q.categories.includes(c.slug) && m.categories.includes(c.slug)).map(
      (c) => c.name,
    );
    push(
      'category',
      best,
      best === 1
        ? `Offers guidance in ${names.join(', ')}`
        : best
          ? 'Offers guidance in a related category'
          : 'No matching category',
    );
    if (best === 1) reasons.push(`Guides in ${names.join(', ')}`);
  }

  // 3. Projects — relevant projects weigh more than unrelated ones
  const weightOf = (e: MentorExperience) => (e.verified ? 1 : UNVERIFIED_FACTOR);
  const projects = m.experiences.filter((e) => e.type === 'project');
  const relevantProjects = projects.filter((e) => relevantText(e, q));
  const projectScore =
    relevantProjects.reduce((s, e) => s + 0.5 * weightOf(e), 0) +
    projects.filter((e) => !relevantProjects.includes(e)).reduce((s, e) => s + 0.15 * weightOf(e), 0);
  push(
    'projects',
    projectScore,
    projects.length ? `${relevantProjects.length} relevant of ${projects.length} projects` : 'No projects listed',
  );
  if (relevantProjects.length)
    reasons.push(
      `Built ${relevantProjects.length} relevant project${relevantProjects.length > 1 ? 's' : ''} (e.g. "${relevantProjects[0].title}")`,
    );

  // 4. Internship + hackathon experience
  const internships = m.experiences.filter((e) => e.type === 'internship');
  const hackathons = m.experiences.filter((e) => e.type === 'hackathon');
  const wantsInternship = q.categories.some((c) => ['internships', 'placements'].includes(c));
  const wantsHackathon = q.categories.includes('hackathons');
  const expScore =
    internships.reduce((s, e) => s + (wantsInternship ? 0.7 : 0.5) * weightOf(e), 0) +
    hackathons.reduce((s, e) => s + (wantsHackathon ? 0.5 : 0.3) * weightOf(e), 0);
  push('experience', expScore, `${internships.length} internship(s), ${hackathons.length} hackathon(s)`);
  if (internships.length && wantsInternship)
    reasons.push(
      `Interned at ${internships
        .map((e) => e.title)
        .slice(0, 2)
        .join(', ')}`,
    );
  if (hackathons.length && (wantsHackathon || !wantsInternship))
    reasons.push(`${hackathons.length} hackathon${hackathons.length > 1 ? 's' : ''} participated`);

  // 5. Branch relevance
  if (q.branch && m.branch) {
    const s = q.branch === m.branch ? 1 : branchesRelated(q.branch, m.branch) ? 0.6 : 0.2;
    push(
      'branch',
      s,
      s === 1
        ? `Same branch (${m.branch})`
        : s > 0.5
          ? `Related branch (${m.branch})`
          : `Different branch (${m.branch})`,
    );
    if (s === 1) reasons.push(`Same branch (${m.branch})`);
  }

  // 6. Availability — weekly slots minus current load
  const loadRatio = m.maxLoad > 0 ? m.openLoad / m.maxLoad : 1;
  const availScore = clamp01(m.slotCount / 4) * (loadRatio >= 1 ? 0.3 : 1 - 0.5 * loadRatio);
  push('availability', availScore, `${m.slotCount} weekly slot(s), ${m.openLoad}/${m.maxLoad} active mentees`);
  if (availScore >= 0.6) reasons.push('Has open time slots this week');

  // 7. Communication preference
  if (q.commMethod) {
    const ok = m.commMethods.includes(q.commMethod);
    push('communication', ok ? 1 : 0, ok ? `Supports ${q.commMethod}` : `Does not offer ${q.commMethod}`);
  }

  const totalWeight = breakdown.reduce((s, b) => s + b.weight, 0);
  let score = 0;
  for (const b of breakdown) {
    b.points = Math.round((b.weight / totalWeight) * 100 * b.score * 10) / 10;
    score += b.points;
  }

  if (q.year && m.year) reasons.push(`${m.year - q.year} year${m.year - q.year > 1 ? 's' : ''} ahead of you`);

  return { mentorId: m.id, score: Math.round(score), breakdown, reasons, matchedSkills };
}

export interface RankOutcome {
  results: MatchResult[];
  excluded: { mentorId: number; reason: string }[];
}

export function rankMentors(mentors: MentorCandidate[], q: MatchQuery, minScore = MIN_MATCH_SCORE): RankOutcome {
  const excluded: RankOutcome['excluded'] = [];
  const results: MatchResult[] = [];
  for (const m of mentors) {
    const reason = exclusionReason(m, q);
    if (reason) {
      excluded.push({ mentorId: m.id, reason });
      continue;
    }
    const r = scoreMentor(m, q);
    if (r.score >= minScore) results.push(r);
  }
  results.sort((a, b) => b.score - a.score || b.matchedSkills.length - a.matchedSkills.length);
  return { results, excluded };
}
