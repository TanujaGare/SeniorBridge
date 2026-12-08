/**
 * API response types shared by every page.
 *
 * Shapes computed by the server engines are imported with type-only imports
 * (erased at build time), so client and server cannot drift apart. Shapes that
 * come straight from SQL rows are declared here and mirror the route handlers.
 */
import type { CampusGraph, GNode } from '../../../server/services/graph.ts';
import type { SkillGapResult, OpportunityMatch } from '../../../server/services/insights.ts';
import type { CriterionResult, MatchResult, MentorExperience } from '../../../server/services/matching.ts';
import type { ViewerKnowledgeEntry, searchKnowledge } from '../../../server/services/memory.ts';
import type { navigate, rankOpportunitiesFor } from '../../../server/services/navigator.ts';
import type { ParsedRequirement } from '../../../server/services/parser.ts';
import type { mentorSummary } from '../../../server/routes/shared.ts';
import type { upcomingOpenings } from '../../../server/routes/mentors.ts';

export type { CriterionResult, SkillGapResult };

export type Role = 'junior' | 'senior' | 'admin';
export interface Ref {
  id: number;
  name: string;
}
export interface CategoryRef {
  slug: string;
  name: string;
}
export interface Ok {
  ok: true;
}

// ------------------------------------------------------------ intelligence

export type GraphNode = GNode & { connections: number };
export interface GraphSearch {
  nodes: GraphNode[];
  counts: Record<string, number>;
  edgeCount: number;
}
export type GraphView = NonNullable<ReturnType<CampusGraph['explore']>>;
export type RelatedNode = GraphView['related'][number];

export type NavigatorResult = NonNullable<ReturnType<typeof navigate>>;
export interface NavigatorResponse {
  result: NavigatorResult | null;
  goals?: { id: string; label: string }[];
}
export type RankedOpportunity = ReturnType<typeof rankOpportunitiesFor>[number];

export type MemoryEntry = ReturnType<typeof searchKnowledge<ViewerKnowledgeEntry>>[number];
export interface MemoryDetail {
  entry: ViewerKnowledgeEntry;
  related: RelatedNode[];
}

// ------------------------------------------------------------ mentors

export type MentorSummary = ReturnType<typeof mentorSummary>;
export type Badge = MentorSummary['badges'][number];
export type Opening = ReturnType<typeof upcomingOpenings>[number];

export interface MentorCard {
  id: number;
  name: string;
  branch: string | null;
  year: number | null;
  headline: string;
  verified: boolean;
  available: boolean;
  skills: string[];
  categories: string[];
  avgRating: number | null;
  completedSessions: number;
}

export interface MatchedMentor extends MatchResult {
  mentor: {
    id: number;
    name: string;
    branch: string | null;
    year: number | null;
    headline: string;
    verified: boolean;
    skills: string[];
    categories: string[];
    commMethods: string[];
  };
}

export interface MatchResponse {
  query: {
    skills: string[];
    categories: string[];
    branch: string | null;
    year: number | null;
    commMethod: string | null;
  };
  parsed: ParsedRequirement;
  weights: Record<string, number>;
  minScore: number;
  results: MatchedMentor[];
  excludedCount: number;
  excludedReasons: Record<string, number>;
  suggestions: string[];
  skillGap: SkillGapResult | null;
}

export interface Review {
  id: number;
  overall: number;
  helpfulness: number;
  relevance: number;
  communication: number;
  comment: string;
  mentor_response: string | null;
  created_at: string;
}

/** Portfolio rows as stored: SQLite booleans arrive as 0 or 1 */
export type Experience = Omit<MentorExperience, 'verified'> & { id: number; verified: number };

export interface MentorProfileResponse extends MentorSummary {
  mentor: {
    id: number;
    name: string;
    email: string | null;
    branch: string | null;
    year: number | null;
    bio: string;
    headline: string;
    available: boolean;
    verified: boolean;
    commMethods: string[];
    skills: string[];
    categories: CategoryRef[];
    experiences: Experience[];
  };
  ratingBreakdown: { helpfulness: number | null; relevance: number | null; communication: number | null };
  reviews: Review[];
  openings: Opening[];
}

// ------------------------------------------------------------ requests and sessions

export type RequestStatus = 'pending' | 'accepted' | 'scheduled' | 'completed' | 'rejected' | 'cancelled';

export interface MentorshipRequest {
  id: number;
  title: string;
  description: string;
  status: RequestStatus;
  category: CategoryRef;
  skills: string[];
  commMethod: string;
  preferredTime: string;
  anonymous: boolean;
  matchScore: number | null;
  clarificationRequested: boolean;
  mentorNote: string | null;
  suggestedMentor: Ref | null;
  mentor: Ref;
  junior: { id: number | null; name: string; branch: string | null; year: number | null };
  createdAt: string;
  updatedAt: string;
  session: { id: number; startsAt: string; status: string } | null;
}

export interface Session {
  id: number;
  requestId: number;
  title: string;
  category: string;
  startsAt: string;
  durationMin: number;
  status: 'scheduled' | 'completed' | 'cancelled';
  mentorConfirmed: boolean;
  juniorConfirmed: boolean;
  meetingNote: string | null;
  mentor: Ref;
  junior: Ref;
  role: 'mentor' | 'junior';
  started: boolean;
  feedback: { id: number; overall: number } | null;
  credits: number | null;
}

// ------------------------------------------------------------ dashboard

export interface UpcomingSession {
  id: number;
  starts_at: string;
  duration_min: number;
  title: string;
  mentor_name: string;
  junior_name: string;
}

