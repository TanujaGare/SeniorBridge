import { Link, Navigate } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  CalendarClock,
  CheckCircle2,
  Compass,
  Inbox,
  MessageCircleQuestion,
  Briefcase,
  Star,
  Clock,
  Users,
} from 'lucide-react';
import { useApi } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDateTime, timeAgo } from '../lib/format';
import type { DashboardData, RankedOpportunity, UpcomingSession } from '../lib/types';
import { Alert, Badge, Card, Empty, PageHeader, Spinner } from '../components/ui';

const Stat = ({
  label,
  value,
  icon: Icon,
  to,
}: {
  label: string;
  value: string | number;
  icon: typeof Inbox;
  to?: string;
}) => {
  const body = (
    <div className="flex items-center gap-3">
      <span className="rounded-xl bg-brand-50 p-2.5 text-brand-600">
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <div>
        <p className="text-2xl font-semibold text-navy-900">{value}</p>
        <p className="text-xs text-slate-600">{label}</p>
      </div>
    </div>
  );
  return (
    <Card className="!p-4">
      {to ? (
        <Link to={to} className="block">
          {body}
        </Link>
      ) : (
        body
      )}
    </Card>
  );
};

function Upcoming({ sessions, role }: { sessions: UpcomingSession[]; role: 'junior' | 'senior' }) {
  return (
    <Card>
      <h2 className="mb-3 font-semibold text-navy-900">Upcoming sessions</h2>
      {sessions.length === 0 ? (
        <p className="text-sm text-slate-600">No sessions scheduled.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {sessions.map((s) => (
            <li key={s.id} className="py-2.5 text-sm">
              <p className="font-medium text-slate-800">{s.title}</p>
              <p className="text-slate-600">
                {fmtDateTime(s.starts_at)} · {s.duration_min} min · with{' '}
                {role === 'junior' ? s.mentor_name : s.junior_name}
              </p>
            </li>
          ))}
        </ul>
      )}
      <Link to="/sessions" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand-600">
        All sessions <ArrowRight className="h-4 w-4" aria-hidden />
      </Link>
    </Card>
  );
}

