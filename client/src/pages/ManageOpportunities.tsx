import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { post, useApi } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDate, titleCase, yearLabel } from '../lib/format';
import type { OwnedOpportunity } from '../lib/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  Empty,
  Field,
  Input,
  PageHeader,
  Select,
  SkillChips,
  Spinner,
  StatusBadge,
  TagInput,
  Textarea,
  useAction,
} from '../components/ui';

function PostForm({ onDone }: { onDone: () => void }) {
  const { meta } = useAuth();
  const [f, setF] = useState({
    type: 'hackathon-team',
    title: '',
    description: '',
    positions: '2',
    branchPref: '',
    minYear: '',
    deadline: '',
  });
  const [skills, setSkills] = useState<string[]>([]);
  const { busy, error, success, run } = useAction();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await post('/opportunities', {
        ...f,
        skills,
        positions: Number(f.positions),
        branchPref: f.branchPref || null,
        minYear: f.minYear ? Number(f.minYear) : null,
      });
      setF({ ...f, title: '', description: '' });
      setSkills([]);
      onDone();
    }, 'Opportunity posted. Matching juniors will see it ranked in their hub.');
  };
  return (
    <Card>
      <h2 className="mb-4 font-semibold text-navy-900">Post an opportunity</h2>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type" required>
            {(id) => (
              <Select id={id} value={f.type} onChange={set('type')}>
                {meta?.opportunityTypes.map((t) => (
                  <option key={t} value={t}>
                    {titleCase(t)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Title" required>
            {(id) => <Input id={id} value={f.title} maxLength={120} onChange={set('title')} />}
          </Field>
        </div>
        <Field label="Description" hint="What will people do and learn? (20+ characters)" required>
          {(id, d) => (
            <Textarea
              id={id}
              aria-describedby={d}
              value={f.description}
              maxLength={2000}
              onChange={set('description')}
            />
          )}
        </Field>
        <Field label="Required skills">
          {(id) => <TagInput id={id} value={skills} onChange={setSkills} max={10} />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Positions" required>
            {(id) => <Input id={id} type="number" min={1} max={50} value={f.positions} onChange={set('positions')} />}
          </Field>
          <Field label="Deadline" required>
            {(id) => <Input id={id} type="date" value={f.deadline} onChange={set('deadline')} />}
          </Field>
          <Field label="Branch preference">
            {(id) => (
              <Select id={id} value={f.branchPref} onChange={set('branchPref')}>
                <option value="">Any</option>
                {meta?.branches.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Minimum year">
            {(id) => (
              <Select id={id} value={f.minYear} onChange={set('minYear')}>
                <option value="">Any</option>
                {[1, 2, 3, 4].map((y) => (
                  <option key={y} value={y}>
                    Year {y}+
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Alert>{error}</Alert>
        <Alert kind="success">{success}</Alert>
        <Button type="submit" loading={busy}>
          Publish
        </Button>
      </form>
    </Card>
  );
}

export default function ManageOpportunities() {
  const { data, error, loading, reload } = useApi<{ opportunities: OwnedOpportunity[] }>('/opportunities/mine');
  const action = useAction();
  const decide = (id: number, status: string) =>
    action.run(async () => {
      await post(`/opportunities/applications/${id}/decide`, { status });
      await reload();
    });

  return (
    <>
      <PageHeader
        title="Post & manage opportunities"
        subtitle="Review applicants. They're sorted by how well their skills match."
        actions={
          <Link to="/opportunities" className="text-sm text-brand-600 underline">
            Back to hub
          </Link>
        }
      />
      <PostForm onDone={reload} />
      <h2 className="mb-3 mt-8 font-semibold text-navy-900">Your posts</h2>
      <Alert>{action.error}</Alert>
      {loading ? (
        <Spinner />
      ) : error ? (
        <Alert>{error}</Alert>
      ) : !data?.opportunities.length ? (
        <Empty title="You haven't posted anything yet" />
      ) : (
        <ul className="space-y-4">
          {data.opportunities.map((o) => (
            <li key={o.id}>
              <Card as="article">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-navy-900">{o.title}</h3>
                    <p className="text-sm text-slate-600">
                      {titleCase(o.type)} · deadline {fmtDate(o.deadline)} · {o.accepted}/{o.positions} filled
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={o.status} />
                    {o.status !== 'hidden' && (
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={action.busy}
                        onClick={() =>
                          action.run(async () => {
                            await post(`/opportunities/${o.id}/status`, {
                              status: o.status === 'open' ? 'closed' : 'open',
                            });
                            await reload();
                          })
                        }
                      >
                        {o.status === 'open' ? 'Close' : 'Reopen'}
                      </Button>
                    )}
                  </div>
                </div>
                {o.applications.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500">No applications yet.</p>
                ) : (
                  <ul className="mt-4 divide-y divide-slate-100">
                    {o.applications.map((a) => (
                      <li key={a.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <p className="text-sm font-medium">
                            {a.applicant.name}{' '}
                            <span className="font-normal text-slate-500">
                              · {a.applicant.branch} · {yearLabel(a.applicant.year)}
                            </span>
                            {a.skillMatch != null && (
                              <Badge tone="blue" className="ml-2">
                                {a.skillMatch}% skill match
                              </Badge>
                            )}
                          </p>
                          <p className="mt-1 text-sm text-slate-700">“{a.message}”</p>
                          <div className="mt-1">
                            <SkillChips skills={a.applicant.skills} highlight={o.skills} />
                          </div>
                        </div>
                        <div className="flex shrink-0 gap-2">
                          {a.status === 'pending' ? (
                            <>
                              <Button size="sm" loading={action.busy} onClick={() => decide(a.id, 'accepted')}>
                                Accept
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                loading={action.busy}
                                onClick={() => decide(a.id, 'rejected')}
                              >
                                Reject
                              </Button>
                            </>
                          ) : (
                            <StatusBadge status={a.status} />
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
