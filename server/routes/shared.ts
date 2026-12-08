import type { DB } from '../db.ts';
import { mentorStats } from '../repo.ts';
import { badgesFor, certificateEligible, levelFor } from '../services/rewards.ts';

/** Stats + level + badges for a mentor, all derived from database records */
export function mentorSummary(db: DB, mentorId: number) {
  const stats = mentorStats(db, mentorId);
  return { stats, level: levelFor(stats), badges: badgesFor(stats), certificateEligible: certificateEligible(stats) };
}
