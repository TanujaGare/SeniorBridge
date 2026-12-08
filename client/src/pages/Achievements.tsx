import { Link } from 'react-router-dom';
import { Award, Crown, Lock, Star, TrendingUp } from 'lucide-react';
import { useApi } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDate } from '../lib/format';
import type { Leaderboard, LeaderboardEntry, RewardsData } from '../lib/types';
import { Alert, Badge, Card, PageHeader, Spinner, VerifiedBadge } from '../components/ui';

function MyRewards() {
  const { meta } = useAuth();
  const { data, error, loading } = useApi<RewardsData>('/rewards/me');
  if (loading) return <Spinner />;
  if (error || !data) return <Alert>{error}</Alert>;
  const { stats, level } = data;
  return (
    <div className="mb-10 space-y-6">
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1 !bg-navy-900 !border-0 text-white">
          <p className="text-xs uppercase tracking-wide text-slate-400">Current level</p>
          <p className="mt-1 text-2xl font-semibold">{level.name}</p>
          {level.next ? (
            <>
              <div
                className="mt-4 h-2 rounded-full bg-white/10"
                role="progressbar"
                aria-valuenow={level.progress}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Progress to ${level.next}`}
              >
                <div className="h-2 rounded-full bg-accent-100" style={{ width: `${level.progress}%` }} />
              </div>
              <p className="mt-2 text-sm text-slate-300">
                {level.progress}% to <strong>{level.next}</strong>
              </p>
              {level.todo.length > 0 && <p className="mt-1 text-xs text-slate-400">Needs: {level.todo.join(', ')}</p>}
            </>
          ) : (
            <p className="mt-2 text-sm text-slate-300">Highest level reached 🎉</p>
          )}
          {stats.verified && (
            <p className="mt-4">
              <span className="rounded bg-white px-2 py-1">
                <VerifiedBadge label="Verified mentor" />
              </span>
            </p>
          )}
        </Card>
        <Card className="lg:col-span-2">
          <h2 className="font-semibold text-navy-900">Contribution summary</h2>
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              ['Sessions', stats.completedSessions],
              ['Hours', stats.hours],
              ['Credits', stats.credits],
              ['Students', stats.studentsGuided],
              ['Avg rating', stats.avgRating ?? '—'],
              ['Reviews', stats.reviewCount],
              ['Categories', stats.categoriesGuided.length],
            ].map(([k, v]) => (
              <div key={k as string}>
                <dt className="text-xs text-slate-500">{k}</dt>
                <dd className="text-xl font-semibold text-navy-900">{v}</dd>
              </div>
            ))}
          </dl>
          {stats.categoriesGuided.length > 0 && (
            <p className="mt-4 text-sm text-slate-600">Guided in: {stats.categoriesGuided.join(', ')}</p>
          )}
          <p className="mt-4 text-sm">
            {data.certificateEligible ? (
              <Badge tone="green">Eligible for the SeniorBridge Mentor Certificate</Badge>
            ) : (
              <span className="text-slate-600">
                Certificate eligibility: verified profile, 5+ sessions, 3+ reviews, average ≥ 4.0.
              </span>
            )}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Recognition is issued by the platform, not as official college credit.
          </p>
        </Card>
      </div>
      <Card>
        <h2 className="mb-4 font-semibold text-navy-900">Badges</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.badges.map((b) => (
            <li
              key={b.id}
              className={`flex gap-3 rounded-xl border p-3 ${b.earned ? 'border-accent-100 bg-accent-50' : 'border-slate-200 opacity-70'}`}
            >
              {b.earned ? (
                <Award className="h-6 w-6 text-accent-600" aria-hidden />
              ) : (
                <Lock className="h-6 w-6 text-slate-400" aria-hidden />
              )}
              <div>
                <p className="text-sm font-medium">
                  {b.name} <span className="sr-only">{b.earned ? '(earned)' : '(locked)'}</span>
                </p>
                <p className="text-xs text-slate-600">{b.description}</p>
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <h2 className="mb-1 font-semibold text-navy-900">Credit history</h2>
        <p className="mb-3 text-xs text-slate-500">
          Credits are granted once per session, only after both participants confirm it. Rules:{' '}
          {meta &&
            Object.entries(meta.creditRules)
              .map(([k, v]) => `${k} ${v}`)
              .join(' · ')}
        </p>
        {data.history.length === 0 ? (
          <p className="text-sm text-slate-600">No credits yet. Complete a session to earn your first.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {data.history.map((h, i) => (
              <li key={i} className="flex justify-between py-2">
                <span>{h.reason}</span>
                <span className="text-slate-500">
                  +{h.amount} · {fmtDate(h.created_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function RankList<T extends LeaderboardEntry>({
  title,
  icon: Icon,
  list,
  detail,
}: {
  title: string;
  icon: typeof Star;
  list: T[];
  detail: (m: T) => string;
}) {
  return (
    <Card>
      <h2 className="flex items-center gap-2 font-semibold text-navy-900">
        <Icon className="h-5 w-5 text-brand-600" aria-hidden /> {title}
      </h2>
      <ol className="mt-3 space-y-2">
        {list.map((m, i) => (
          <li key={m.id} className="flex items-center justify-between text-sm">
            <span>
              <span className="mr-2 text-slate-500">{i + 1}.</span>
              <Link to={`/mentors/${m.id}`} className="font-medium hover:underline">
                {m.name}
              </Link>
            </span>
            <span className="text-slate-600">{detail(m)}</span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

export default function Achievements() {
  const { user } = useAuth();
  const { data, error, loading } = useApi<Leaderboard>('/rewards/leaderboard');
  return (
    <>
      <PageHeader
        title="Recognition"
        subtitle="Credits, levels and leaderboards, all computed from confirmed sessions and genuine feedback."
      />
      {user?.role === 'senior' && <MyRewards />}
      {loading ? (
        <Spinner />
      ) : error || !data ? (
        <Alert>{error}</Alert>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="!bg-accent-50 !border-accent-100">
            <h2 className="flex items-center gap-2 font-semibold text-navy-900">
              <Crown className="h-5 w-5 text-accent-600" aria-hidden /> Mentor of the Month
            </h2>
            {data.mentorOfMonth ? (
              <>
                <Link
                  to={`/mentors/${data.mentorOfMonth.id}`}
                  className="mt-3 block text-xl font-semibold text-navy-900 underline"
                >
                  {data.mentorOfMonth.name}
                </Link>
                <p className="text-sm text-slate-700">
                  {data.mentorOfMonth.credits} credits in the last 30 days
                  {data.mentorOfMonth.rating && ` · ${data.mentorOfMonth.rating}★`}
                </p>
              </>
            ) : (
              <p className="mt-3 text-sm text-slate-600">No completed sessions in the last 30 days.</p>
            )}
          </Card>
          <RankList
            title="Most active mentors"
            icon={TrendingUp}
            list={data.mostActive}
            detail={(m) => `${m.credits} credits · ${m.sessions} sessions`}
          />
          <RankList
            title="Top rated (2+ reviews)"
            icon={Star}
            list={data.topRated}
            detail={(m) => `${m.rating}★ · ${m.reviews} reviews`}
          />
        </div>
      )}
    </>
  );
}