function RecommendedOpportunities() {
  const { data } = useApi<{ goal: string | null; opportunities: RankedOpportunity[] }>(
    '/intel/opportunities/recommended',
  );
  if (!data) return null;
  return (
    <Card className="lg:col-span-2">
      <h2 className="font-semibold text-navy-900">
        Opportunities picked for you
        {data.goal && <span className="font-normal text-slate-500"> · goal: {data.goal}</span>}
      </h2>
      {data.opportunities.length === 0 ? (
        <p className="mt-2 text-sm text-slate-600">No open opportunities right now.</p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100">
          {data.opportunities.slice(0, 3).map((o) => (
            <li key={o.id} className="py-2.5 text-sm">
              <p className="flex flex-wrap items-center gap-2 font-medium text-slate-800">
                {o.title} <Badge tone={o.eligible ? 'blue' : 'amber'}>{o.score}% fit</Badge>
                {o.verified && <Badge tone="green">Verified</Badge>}
              </p>
              <p className="text-xs text-slate-600">
                <span className="font-medium text-accent-700">Why: </span>
                {o.reasons.slice(0, 2).join('; ')}
              </p>
              {o.missingRequirements.length > 0 && (
                <p className="text-xs text-amber-800">Missing: {o.missingRequirements.slice(0, 3).join(', ')}</p>
              )}
            </li>
          ))}
        </ul>
      )}
      <Link to="/opportunities" className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-brand-600">
        All opportunities <ArrowRight className="h-4 w-4" aria-hidden />
      </Link>
    </Card>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const { data, error, loading } = useApi<DashboardData>('/dashboard');
  if (loading) return <Spinner />;
  if (error || !data) return <Alert>{error}</Alert>;

  if (data.role === 'junior') {
    const c = data.requestCounts;
    return (
      <>
        <PageHeader
          title={`Hi ${user!.name.split(' ')[0]} 👋`}
          subtitle="Here's your mentorship journey at a glance."
        />
        {(data.toConfirm > 0 || data.feedbackDue > 0) && (
          <div className="mb-6 space-y-2">
            {data.toConfirm > 0 && (
              <Alert kind="info">
                <Link to="/sessions" className="underline">
                  {data.toConfirm} session(s) took place and need your confirmation.
                </Link>
              </Alert>
            )}
            {data.feedbackDue > 0 && (
              <Alert kind="info">
                <Link to="/sessions" className="underline">
                  Share feedback for {data.feedbackDue} completed session(s).
                </Link>
              </Alert>
            )}
          </div>
        )}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat label="Pending requests" value={c.pending ?? 0} icon={Inbox} to="/requests" />
          <Stat
            label="Accepted / scheduled"
            value={(c.accepted ?? 0) + (c.scheduled ?? 0)}
            icon={CalendarClock}
            to="/requests"
          />
          <Stat label="Completed sessions" value={c.completed ?? 0} icon={CheckCircle2} to="/sessions" />
          <Stat label="Opportunity applications" value={data.applications} icon={Briefcase} to="/opportunities" />
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <RecommendedOpportunities />
          <Card className="bg-gradient-to-br from-navy-900 to-navy-800 !border-0 text-white">
            <Compass className="h-6 w-6 text-accent-100" aria-hidden />
            <h2 className="mt-3 text-lg font-semibold">Find your mentor</h2>
            <p className="mt-1 text-sm text-slate-300">
              Describe what you need in your own words. We'll rank seniors and explain every match.
            </p>
            <Link
              to="/match"
              className="mt-4 inline-flex items-center gap-1 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-navy-900"
            >
              Start matching <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </Card>
          <Upcoming sessions={data.upcoming} role="junior" />
          <Card>
            <h2 className="font-semibold text-navy-900">Goal-to-Achievement Navigator</h2>
            <p className="mt-1 text-sm text-slate-600">
              Pick a career goal and get a roadmap with campus knowledge, seniors, projects and opportunities, all
              explained.
            </p>
            <Link to="/navigator" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand-600">
              Open navigator <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </Card>
          <Card>
            <h2 className="font-semibold text-navy-900">Have a quick doubt?</h2>
            <p className="mt-1 text-sm text-slate-600">
              Ask seniors anonymously. You've asked {data.questions} question(s) so far.
            </p>
            <Link to="/questions" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand-600">
              Ask a question <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </Card>
        </div>
      </>
    );
  }

  // Admins are routed to /admin by the guard; this only satisfies the union
  if (data.role === 'admin') return <Navigate to="/admin" replace />;

  const s = data.stats;
  return (
    <>
      <PageHeader
        title={`Welcome, ${user!.name.split(' ')[0]}`}
        subtitle={
          <>
            Current level: <strong>{data.level.name}</strong>
            {data.level.next && (
              <>
                {' '}
                · {data.level.progress}% towards {data.level.next}
              </>
            )}
          </>
        }
      />
      {data.toConfirm > 0 && (
        <div className="mb-6">
          <Alert kind="info">
            <Link to="/sessions" className="underline">
              {data.toConfirm} session(s) need your completion confirmation.
            </Link>
          </Alert>
        </div>
      )}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Completed sessions" value={s.completedSessions} icon={CheckCircle2} to="/sessions" />
        <Stat label="Mentorship credits" value={s.credits} icon={Award} to="/achievements" />
        <Stat label="Students guided" value={s.studentsGuided} icon={Users} />
        <Stat label="Average rating" value={s.avgRating ?? '—'} icon={Star} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-navy-900">New requests</h2>
            <Link to="/requests" className="text-sm font-medium text-brand-600">
              View all
            </Link>
          </div>
          {data.pending.length === 0 ? (
            <Empty title="No pending requests">
              Keep your profile and availability up to date to get relevant requests.
            </Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.pending.map((p) => (
                <li key={p.id} className="py-2.5">
                  <Link to={`/requests/${p.id}`} className="block hover:underline">
                    <p className="text-sm font-medium text-slate-800">{p.title}</p>
                  </Link>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    {p.junior_name} · {p.category} · {timeAgo(p.created_at)}
                    {p.match_score != null && <Badge tone="blue">{p.match_score}% fit</Badge>}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Upcoming sessions={data.upcoming} role="senior" />
        <Stat
          label="Open questions in your categories"
          value={data.openQuestions}
          icon={MessageCircleQuestion}
          to="/questions"
        />
        <Stat
          label="Pending opportunity applications"
          value={data.pendingApplications}
          icon={Clock}
          to="/opportunities/manage"
        />
      </div>
    </>
  );
}
