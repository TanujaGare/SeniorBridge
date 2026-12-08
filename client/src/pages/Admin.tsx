import { useState } from 'react';
import { Link } from 'react-router-dom';
import { post, useApi, useDebounced } from '../lib/api';
import type {
  AdminAction,
  AdminCategory,
  AdminExperience,
  AdminUser,
  Analytics,
  Monitor,
  Report,
  VerifiableItem,
  VerificationQueue,
} from '../lib/types';
import { fmtDate, timeAgo, titleCase, yearLabel } from '../lib/format';
import {
  Alert,
  Badge,
  Button,
  Card,
  Empty,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  StatusBadge,
  VerifiedBadge,
  useAction,
} from '../components/ui';

const TABS = ['overview', 'verification', 'users', 'moderation', 'monitor', 'categories', 'audit log'] as const;

function VerifyList<T extends VerifiableItem>({
  title,
  kind,
  rows,
  by,
  busy,
  onToggle,
}: {
  title: string;
  kind: 'knowledge' | 'opportunity';
  rows: T[];
  by: (r: T) => string;
  busy: boolean;
  onToggle: (kind: 'knowledge' | 'opportunity', id: number, verified: boolean) => void;
}) {
  return (
    <Card>
      <h2 className="font-semibold text-navy-900">{title}</h2>
      <p className="text-xs text-slate-600">{rows.filter((r) => !r.verified).length} awaiting review</p>
      <ul className="mt-3 divide-y divide-slate-100">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-2 py-2 text-sm">
            <span className="min-w-0">
              <span className="font-medium">{r.title}</span>{' '}
              <span className="text-xs text-slate-500">
                · {titleCase(r.type)} · {by(r)}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              {r.verified ? <VerifiedBadge /> : <Badge>Unverified</Badge>}
              <Button
                size="sm"
                variant={r.verified ? 'ghost' : 'secondary'}
                loading={busy}
                onClick={() => onToggle(kind, r.id, !r.verified)}
              >
                {r.verified ? 'Unverify' : 'Verify'}
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Verified vs unverified: only items reviewed here get a "Verified" badge across the platform */
function Verification() {
  const { data, error, loading, reload } = useApi<VerificationQueue>('/intel/admin/verification');
  const action = useAction();
  const toggle = (kind: 'knowledge' | 'opportunity', id: number, verified: boolean) =>
    action.run(async () => {
      await post('/intel/admin/verify', { kind, id, verified });
      await reload();
    });
  if (loading) return <Spinner />;
  if (error || !data) return <Alert>{error}</Alert>;
  return (
    <div className="space-y-6">
      <Alert>{action.error}</Alert>
      <VerifyList
        title="Campus Memory entries"
        kind="knowledge"
        rows={data.knowledge}
        by={(k) => k.author}
        busy={action.busy}
        onToggle={toggle}
      />
      <VerifyList
        title="Opportunities"
        kind="opportunity"
        rows={data.opportunities}
        by={(o) => o.owner}
        busy={action.busy}
        onToggle={toggle}
      />
    </div>
  );
}

function Overview() {
  const { data, error, loading } = useApi<Analytics>('/admin/analytics');
  if (loading) return <Spinner />;
  if (error || !data) return <Alert>{error}</Alert>;
  const t = data.totals;
  const maxDemand = Math.max(1, ...data.demandSupply.map((d) => Math.max(d.demand, d.supply)));
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {[
          ['Active users', t.users],
          ['Mentorship requests', t.requests],
          ['Completed sessions', t.completedSessions],
          ['Credits awarded', t.creditsAwarded],
          ['Questions', t.questions],
          ['Open reports', t.openReports],
          ['Open opportunities', t.opportunities],
          ['Average rating', t.avgRating ?? '—'],
        ].map(([k, v]) => (
          <Card key={k as string} className="!p-4">
            <p className="text-2xl font-semibold text-navy-900">{v}</p>
            <p className="text-xs text-slate-600">{k}</p>
          </Card>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <h2 className="font-semibold text-navy-900">Health</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-600">Request acceptance rate</dt>
              <dd className="font-medium">{data.acceptanceRate ?? '—'}%</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-600">Avg. mentor response time</dt>
              <dd className="font-medium">{data.avgResponseHours ?? '—'} h</dd>
            </div>
            {data.usersByRole.map((u) => (
              <div key={u.role} className="flex justify-between">
                <dt className="capitalize text-slate-600">{u.role}s</dt>
                <dd className="font-medium">{u.n}</dd>
              </div>
            ))}
          </dl>
          <h3 className="mt-4 text-sm font-semibold text-navy-900">Requests by status</h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {data.requestsByStatus.map((r) => (
              <li key={r.status}>
                <StatusBadge status={r.status} /> <span className="text-sm">{r.n}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="lg:col-span-2">
          <h2 className="font-semibold text-navy-900">Demand vs mentor supply by category</h2>
          <p className="mb-3 text-xs text-slate-600">
            Demand = requests + questions. Supply = available mentors. Red rows show where to recruit more seniors.
          </p>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-1 font-medium">Category</th>
                <th className="py-1 font-medium">Demand</th>
                <th className="py-1 font-medium">Supply</th>
              </tr>
            </thead>
            <tbody>
              {data.demandSupply.map((d) => {
                const gap = (d.demand > 0 && d.supply === 0) || d.demand > d.supply * 3;
                return (
                  <tr key={d.slug} className={`border-t border-slate-100 ${gap ? 'bg-red-50' : ''}`}>
                    <td className="py-1.5 pr-2">
                      {d.name}
                      {gap && <span className="sr-only"> (shortage)</span>}
                    </td>
                    <td className="w-1/3 py-1.5 pr-2">
                      <div className="flex items-center gap-2">
                        <div
                          className="h-2 rounded bg-brand-600"
                          style={{ width: `${(d.demand / maxDemand) * 100}%` }}
                        />
                        <span className="tabular-nums">{d.demand}</span>
                      </div>
                    </td>
                    <td className="w-1/3 py-1.5">
                      <div className="flex items-center gap-2">
                        <div
                          className="h-2 rounded bg-accent-600"
                          style={{ width: `${(d.supply / maxDemand) * 100}%` }}
                        />
                        <span className="tabular-nums">{d.supply}</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}

function Users() {
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const searchTerm = useDebounced(q);
  const { data, error, loading, reload } = useApi<{ users: AdminUser[] }>(
    `/admin/users?q=${encodeURIComponent(searchTerm)}&role=${role}`,
  );
  const [review, setReview] = useState<AdminUser | null>(null);
  const exps = useApi<{ experiences: AdminExperience[] }>(review ? `/admin/mentors/${review.id}/experiences` : null);
  const action = useAction();
  const act = (fn: () => Promise<unknown>) =>
    action.run(async () => {
      await fn();
      await reload();
      await exps.reload();
    });

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-3">
        <Input
          aria-label="Search users"
          className="!w-64"
          placeholder="Search name or email"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Select aria-label="Filter role" className="!w-40" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">All roles</option>
          <option value="junior">Juniors</option>
          <option value="senior">Seniors</option>
          <option value="admin">Admins</option>
        </Select>
      </div>
      <Alert>{action.error}</Alert>
      {loading ? (
        <Spinner />
      ) : error ? (
        <Alert>{error}</Alert>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                {['Name', 'Role', 'Branch / year', 'Status', 'Verification', 'Actions'].map((h) => (
                  <th key={h} className="px-3 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data?.users.map((u) => (
                <tr key={u.id} className="border-t border-slate-100">
                  <td className="px-3 py-2">
                    <p className="font-medium">
                      {u.name} {u.is_demo ? <Badge tone="purple">Demo</Badge> : null}
                    </p>
                    <p className="text-xs text-slate-500">{u.email}</p>
                  </td>
                  <td className="px-3 py-2 capitalize">{u.role}</td>
                  <td className="px-3 py-2">
                    {u.branch ?? '—'} {yearLabel(u.year)}
                  </td>
                  <td className="px-3 py-2">
                    <Badge tone={u.status === 'active' ? 'green' : 'red'}>{u.status}</Badge>
                  </td>
                  <td className="px-3 py-2">
                    {u.role === 'senior' &&
                      (u.verified ? (
                        <VerifiedBadge />
                      ) : (
                        <span className="text-xs text-slate-500">
                          Unverified{u.unverified_entries ? ` · ${u.unverified_entries} entries to review` : ''}
                        </span>
                      ))}
                  </td>
                  <td className="space-x-2 whitespace-nowrap px-3 py-2">
                    {u.role === 'senior' && (
                      <Button size="sm" variant="secondary" onClick={() => setReview(u)}>
                        Review
                      </Button>
                    )}
                    {u.role !== 'admin' && u.status !== 'deactivated' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={action.busy}
                        onClick={() =>
                          act(() =>
                            post(`/admin/users/${u.id}/status`, {
                              status: u.status === 'active' ? 'suspended' : 'active',
                            }),
                          )
                        }
                      >
                        {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal open={!!review} onClose={() => setReview(null)} title={`Verify ${review?.name ?? ''}`}>
        {review && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Only mark entries as verified after checking evidence (certificates, offer letters, repositories).
              Verified entries show a badge and carry more weight in matching.
            </p>
            {exps.loading ? (
              <Spinner />
            ) : (
              <ul className="divide-y divide-slate-100">
                {exps.data?.experiences.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <span>
                      <span className="font-medium">{e.title}</span> <Badge>{titleCase(e.type)}</Badge>
                    </span>
                    <Button
                      size="sm"
                      variant={e.verified ? 'ghost' : 'secondary'}
                      onClick={() => act(() => post(`/admin/experiences/${e.id}/verify`, { verified: !e.verified }))}
                    >
                      {e.verified ? 'Unverify' : 'Verify'}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <Button
              onClick={() =>
                act(async () => {
                  await post(`/admin/mentors/${review.id}/verify`, { verified: !review.verified });
                  setReview({ ...review, verified: review.verified ? 0 : 1 });
                })
              }
            >
              {review.verified ? 'Remove profile verification' : 'Verify mentor profile'}
            </Button>
            <Link to={`/mentors/${review.id}`} className="block text-sm text-brand-600 underline">
              Open public profile
            </Link>
          </div>
        )}
      </Modal>
    </>
  );
}

function Moderation() {
  const { data, error, loading, reload } = useApi<{ reports: Report[] }>('/admin/reports');
  const action = useAction();
  const [revealed, setRevealed] = useState<Record<number, { name: string; email: string }>>({});
  const handle = (id: number, act: string, hideContent = false) =>
    action.run(async () => {
      await post(`/admin/reports/${id}`, { action: act, hideContent });
      await reload();
    });
  const reveal = (r: Report) => {
    const reason = prompt('Safety reason for revealing the anonymous author (logged):');
    if (!reason) return;
    void action.run(async () => {
      const res = await post<{ asker: { name: string; email: string } }>(`/admin/questions/${r.target_id}/reveal`, {
        reason,
      });
      setRevealed({ ...revealed, [r.id]: res.asker });
    });
  };
  if (loading) return <Spinner />;
  if (error) return <Alert>{error}</Alert>;
  return (
    <>
      <Alert>{action.error}</Alert>
      {!data?.reports.length ? (
        <Empty title="No reports" />
      ) : (
        <ul className="space-y-3">
          {data.reports.map((r) => (
            <li key={r.id}>
              <Card className="!p-4">
                <div className="flex flex-col gap-3 md:flex-row md:justify-between">
                  <div className="min-w-0 text-sm">
                    <p className="flex flex-wrap items-center gap-2">
                      <Badge>
                        {titleCase(r.target_type)} #{r.target_id}
                      </Badge>
                      <StatusBadge status={r.status} />
                      <span className="text-xs text-slate-500">
                        by {r.reporter} · {timeAgo(r.created_at)}
                      </span>
                    </p>
                    <p className="mt-2 text-slate-800">“{r.preview}”</p>
                    <p className="mt-1 text-slate-600">Reason: {r.reason}</p>
                    {revealed[r.id] && (
                      <Alert kind="info">
                        Author: {revealed[r.id].name} ({revealed[r.id].email}). This access has been logged.
                      </Alert>
                    )}
                  </div>
                  {r.status === 'open' && (
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="danger"
                        loading={action.busy}
                        onClick={() => handle(r.id, 'resolve', true)}
                      >
                        Hide content
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={action.busy}
                        onClick={() => handle(r.id, 'resolve')}
                      >
                        Resolve
                      </Button>
                      <Button size="sm" variant="ghost" loading={action.busy} onClick={() => handle(r.id, 'dismiss')}>
                        Dismiss
                      </Button>
                      {r.target_type === 'question' && (
                        <Button size="sm" variant="ghost" onClick={() => reveal(r)}>
                          Reveal author
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Monitor() {
  const { data, error, loading } = useApi<Monitor>('/admin/monitor');
  if (loading) return <Spinner />;
  if (error || !data) return <Alert>{error}</Alert>;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <h2 className="font-semibold text-navy-900">Requests waiting over 48h</h2>
        {data.unanswered.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">None 🎉</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {data.unanswered.map((r) => (
              <li key={r.id} className="py-2">
                <p className="font-medium">{r.title}</p>
                <p className="text-slate-600">
                  {r.mentor_name} · {r.category} · waiting {r.hours_waiting}h
                </p>
              </li>
            ))}
          </ul>
        )}
        <h3 className="mt-6 font-semibold text-navy-900">Unanswered questions over 48h</h3>
        {data.unansweredQuestions.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">None</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {data.unansweredQuestions.map((q) => (
              <li key={q.id} className="py-2">
                <Link to={`/questions/${q.id}`} className="font-medium underline">
                  {q.title}
                </Link>
                <p className="text-slate-600">
                  {q.category} · {fmtDate(q.created_at)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <h2 className="font-semibold text-navy-900">Inactive mentors</h2>
        <p className="text-xs text-slate-600">Unavailable, no weekly slots, or no login for 30+ days.</p>
        {data.inactiveMentors.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">None</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {data.inactiveMentors.map((m) => (
              <li key={m.id} className="py-2">
                <Link to={`/mentors/${m.id}`} className="font-medium underline">
                  {m.name}
                </Link>
                <p className="text-slate-600">
                  {!m.available && 'Marked unavailable · '}
                  {m.slots === 0 && 'No slots · '}last active {m.last_active_at ? fmtDate(m.last_active_at) : 'never'}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Categories() {
  const { data, error, loading, reload } = useApi<{ categories: AdminCategory[] }>('/admin/categories');
  const [name, setName] = useState('');
  const action = useAction();
  if (loading) return <Spinner />;
  if (error) return <Alert>{error}</Alert>;
  return (
    <Card>
      <form
        className="mb-4 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void action.run(async () => {
            await post('/admin/categories', { name });
            setName('');
            await reload();
          });
        }}
      >
        <Input
          aria-label="New category name"
          className="!w-64"
          value={name}
          maxLength={50}
          onChange={(e) => setName(e.target.value)}
          placeholder="New category name"
        />
        <Button type="submit" loading={action.busy}>
          Add category
        </Button>
      </form>
      <Alert>{action.error}</Alert>
      <ul className="divide-y divide-slate-100">
        {data?.categories.map((c) => (
          <li key={c.id} className="flex items-center justify-between py-2 text-sm">
            <span>
              {c.name} <span className="text-xs text-slate-500">· {c.mentors} mentor(s)</span>
            </span>
            <span className="flex items-center gap-2">
              <Badge tone={c.active ? 'green' : 'slate'}>{c.active ? 'Active' : 'Disabled'}</Badge>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  action.run(async () => {
                    await post(`/admin/categories/${c.id}/toggle`);
                    await reload();
                  })
                }
              >
                {c.active ? 'Disable' : 'Enable'}
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function AuditLog() {
  const { data, error, loading } = useApi<{ actions: AdminAction[] }>('/admin/actions');
  if (loading) return <Spinner />;
  if (error) return <Alert>{error}</Alert>;
  return !data?.actions.length ? (
    <Empty title="No admin actions yet" />
  ) : (
    <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white text-sm">
      {data.actions.map((a) => (
        <li key={a.id} className="px-4 py-2">
          <span className="font-medium">{titleCase(a.action)}</span> · {a.target_type} #{a.target_id} · {a.admin_name} ·{' '}
          {timeAgo(a.created_at)}
          {a.note && <span className="text-slate-500">: {a.note}</span>}
        </li>
      ))}
    </ul>
  );
}

export default function Admin() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('overview');
  return (
    <>
      <PageHeader
        title="Admin console"
        subtitle="Verify mentors, moderate content and monitor platform health. All figures are live database aggregates."
      />
      <div role="tablist" aria-label="Admin sections" className="mb-6 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`rounded-full px-4 py-1.5 text-sm capitalize ${tab === t ? 'bg-navy-900 text-white' : 'bg-white ring-1 ring-slate-200 hover:bg-slate-50'}`}
          >
            {t}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === 'overview' && <Overview />}
        {tab === 'verification' && <Verification />}
        {tab === 'users' && <Users />}
        {tab === 'moderation' && <Moderation />}
        {tab === 'monitor' && <Monitor />}
        {tab === 'categories' && <Categories />}
        {tab === 'audit log' && <AuditLog />}
      </div>
    </>
  );
}
