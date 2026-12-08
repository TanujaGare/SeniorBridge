/**
 * Mentorship credits, levels and badges. Values are configurable platform
 * rules (illustrative, not official college credits).
 */
export const CREDIT_RULES: Record<string, number> = {
  projects: 15,
  hackathons: 15,
  'career-planning': 10,
  internships: 10,
  placements: 10,
  default: 10,
};

export function creditsFor(categorySlug: string): number {
  return CREDIT_RULES[categorySlug] ?? CREDIT_RULES.default;
}

export interface MentorStats {
  completedSessions: number;
  credits: number;
  avgRating: number | null;
  reviewCount: number;
  studentsGuided: number;
  hours: number;
  categoriesGuided: string[];
  verified: boolean;
}

export const LEVELS = [
  { id: 'beginner', name: 'Beginner Mentor', minSessions: 0, minCredits: 0, minRating: 0, minReviews: 0 },
  { id: 'active', name: 'Active Mentor', minSessions: 3, minCredits: 30, minRating: 0, minReviews: 0 },
  { id: 'senior', name: 'Senior Mentor', minSessions: 8, minCredits: 90, minRating: 4.0, minReviews: 3 },
  { id: 'champion', name: 'Campus Mentor Champion', minSessions: 15, minCredits: 170, minRating: 4.5, minReviews: 8 },
] as const;

function meets(s: MentorStats, l: (typeof LEVELS)[number]) {
  return (
    s.completedSessions >= l.minSessions &&
    s.credits >= l.minCredits &&
    s.reviewCount >= l.minReviews &&
    (l.minRating === 0 || (s.avgRating ?? 0) >= l.minRating)
  );
}

export function levelFor(s: MentorStats) {
  let idx = 0;
  LEVELS.forEach((l, i) => {
    if (meets(s, l)) idx = i;
  });
  const current = LEVELS[idx];
  const next = LEVELS[idx + 1] ?? null;
  const progress = next
    ? Math.round(
        100 *
          Math.min(
            s.completedSessions / next.minSessions,
            s.credits / next.minCredits,
            next.minReviews ? s.reviewCount / next.minReviews : 1,
            1,
          ),
      )
    : 100;
  const todo: string[] = [];
  if (next) {
    if (s.completedSessions < next.minSessions)
      todo.push(`${next.minSessions - s.completedSessions} more completed session(s)`);
    if (s.credits < next.minCredits) todo.push(`${next.minCredits - s.credits} more credits`);
    if (s.reviewCount < next.minReviews) todo.push(`${next.minReviews - s.reviewCount} more review(s)`);
    if (next.minRating && (s.avgRating ?? 0) < next.minRating) todo.push(`average rating ≥ ${next.minRating}`);
  }
  return { id: current.id, name: current.name, next: next?.name ?? null, progress, todo };
}

export interface Badge {
  id: string;
  name: string;
  description: string;
  earned: boolean;
}

export function badgesFor(s: MentorStats): Badge[] {
  return [
    {
      id: 'first-session',
      name: 'First Step',
      description: 'Completed a first confirmed session',
      earned: s.completedSessions >= 1,
    },
    {
      id: 'five-students',
      name: 'Guide of Five',
      description: 'Guided 5 different students',
      earned: s.studentsGuided >= 5,
    },
    {
      id: 'well-rated',
      name: 'Highly Rated',
      description: 'Average rating ≥ 4.5 over at least 3 reviews',
      earned: s.reviewCount >= 3 && (s.avgRating ?? 0) >= 4.5,
    },
    {
      id: 'all-rounder',
      name: 'All-rounder',
      description: 'Completed sessions in 3+ guidance categories',
      earned: s.categoriesGuided.length >= 3,
    },
    { id: 'ten-hours', name: '10 Hour Club', description: 'Spent 10+ hours mentoring', earned: s.hours >= 10 },
    {
      id: 'verified',
      name: 'Verified Profile',
      description: 'Profile reviewed by a campus administrator',
      earned: s.verified,
    },
  ];
}

/** Certificate eligibility (platform-issued recognition, not an official college certificate) */
export function certificateEligible(s: MentorStats): boolean {
  return s.verified && s.completedSessions >= 5 && s.reviewCount >= 3 && (s.avgRating ?? 0) >= 4.0;
}