export interface PendingRequest {
  id: number;
  title: string;
  is_anonymous: number;
  match_score: number | null;
  created_at: string;
  junior_name: string;
  category: string;
}

interface DashboardBase {
  upcoming: UpcomingSession[];
  toConfirm: number;
}
export type DashboardData =
  | (DashboardBase & {
      role: 'junior';
      requestCounts: Partial<Record<RequestStatus, number>>;
      feedbackDue: number;
      applications: number;
      questions: number;
    })
  | (DashboardBase &
      MentorSummary & {
        role: 'senior';
        pending: PendingRequest[];
        openQuestions: number;
        pendingApplications: number;
      })
  | (DashboardBase & { role: 'admin' });

// ------------------------------------------------------------ community

export interface QuestionSummary {
  id: number;
  title: string;
  body: string;
  status: 'open' | 'answered' | 'hidden';
  category: CategoryRef;
  anonymous: boolean;
  isMine: boolean;
  answerCount: number;
  createdAt: string;
  askedBy: string;
}

export interface Answer {
  id: number;
  body: string;
  createdAt: string;
  isMine: boolean;
  author: { id?: number; name: string; role: string; isAsker: boolean };
}

export interface QuestionDetailResponse {
  question: Omit<QuestionSummary, 'answerCount'>;
  answers: Answer[];
}

export interface Opportunity {
  id: number;
  type: string;
  title: string;
  description: string;
  skills: string[];
  positions: number;
  accepted: number;
  applicants: number;
  branchPref: string | null;
  minYear: number | null;
  deadline: string;
  status: 'open' | 'closed' | 'hidden';
  verified: boolean;
  createdAt: string;
  owner: Ref;
}

export interface ListedOpportunity extends Opportunity {
  match: OpportunityMatch | null;
  myApplication: string | null;
  isOwner: boolean;
}

export interface OwnedOpportunity extends Opportunity {
  applications: {
    id: number;
    message: string;
    status: string;
    createdAt: string;
    skillMatch: number | null;
    applicant: { id: number; name: string; branch: string | null; year: number | null; skills: string[] };
  }[];
}

export interface MyApplication {
  id: number;
  status: string;
  message: string;
  created_at: string;
  opp_id: number;
  title: string;
  type: string;
  deadline: string;
  owner_name: string;
}

// ------------------------------------------------------------ profile, rewards, notifications

export interface Slot {
  id: number;
  day_of_week: number;
  start_time: string;
  duration_min: number;
}

export interface ProfileData {
  id: number;
  name: string;
  email: string;
  role: Role;
  branch: string | null;
  year: number | null;
  bio: string;
  goal: string | null;
  interests: string[];
  showEmail: boolean;
  skills: string[];
  created_at: string;
  mentor?: {
    headline: string;
    available: boolean;
    commMethods: string[];
    maxActive: number;
    verified: boolean;
    categories: string[];
  };
  experiences?: Experience[];
  slots?: Slot[];
}

export interface RewardsData extends MentorSummary {
  history: { amount: number; reason: string; created_at: string }[];
  rules: Record<string, number>;
}

export interface LeaderboardEntry {
  id: number;
  name: string;
  branch: string | null;
  year: number | null;
}
export interface Leaderboard {
  mostActive: (LeaderboardEntry & { credits: number; sessions: number })[];
  topRated: (LeaderboardEntry & { rating: number; reviews: number })[];
  mentorOfMonth: { id: number; name: string; branch: string | null; credits: number; rating: number | null } | null;
}

export interface Notification {
  id: number;
  message: string;
  link: string | null;
  read: number;
  created_at: string;
}

// ------------------------------------------------------------ admin

export interface Analytics {
  totals: {
    users: number;
    requests: number;
    completedSessions: number;
    creditsAwarded: number;
    questions: number;
    openReports: number;
    opportunities: number;
    avgRating: number | null;
  };
  usersByRole: { role: Role; n: number }[];
  requestsByStatus: { status: RequestStatus; n: number }[];
  demandSupply: { slug: string; name: string; demand: number; supply: number }[];
  avgResponseHours: number | null;
  acceptanceRate: number | null;
}

export interface Monitor {
  unanswered: {
    id: number;
    title: string;
    created_at: string;
    mentor_id: number;
    mentor_name: string;
    category: string;
    hours_waiting: number;
  }[];
  unansweredQuestions: { id: number; title: string; category: string; created_at: string }[];
  inactiveMentors: {
    id: number;
    name: string;
    branch: string | null;
    last_active_at: string | null;
    available: number;
    slots: number;
  }[];
}

export interface AdminUser {
  id: number;
  name: string;
  email: string;
  role: Role;
  branch: string | null;
  year: number | null;
  status: 'active' | 'suspended' | 'deactivated';
  is_demo: number;
  created_at: string;
  verified: number | null;
  unverified_entries: number;
}

export type AdminExperience = Experience;

export interface VerifiableItem {
  id: number;
  title: string;
  type: string;
  verified: number;
}
export interface VerificationQueue {
  knowledge: (VerifiableItem & { organization: string; author: string })[];
  opportunities: (VerifiableItem & { owner: string })[];
}

export interface Report {
  id: number;
  target_type: string;
  target_id: number;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  created_at: string;
  reporter: string;
  preview: string;
}

export interface AdminCategory {
  id: number;
  slug: string;
  name: string;
  active: number;
  mentors: number;
}

export interface AdminAction {
  id: number;
  admin_id: number;
  admin_name: string;
  action: string;
  target_type: string;
  target_id: number;
  note: string;
  created_at: string;
}
