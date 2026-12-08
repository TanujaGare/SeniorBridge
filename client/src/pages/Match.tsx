import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronDown, Info, SearchX, Sparkles } from 'lucide-react';
import { post } from '../lib/api';
import { categoryName, useAuth } from '../lib/auth';
import { COMM_LABEL, yearLabel } from '../lib/format';
import type { CriterionResult, MatchResponse } from '../lib/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  Empty,
  Field,
  PageHeader,
  ScoreRing,
  Select,
  SkillChips,
  TagInput,
  Textarea,
  VerifiedBadge,
  useAction,
} from '../components/ui';

const CRITERIA_LABEL: Record<string, string> = {
  skills: 'Skill relevance',
  category: 'Guidance category',
  projects: 'Project experience',
  experience: 'Internships & hackathons',
  branch: 'Branch relevance',
  availability: 'Availability',
  communication: 'Communication preference',
};

export const EXAMPLE =
  'I am a second-year computer science student. I know basic Python and want to learn machine learning. I am interested in hackathons and want guidance for my first internship.';

function Breakdown({ items }: { items: CriterionResult[] }) {
  return (
    <table className="w-full text-left text-xs">
      <caption className="sr-only">Score breakdown</caption>
      <thead>
        <tr className="text-slate-500">
          <th className="py-1 font-medium">Criterion</th>
          <th className="py-1 font-medium">Detail</th>
          <th className="py-1 text-right font-medium">Points</th>
        </tr>
      </thead>
      <tbody>
        {items.map((b) => (
          <tr key={b.criterion} className="border-t border-slate-100">
            <td className="py-1.5 pr-2 font-medium text-slate-700">
              {CRITERIA_LABEL[b.criterion]} <span className="text-slate-500">({b.weight}%)</span>
            </td>
            <td className="py-1.5 pr-2 text-slate-600">{b.note}</td>
            <td className="py-1.5 text-right tabular-nums text-slate-800">{b.points.toFixed(1)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Match() {
  const { meta } = useAuth();
  const [text, setText] = useState('');
  const [params] = useSearchParams();
  // Pre-filled from the skill-gap planner ("find mentors for my gaps")
  const [skills, setSkills] = useState<string[]>((params.get('skills') ?? '').split(',').filter(Boolean).slice(0, 15));
  const [category, setCategory] = useState('');
  const [comm, setComm] = useState('');
  const [result, setResult] = useState<MatchResponse | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const { busy, error, run } = useAction();

  const search = (e?: FormEvent) => {
    e?.preventDefault();
    void run(async () => {
      setResult(
        await post<MatchResponse>('/mentors/match', {
          text,
          skills,
          categories: category ? [category] : [],
          commMethod: comm || null,
        }),
      );
      setOpen(null);
    });
  };

  const q = result?.query;
  const requestLink = (mentorId: number) => {
    const params = new URLSearchParams({
      request: '1',
      text: text.slice(0, 500),
      skills: (q?.skills ?? []).join(','),
      category: q?.categories?.[0] ?? '',
    });
    return `/mentors/${mentorId}?${params}`;
  };

  return (
    <>
      <PageHeader
        title="Find the right senior"
        subtitle="Describe your need in your own words, add filters if you like. Every recommendation is computed from real profiles and explained."
      />
      <Card>
        <form onSubmit={search} className="space-y-4">
          <Field
            label="What do you need help with?"
            hint="Mention skills, goals, branch, year or how you'd like to meet. We'll understand it."
          >
            {(id, d) => (
              <Textarea
                id={id}
                aria-describedby={d}
                rows={4}
                value={text}
                maxLength={1000}
                onChange={(e) => setText(e.target.value)}
                placeholder={EXAMPLE}
              />
            )}
          </Field>
          <button
            type="button"
            onClick={() => setText(EXAMPLE)}
            className="text-xs font-medium text-brand-600 underline"
          >
            Use example text
          </button>
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Specific skills (optional)">
              {(id) => <TagInput id={id} value={skills} onChange={setSkills} placeholder="e.g. react, sql" />}
            </Field>
            <Field label="Guidance category (optional)">
              {(id) => (
                <Select id={id} value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="">Any / detect from text</option>
                  {meta?.categories.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Preferred communication (optional)">
              {(id) => (
                <Select id={id} value={comm} onChange={(e) => setComm(e.target.value)}>
                  <option value="">No preference</option>
                  {meta?.commMethods.map((c) => (
                    <option key={c} value={c}>
                      {COMM_LABEL[c]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          <Alert>{error}</Alert>
          <Button type="submit" variant="accent" loading={busy}>
            <Sparkles className="h-4 w-4" aria-hidden /> Find matching seniors
          </Button>
        </form>
      </Card>

      {result && (
        <section aria-live="polite" className="mt-6 space-y-4">
          <Card className="!bg-brand-50 !border-brand-100">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-navy-900">
              <Info className="h-4 w-4" aria-hidden /> What we understood
            </h2>
            <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <div>
                <dt className="inline text-slate-600">Skills: </dt>
                <dd className="inline font-medium">{result.query.skills.join(', ') || '—'}</dd>
              </div>
              <div>
                <dt className="inline text-slate-600">Categories: </dt>
                <dd className="inline font-medium">
                  {result.query.categories.map((c) => categoryName(meta, c)).join(', ') || '—'}
                </dd>
              </div>
              <div>
                <dt className="inline text-slate-600">Branch: </dt>
                <dd className="inline font-medium">{result.query.branch ?? '—'}</dd>
              </div>
              <div>
                <dt className="inline text-slate-600">Year: </dt>
                <dd className="inline font-medium">{result.query.year ?? '—'}</dd>
              </div>
              {result.query.commMethod && (
                <div>
                  <dt className="inline text-slate-600">Meet via: </dt>
                  <dd className="inline font-medium">{COMM_LABEL[result.query.commMethod]}</dd>
                </div>
              )}
            </dl>
            <p className="mt-2 text-xs text-slate-600">
              {result.results.length} senior(s) scored ≥ {result.minScore}%.{' '}
              {result.excludedCount > 0 &&
                `${result.excludedCount} excluded (${Object.entries(result.excludedReasons)
                  .map(([r, n]) => `${n} ${r}`)
                  .join(', ')}). `}
              Scores show how well a senior fits your request. They don't guarantee how good the mentorship will be.
            </p>
          </Card>

          {result.skillGap && result.skillGap.missing.length > 0 && (
            <Alert kind="info">
              For your goal <strong>{result.skillGap.goal.label}</strong> you are {result.skillGap.coverage}% ready.
              Missing: {result.skillGap.missing.map((m) => m.skill).join(', ')}.{' '}
              <Link to="/navigator" className="underline">
                Open your Goal Navigator
              </Link>
            </Alert>
          )}

          {result.results.length === 0 ? (
            <Empty title="No suitable mentor found right now" icon={SearchX}>
              Try fewer or broader skills
              {result.suggestions.length > 0 && (
                <>
                  , or explore categories with available mentors: <strong>{result.suggestions.join(', ')}</strong>
                </>
              )}
              . You can also{' '}
              <Link to="/questions" className="underline">
                ask an anonymous question
              </Link>
              .
            </Empty>
          ) : (
            <ol className="space-y-4">
              {result.results.map((r, i) => (
                <li key={r.mentorId}>
                  <Card as="article">
                    <div className="flex flex-col gap-4 sm:flex-row">
                      <ScoreRing score={r.score} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-lg font-semibold text-navy-900">
                            {i + 1}. {r.mentor.name}
                          </h3>
                          {r.mentor.verified && <VerifiedBadge />}
                          <Badge>
                            {r.mentor.branch} · {yearLabel(r.mentor.year)}
                          </Badge>
                        </div>
                        <p className="text-sm text-slate-600">{r.mentor.headline}</p>
                        <ul className="mt-2 space-y-0.5 text-sm text-slate-700">
                          {r.reasons.slice(0, 4).map((reason: string) => (
                            <li key={reason}>✓ {reason}</li>
                          ))}
                        </ul>
                        <div className="mt-3">
                          <SkillChips skills={r.mentor.skills} highlight={r.matchedSkills} />
                        </div>
                        <button
                          type="button"
                          onClick={() => setOpen(open === r.mentorId ? null : r.mentorId)}
                          aria-expanded={open === r.mentorId}
                          className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-brand-600"
                        >
                          <ChevronDown
                            className={`h-4 w-4 transition-transform ${open === r.mentorId ? 'rotate-180' : ''}`}
                            aria-hidden
                          />{' '}
                          Why this score?
                        </button>
                        {open === r.mentorId && (
                          <div className="mt-2 rounded-lg bg-slate-50 p-3">
                            <Breakdown items={r.breakdown} />
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 gap-2 sm:flex-col">
                        <Link
                          to={requestLink(r.mentorId)}
                          className="rounded-lg bg-navy-900 px-4 py-2 text-center text-sm font-medium text-white hover:bg-navy-800"
                        >
                          Request guidance
                        </Link>
                        <Link
                          to={`/mentors/${r.mentorId}`}
                          className="rounded-lg border border-slate-300 px-4 py-2 text-center text-sm font-medium text-navy-900 hover:bg-slate-50"
                        >
                          View profile
                        </Link>
                      </div>
                    </div>
                  </Card>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </>
  );
}
