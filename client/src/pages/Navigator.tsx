import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Briefcase,
  CheckCircle2,
  CircleAlert,
  CircleDashed,
  Compass,
  FolderGit2,
  Route,
  Users,
} from 'lucide-react';
import { api, post } from '../lib/api';
import type { NavigatorResponse, NavigatorResult } from '../lib/types';
import { useAuth } from '../lib/auth';
import { fmtDate, titleCase } from '../lib/format';
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  PageHeader,
  ScoreRing,
  Spinner,
  VerifiedBadge,
  useAction,
} from '../components/ui';

export const Trust = ({ verified }: { verified: boolean }) =>
  verified ? <VerifiedBadge /> : <Badge>Unverified</Badge>;

const Why = ({ children }: { children: string }) => (
  <p className="mt-0.5 text-xs text-slate-600">
    <span className="font-medium text-accent-700">Why: </span>
    {children}
  </p>
);

function Section({
  icon: Icon,
  title,
  subtitle,
  children,
}: {
  icon: typeof Route;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <h2 className="flex items-center gap-2 font-semibold text-navy-900">
        <Icon className="h-5 w-5 text-accent-600" aria-hidden /> {title}
      </h2>
      {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </Card>
  );
}

export default function Navigator() {
  const { meta } = useAuth();
  const [goal, setGoal] = useState('');
  const [result, setResult] = useState<NavigatorResult | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  const learn = useAction();

  const analyze = useCallback(
    (g: string) =>
      run(async () => {
        const r = await post<NavigatorResponse>('/intel/navigator', { goal: g });
        setResult(r.result);
        setMessage(
          r.result ? null : `We couldn't map that goal yet. Try: ${(r.goals ?? []).map((x) => x.label).join(', ')}`,
        );
      }),
    [run],
  );

  // Resume the saved goal from the student's profile
  useEffect(() => {
    api<{ goal: string | null }>('/profile')
      .then((p) => {
        if (p.goal) {
          setGoal(p.goal);
          void analyze(p.goal);
        }
      })
      .catch(() => undefined);
  }, [analyze]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void analyze(goal);
  };
  const markLearned = (skill: string) =>
    learn.run(async () => {
      await post('/intel/navigator/learned', { skill });
      await analyze(goal);
    });

  return (
    <>
      <PageHeader
        title="Goal-to-Achievement Navigator"
        subtitle="Set a career goal. SeniorBridge analyses your skills, builds a roadmap, and connects you with campus knowledge, seniors with relevant experience, projects and opportunities."
      />
      <Card>
        <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Field label="Your goal" hint="e.g. “Get a data analyst internship”, “ML engineer”, “Crack SDE placements”">
              {(id, d) => (
                <>
                  <input
                    id={id}
                    aria-describedby={d}
                    list="nav-goals"
                    value={goal}
                    maxLength={200}
                    onChange={(e) => setGoal(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
                  />
                  <datalist id="nav-goals">
                    {meta?.goals.map((g) => (
                      <option key={g.id} value={g.label} />
                    ))}
                  </datalist>
                </>
              )}
            </Field>
          </div>
          <Button type="submit" variant="accent" loading={busy}>
            <Compass className="h-4 w-4" aria-hidden /> Navigate
          </Button>
        </form>
        <div className="mt-3">
          <Alert>{error}</Alert>
          {message && <Alert kind="info">{message}</Alert>}
        </div>
      </Card>

      {busy && !result && <Spinner label="Connecting skills, knowledge, seniors and opportunities" />}

      {result && (
        <div className="mt-6 space-y-6" aria-live="polite">
          <Card className="!bg-navy-900 !border-0 text-white">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="rounded-full bg-white p-1">
                <ScoreRing score={result.coverage} size={72} />
              </div>
              <div className="flex-1">
                <p className="text-xs uppercase tracking-wide text-slate-400">Goal</p>
                <p className="text-xl font-semibold">{result.goal.label}</p>
                <p className="mt-1 text-sm text-slate-300">
                  You have {result.have.length} of {result.have.length + result.partial.length + result.missing.length}{' '}
                  required skill areas. Your skills: {result.profile.skills.join(', ') || 'none yet'}.
                </p>
              </div>
            </div>
          </Card>

          <Section
            icon={Route}
            title="Your personalised roadmap"
            subtitle="Ordered by the goal's skill map. Each step links to campus knowledge and seniors found through the knowledge graph."
          >
            {result.steps.length === 0 ? (
              <Alert kind="success">
                You already cover every required skill. Focus on projects and opportunities below.
              </Alert>
            ) : (
              <ol className="relative space-y-5 border-l-2 border-slate-200 pl-6">
                {result.steps.map((s) => (
                  <li key={s.skill} className="relative">
                    <span className="absolute -left-[33px] flex h-6 w-6 items-center justify-center rounded-full bg-white ring-2 ring-slate-200">
                      {s.status === 'learn' ? (
                        <CircleAlert className="h-4 w-4 text-amber-600" aria-hidden />
                      ) : (
                        <CircleDashed className="h-4 w-4 text-brand-600" aria-hidden />
                      )}
                    </span>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium text-navy-900">
                        Step {s.order}: {s.status === 'learn' ? 'Learn' : 'Strengthen'} {s.skill}
                      </p>
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={learn.busy}
                        onClick={() => markLearned(s.anyOf[0])}
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden /> I've learned {s.anyOf[0]}
                      </Button>
                    </div>
                    <Why>{s.why + (s.note ? `. ${s.note}` : '')}</Why>
                    <div className="mt-2 grid gap-3 md:grid-cols-2">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          From Campus Memory
                        </p>
                        {s.resources.length === 0 ? (
                          <p className="text-xs text-slate-500">
                            No campus entries yet. Ask a senior to contribute one.
                          </p>
                        ) : (
                          s.resources.map((r) => (
                            <div key={r.id} className="mt-1 text-sm">
                              <Link to={`/memory?entry=${r.id}`} className="font-medium text-brand-700 underline">
                                {r.title}
                              </Link>{' '}
                              <Trust verified={r.verified} />
                              <p className="text-xs text-slate-500">
                                by {r.author} · {r.why}
                              </p>
                            </div>
                          ))
                        )}
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Seniors who've used it
                        </p>
                        {s.seniors.length === 0 ? (
                          <p className="text-xs text-slate-500">No seniors linked to this skill yet.</p>
                        ) : (
                          s.seniors.map((p) => (
                            <div key={p.id} className="mt-1 text-sm">
                              <Link to={`/mentors/${p.id}`} className="font-medium text-brand-700 underline">
                                {p.name}
                              </Link>{' '}
                              {p.verified && <VerifiedBadge />}
                              <p className="text-xs text-slate-500">{p.why}</p>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <div className="mt-4">
              <Alert>{learn.error}</Alert>
            </div>
            <p className="mt-4 text-sm text-slate-700">
              <span className="font-medium">Milestones:</span> {result.milestones.join(' · ')}
            </p>
          </Section>

          <div className="grid gap-6 lg:grid-cols-2">
            <Section
              icon={FolderGit2}
              title="Recommended projects"
              subtitle="Templates ranked by how many of your gap skills they practise"
            >
              <ul className="space-y-3">
                {result.projects.map((p) => (
                  <li key={p.title}>
                    <p className="text-sm font-medium">{p.title}</p>
                    <p className="text-xs text-slate-600">{p.outcome}</p>
                    <Why>{p.why}</Why>
                  </li>
                ))}
              </ul>
              {result.seniorExamples.length > 0 && (
                <>
                  <p className="mt-5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Real projects by campus seniors
                  </p>
                  <ul className="mt-2 space-y-2">
                    {result.seniorExamples.map((x) => (
                      <li key={x.title} className="text-sm">
                        “{x.title}” by{' '}
                        <Link to={`/mentors/${x.ownerId}`} className="text-brand-700 underline">
                          {x.owner}
                        </Link>{' '}
                        <Trust verified={x.verified} />
                        <Why>{x.why}</Why>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Section>

            <Section
              icon={Users}
              title="Seniors to connect with"
              subtitle="Ranked by the matching engine on your gap skills and goal category"
            >
              {result.mentors.length === 0 ? (
                <p className="text-sm text-slate-600">No available seniors match yet.</p>
              ) : (
                <ul className="space-y-3">
                  {result.mentors.map((m) => (
                    <li key={m.id} className="flex items-start gap-3">
                      <ScoreRing score={m.score} size={44} />
                      <div className="text-sm">
                        <Link to={`/mentors/${m.id}`} className="font-medium text-brand-700 underline">
                          {m.name}
                        </Link>{' '}
                        {m.verified && <VerifiedBadge />}
                        <p className="text-xs text-slate-500">{m.headline}</p>
                        <Why>{m.reasons.join('; ')}</Why>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>

          <Section
            icon={Briefcase}
            title="Opportunities for this goal"
            subtitle="Opportunity Intelligence: fit to your skills, year, eligibility and gap skills"
          >
            {result.opportunities.length === 0 ? (
              <p className="text-sm text-slate-600">No open opportunities right now.</p>
            ) : (
              <ul className="grid gap-4 md:grid-cols-2">
                {result.opportunities.map((o) => (
                  <li key={o.id} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex items-start gap-3">
                      <ScoreRing score={o.score} size={48} />
                      <div className="min-w-0">
                        <p className="text-sm font-medium">{o.title}</p>
                        <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          {titleCase(o.type)} · closes {fmtDate(o.deadline)} <Trust verified={o.verified} />
                          {!o.eligible && <Badge tone="amber">Not eligible yet</Badge>}
                        </p>
                      </div>
                    </div>
                    <Why>{o.reasons.join('; ')}</Why>
                    {o.missingRequirements.length > 0 && (
                      <p className="mt-1 text-xs text-amber-800">
                        <span className="font-medium">Missing: </span>
                        {o.missingRequirements.join(', ')}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <Link to="/opportunities" className="mt-4 inline-block text-sm text-brand-600 underline">
              Open the opportunities hub to apply
            </Link>
          </Section>

          <Section
            icon={BookOpen}
            title="Knowledge from past batches"
            subtitle="Campus Memory entries most relevant to this goal"
          >
            <ul className="space-y-3">
              {result.memory.map((k) => (
                <li key={k.id} className="text-sm">
                  <Link to={`/memory?entry=${k.id}`} className="font-medium text-brand-700 underline">
                    {k.title}
                  </Link>{' '}
                  <Trust verified={k.verified} />
                  <p className="text-xs text-slate-500">
                    {titleCase(k.type)} · {k.author}
                    {k.batchYear ? ` · batch ${k.batchYear}` : ''}
                  </p>
                  <Why>{k.why}</Why>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      )}
    </>
  );
}
