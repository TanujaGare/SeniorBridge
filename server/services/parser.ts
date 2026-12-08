import {
  BRANCH_ALIASES,
  CATEGORIES,
  CLUSTER_CATEGORY,
  COMM_METHODS,
  GOAL_PATHS,
  SKILL_ALIASES,
  SKILL_CLUSTERS,
  type Branch,
  type CommMethod,
} from './knowledge.ts';

export interface ParsedRequirement {
  skills: string[];
  categories: string[];
  branch: Branch | null;
  year: number | null;
  commMethod: CommMethod | null;
  goalIds: string[];
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whole-token match that also works for tokens like "c++" or "node.js" */
export function containsTerm(text: string, term: string): boolean {
  return new RegExp(`(?<![a-z0-9+#])${escape(term.toLowerCase())}(?![a-z0-9+#])`).test(text);
}

export function normalizeSkill(raw: string): string {
  const s = raw.trim().toLowerCase();
  for (const [canonical, aliases] of Object.entries(SKILL_ALIASES)) {
    if (canonical === s || aliases.includes(s)) return canonical;
  }
  return s.replace(/\s+/g, ' ');
}

export function normalizeSkills(list: string[]): string[] {
  return [...new Set(list.map(normalizeSkill).filter((s) => s.length > 0 && s.length <= 40))];
}

/** General-purpose foundations: knowing them does not imply knowing specialised neighbours */
const FOUNDATION_SKILLS = new Set(['python', 'java', 'c++', 'javascript', 'typescript', 'sql', 'git', 'linux']);

/** Specialised skills that share at least one cluster with `skill` (used for partial credit) */
export function relatedSkills(skill: string): Set<string> {
  const out = new Set<string>();
  for (const members of Object.values(SKILL_CLUSTERS)) {
    if (members.includes(skill)) members.forEach((m) => m !== skill && !FOUNDATION_SKILLS.has(m) && out.add(m));
  }
  return out;
}

const YEAR_PATTERNS: [RegExp, number][] = [
  [/\b(first|1st)[\s-]?year\b|\bfy\b|\bfresher\b/, 1],
  [/\b(second|2nd)[\s-]?year\b|\bsy\b/, 2],
  [/\b(third|3rd)[\s-]?year\b|\bty\b/, 3],
  [/\b(fourth|4th|final)[\s-]?year\b/, 4],
];

/**
 * Rule-based understanding of a free-text guidance requirement.
 * Deterministic and explainable: every extracted value maps to a keyword.
 */
export function parseRequirement(input: string): ParsedRequirement {
  const text = ` ${input.toLowerCase()} `;

  const skills = Object.entries(SKILL_ALIASES)
    .filter(([, aliases]) => aliases.some((a) => containsTerm(text, a)))
    .map(([canonical]) => canonical);

  const categories = new Set(
    CATEGORIES.filter((c) => c.keywords.some((k) => containsTerm(text, k))).map((c) => c.slug),
  );
  // Infer categories from the skill clusters mentioned
  for (const [cluster, members] of Object.entries(SKILL_CLUSTERS)) {
    const cat = CLUSTER_CATEGORY[cluster];
    if (
      cat &&
      skills.filter((s) => members.includes(s)).length >= 1 &&
      cluster !== 'data' &&
      cluster !== 'programming'
    ) {
      categories.add(cat);
    }
  }
  if (skills.includes('dsa') || skills.includes('competitive programming')) categories.add('programming-dsa');

  let branch: Branch | null = null;
  for (const [b, aliases] of Object.entries(BRANCH_ALIASES) as [Branch, string[]][]) {
    if (aliases.some((a) => containsTerm(text, a))) {
      branch = b;
      break;
    }
  }

  const year = YEAR_PATTERNS.find(([re]) => re.test(text))?.[1] ?? null;

  let commMethod: CommMethod | null = null;
  if (/in[\s-]?person|face to face|offline|meet in college/.test(text)) commMethod = 'in-person';
  else if (/video|google meet|zoom|online call|call/.test(text)) commMethod = 'video-call';
  else if (/\bchat\b|whatsapp|text|message/.test(text)) commMethod = 'chat';
  if (commMethod && !COMM_METHODS.includes(commMethod)) commMethod = null;

  const goalIds = GOAL_PATHS.filter((g) => g.keywords.some((k) => containsTerm(text, k))).map((g) => g.id);

  return { skills, categories: [...categories], branch, year, commMethod, goalIds };
}
